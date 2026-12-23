package zeldaCV.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import zeldaCV.dto.StatsReportDTO;
import zeldaCV.repository.UsageStatRepository;
import zeldaCV.util.StatRules;

/**
 * Anonymous usage statistics. The database only holds daily counters.
 *
 * Unique visitors are counted without any cookie or stored identifier: for each visit the server
 * hashes "IP + user agent" with a random salt and remembers the hash in memory for the current day
 * only. The salt changes every day and is never written anywhere, so the hashes cannot be linked
 * to a person, nor from one day to the next. A restart forgets them: that day may count someone twice.
 */
@Service
public class StatsService {

    static final ZoneId ZONE = ZoneId.of("Europe/Paris");
    static final String ALL = "all";
    static final String UNIQUE = "unique";
    static final int MAX_VISITORS_IN_MEMORY = 50_000;

    private final UsageStatRepository repository;
    private final String token;
    private final Clock clock;

    private final SecureRandom random = new SecureRandom();
    private final Set<String> visitorsOfTheDay = new HashSet<>();
    private LocalDate saltDay;
    private byte[] salt;

    @Autowired
    public StatsService(UsageStatRepository repository, @Value("${app.stats.token:}") String token) {
        this(repository, token, Clock.system(ZONE));
    }

    StatsService(UsageStatRepository repository, String token, Clock clock) {
        this.repository = repository;
        this.token = token == null ? "" : token.trim();
        this.clock = clock;
    }

    /** Counts one event. The IP and the user agent are only used to recognise bots and returning visitors of the day. */
    public void record(String category, String name, String clientIp, String userAgent) {
        if (StatRules.isBot(userAgent)) {
            return;
        }
        LocalDate today = today();
        if (StatRules.VISIT.equals(category)) {
            repository.increment(today, StatRules.VISIT, ALL, StatRules.MAX_COUNTERS_PER_DAY);
            if (isNewVisitorToday(today, clientIp, userAgent)) {
                repository.increment(today, StatRules.VISITOR, UNIQUE, StatRules.MAX_COUNTERS_PER_DAY);
            }
            return;
        }
        repository.increment(today, category, name, StatRules.MAX_COUNTERS_PER_DAY);
    }

    /** Reading the statistics is reserved to the owner of the site, who knows the token. */
    public void checkToken(String provided) {
        if (token.length() < StatRules.MIN_TOKEN_LENGTH) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Lecture des statistiques désactivée (aucun jeton configuré)");
        }
        if (provided == null || !MessageDigest.isEqual(sha256(token), sha256(provided))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Jeton invalide");
        }
    }

    public StatsReportDTO report(int days) {
        int period = Math.max(1, Math.min(days, StatRules.MAX_REPORT_DAYS));
        LocalDate today = today();
        LocalDate from = today.minusDays(period - 1L);

        Map<String, Long> visitsByDay = byDay(repository.dailySince(from, StatRules.VISIT));
        Map<String, Long> visitorsByDay = byDay(repository.dailySince(from, StatRules.VISITOR));
        List<StatsReportDTO.Day> daily = new ArrayList<>();
        long visits = 0;
        long visitors = 0;
        for (LocalDate day = from; !day.isAfter(today); day = day.plusDays(1)) {
            long dayVisits = visitsByDay.getOrDefault(day.toString(), 0L);
            long dayVisitors = visitorsByDay.getOrDefault(day.toString(), 0L);
            daily.add(new StatsReportDTO.Day(day.toString(), dayVisits, dayVisitors));
            visits += dayVisits;
            visitors += dayVisitors;
        }

        Map<String, List<StatsReportDTO.Count>> categories = new LinkedHashMap<>();
        for (Object[] row : repository.totalsSince(from)) {
            String category = String.valueOf(row[0]);
            if (StatRules.VISIT.equals(category) || StatRules.VISITOR.equals(category)) {
                continue;
            }
            categories.computeIfAbsent(category, key -> new ArrayList<>())
                    .add(new StatsReportDTO.Count(String.valueOf(row[1]), ((Number) row[2]).longValue()));
        }
        return new StatsReportDTO(from.toString(), today.toString(), visits, visitors, daily, categories);
    }

    /** Every night: forget statistics older than the retention period. */
    @Scheduled(cron = "0 30 3 * * *", zone = "Europe/Paris")
    public void purgeOldStatistics() {
        repository.deleteBefore(today().minusMonths(StatRules.RETENTION_MONTHS));
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(ZONE));
    }

    private synchronized boolean isNewVisitorToday(LocalDate today, String clientIp, String userAgent) {
        if (!today.equals(saltDay)) {
            saltDay = today;
            salt = new byte[32];
            random.nextBytes(salt);
            visitorsOfTheDay.clear();
        }
        if (visitorsOfTheDay.size() >= MAX_VISITORS_IN_MEMORY) {
            return true;
        }
        MessageDigest digest = newSha256();
        digest.update(salt);
        digest.update((clientIp + "\n" + userAgent).getBytes(StandardCharsets.UTF_8));
        return visitorsOfTheDay.add(HexFormat.of().formatHex(digest.digest()));
    }

    private static Map<String, Long> byDay(List<Object[]> rows) {
        Map<String, Long> result = new LinkedHashMap<>();
        for (Object[] row : rows) {
            result.merge(String.valueOf(row[0]), ((Number) row[2]).longValue(), Long::sum);
        }
        return result;
    }

    private static byte[] sha256(String value) {
        return newSha256().digest(value.getBytes(StandardCharsets.UTF_8));
    }

    private static MessageDigest newSha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available", e);
        }
    }
}
