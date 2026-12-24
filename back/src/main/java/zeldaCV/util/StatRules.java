package zeldaCV.util;

import java.util.regex.Pattern;

/**
 * Rules of the anonymous usage statistics.
 * The categories and the name format are duplicated in the frontend (stats.service.ts): keep them in sync.
 */
public final class StatRules {

    /** Categories the browser may send. "visitor" is not in the list: only the server counts it. */
    public static final String CATEGORY_PATTERN = "visit|scene|action|referrer|device|duration";
    public static final String CATEGORY_PATTERN_MESSAGE = "Catégorie de statistique inconnue";

    public static final String NAME_PATTERN = "[A-Za-z0-9._-]{1,60}";
    public static final String NAME_PATTERN_MESSAGE = "Nom de statistique invalide (1 à 60 caractères parmi A-Z a-z 0-9 . _ -)";

    public static final String VISIT = "visit";
    public static final String VISITOR = "visitor";
    /**
     * Blocks of the real world map asked to this server, counted by the server itself (name "x_y"):
     * the owner sees which zones are visited the most and may have them stored.
     */
    public static final String MAP_BLOCK = "mapblock";
    /** At most this many different blocks counted per day, so a script cannot fill the table. */
    public static final int MAX_MAP_BLOCKS_PER_DAY = 300;
    /** The report lists the most asked blocks only. */
    public static final int MAX_MAP_BLOCKS_IN_REPORT = 40;

    /** At most this many different counters per day, so a script cannot fill the table with random names. */
    public static final int MAX_COUNTERS_PER_DAY = 300;

    /** Statistics are kept 25 months at most (CNIL recommendation for audience measurement). */
    public static final int RETENTION_MONTHS = 25;

    /** Longest period a report can cover. */
    public static final int MAX_REPORT_DAYS = 760;

    /** Shortest token accepted to read the statistics: a shorter one disables reading. */
    public static final int MIN_TOKEN_LENGTH = 16;

    private static final Pattern BOT = Pattern.compile(
            "bot|crawl|spider|slurp|headless|lighthouse|preview|monitor|scan|curl|wget|python|httpclient/|okhttp",
            Pattern.CASE_INSENSITIVE);

    private StatRules() {
    }

    /** Search engines, link previews and scripts are not visitors. */
    public static boolean isBot(String userAgent) {
        return userAgent == null || userAgent.isBlank() || BOT.matcher(userAgent).find();
    }
}
