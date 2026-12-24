package zeldaCV.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import zeldaCV.dto.StatsReportDTO;
import zeldaCV.repository.MapBlockRepository;
import zeldaCV.repository.UsageStatRepository;
import zeldaCV.util.MapGrid.Block;
import zeldaCV.util.StatRules;

class StatsServiceTest {

    private static final String TOKEN = "a-long-enough-secret-token";
    private static final String FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
    private static final LocalDate TODAY = LocalDate.of(2026, 6, 15);
    private static final int MAX = StatRules.MAX_COUNTERS_PER_DAY;

    /** A clock the test can move forward. */
    private static final class TestClock extends Clock {
        private Instant now = Instant.parse("2026-06-15T10:00:00Z");

        @Override
        public ZoneId getZone() {
            return StatsService.ZONE;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    private UsageStatRepository repository;
    private MapBlockRepository mapBlocks;
    private TestClock clock;
    private StatsService service;

    @BeforeEach
    void setUp() {
        repository = mock(UsageStatRepository.class);
        mapBlocks = mock(MapBlockRepository.class);
        clock = new TestClock();
        service = new StatsService(repository, mapBlocks, TOKEN, clock);
    }

    @Test
    void anEventAddsOneToTodaysCounter() {
        service.record("scene", "sceneCV", "203.0.113.1", FIREFOX);

        verify(repository).increment(TODAY, "scene", "sceneCV", MAX);
    }

    @Test
    void botsAndRequestsWithoutUserAgentAreNotCounted() {
        service.record("visit", "all", "203.0.113.1", "Mozilla/5.0 (compatible; Googlebot/2.1)");
        service.record("scene", "sceneCV", "203.0.113.1", null);
        service.record("scene", "sceneCV", "203.0.113.1", "curl/8.5.0");

        verify(repository, never()).increment(any(), anyString(), anyString(), anyInt());
    }

    @Test
    void theSameVisitorComingTwiceInADayIsTwoVisitsButOneUniqueVisitor() {
        service.record("visit", "all", "203.0.113.1", FIREFOX);
        service.record("visit", "all", "203.0.113.1", FIREFOX);

        verify(repository, times(2)).increment(TODAY, "visit", "all", MAX);
        verify(repository, times(1)).increment(TODAY, "visitor", "unique", MAX);
    }

    @Test
    void anotherIpOrAnotherBrowserIsAnotherVisitor() {
        service.record("visit", "all", "203.0.113.1", FIREFOX);
        service.record("visit", "all", "203.0.113.2", FIREFOX);
        service.record("visit", "all", "203.0.113.1", FIREFOX + " Edg/140");

        verify(repository, times(3)).increment(TODAY, "visitor", "unique", MAX);
    }

    @Test
    void theNextDayTheVisitorIsCountedAgainBecauseNothingLinksTheTwoDays() {
        service.record("visit", "all", "203.0.113.1", FIREFOX);
        clock.now = Instant.parse("2026-06-16T10:00:00Z");
        service.record("visit", "all", "203.0.113.1", FIREFOX);

        verify(repository).increment(TODAY, "visitor", "unique", MAX);
        verify(repository).increment(TODAY.plusDays(1), "visitor", "unique", MAX);
    }

    @Test
    void theDayChangesAtMidnightInParisNotInUtc() {
        clock.now = Instant.parse("2026-06-15T22:30:00Z"); // 00:30 in Paris, already the 16th
        service.record("scene", "sceneWorld", "203.0.113.1", FIREFOX);

        verify(repository).increment(TODAY.plusDays(1), "scene", "sceneWorld", MAX);
    }

    @Test
    void theClientCannotChooseTheNameOfTheVisitCounter() {
        service.record("visit", "whatever", "203.0.113.1", FIREFOX);

        verify(repository).increment(TODAY, "visit", "all", MAX);
        verify(repository, never()).increment(any(), eq("visit"), eq("whatever"), anyInt());
    }

    @Test
    void readingNeedsTheRightToken() {
        assertThatCode(() -> service.checkToken(TOKEN)).doesNotThrowAnyException();

        assertThatThrownBy(() -> service.checkToken("wrong-token"))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> service.checkToken(null))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN));
    }

    @Test
    void readingIsDisabledWithoutATokenOrWithATooShortOne() {
        for (String configured : new String[] { "", "   ", "short", null }) {
            StatsService disabled = new StatsService(repository, mapBlocks, configured, clock);
            // even the configured value itself does not open the door
            assertThatThrownBy(() -> disabled.checkToken(configured == null ? "" : configured))
                    .isInstanceOfSatisfying(ResponseStatusException.class,
                            e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        }
    }

    @Test
    void theReportHasOneLinePerDayEvenWithoutVisitsAndGroupsTheCounters() {
        LocalDate from = TODAY.minusDays(2);
        when(repository.dailySince(from, "visit")).thenReturn(List.<Object[]>of(
                new Object[] { "2026-06-13", "visit", 4L },
                new Object[] { "2026-06-15", "visit", 6L }));
        when(repository.dailySince(from, "visitor")).thenReturn(List.<Object[]>of(
                new Object[] { "2026-06-13", "visitor", 3L },
                new Object[] { "2026-06-15", "visitor", 5L }));
        when(repository.totalsSince(from)).thenReturn(List.<Object[]>of(
                new Object[] { "action", "cvDownload", 2L },
                new Object[] { "scene", "sceneWorld", 9L },
                new Object[] { "scene", "sceneCV", 5L },
                new Object[] { "visit", "all", 10L },
                new Object[] { "visitor", "unique", 8L }));

        StatsReportDTO report = service.report(3);

        assertThat(report.from()).isEqualTo("2026-06-13");
        assertThat(report.to()).isEqualTo("2026-06-15");
        assertThat(report.visits()).isEqualTo(10);
        assertThat(report.uniqueVisitors()).isEqualTo(8);
        assertThat(report.days()).containsExactly(
                new StatsReportDTO.Day("2026-06-13", 4, 3),
                new StatsReportDTO.Day("2026-06-14", 0, 0),
                new StatsReportDTO.Day("2026-06-15", 6, 5));
        assertThat(report.categories()).containsOnlyKeys("action", "scene");
        assertThat(report.categories().get("scene")).containsExactly(
                new StatsReportDTO.Count("sceneWorld", 9), new StatsReportDTO.Count("sceneCV", 5));
    }

    @Test
    void countsTheBlocksOfTheRealWorldAskedByVisitorsNotByBots() {
        service.recordMapBlock(26647, 18862, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/133.0");
        service.recordMapBlock(26647, 18862, "Googlebot/2.1 (+http://www.google.com/bot.html)");

        verify(repository, org.mockito.Mockito.times(1))
                .incrementInCategory(TODAY, "mapblock", "26647_18862", StatRules.MAX_MAP_BLOCKS_PER_DAY);
    }

    @Test
    void theReportListsTheMostAskedBlocksWithTheirPlaceAndWhetherTheyAreStored() {
        when(repository.totalsSince(TODAY)).thenReturn(List.<Object[]>of(
                new Object[] { "mapblock", "26647_18862", 12L },
                new Object[] { "mapblock", "27529_18033", 7L },
                new Object[] { "mapblock", "30000_20000", 1L },
                new Object[] { "scene", "sceneRealWorld", 9L }));
        when(mapBlocks.knownBlocks()).thenReturn(java.util.Map.of(new Block(26647, 18862), true, new Block(27529, 18033), false));

        StatsReportDTO report = service.report(1);

        assertThat(report.categories()).containsOnlyKeys("scene");
        assertThat(report.mapBlocks()).extracting(StatsReportDTO.MapBlock::x, StatsReportDTO.MapBlock::hits, StatsReportDTO.MapBlock::state)
                .containsExactly(
                        org.assertj.core.api.Assertions.tuple(26647, 12L, "stored"),
                        org.assertj.core.api.Assertions.tuple(27529, 7L, "waiting"),
                        org.assertj.core.api.Assertions.tuple(30000, 1L, "none"));
        // centre of the block of the Place du Commerce, Nantes
        assertThat(report.mapBlocks().get(0).latitude()).isBetween(47.21, 47.22);
        assertThat(report.mapBlocks().get(0).longitude()).isBetween(-1.565, -1.55);
    }

    @Test
    void theReportPeriodIsBounded() {
        service.report(100_000);
        verify(repository).totalsSince(TODAY.minusDays(StatRules.MAX_REPORT_DAYS - 1L));

        service.report(-5);
        verify(repository).totalsSince(TODAY);
    }

    @Test
    void theNightlyPurgeForgetsStatisticsOlderThan25Months() {
        service.purgeOldStatistics();

        verify(repository).deleteBefore(LocalDate.of(2024, 5, 15));
    }
}
