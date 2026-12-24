package zeldaCV.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.zip.GZIPInputStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import zeldaCV.repository.MapBlockRepository;
import zeldaCV.repository.MapBlockRepository.Pending;
import zeldaCV.util.MapGrid;
import zeldaCV.util.MapGrid.Block;

class MapBlockServiceTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2027, 1, 10, 3, 0);
    private static final Block BLOCK = new Block(26647, 18862);
    private static final String ANSWER = "{\"version\":0.6,\"elements\":["
            + "{\"type\":\"node\",\"id\":1,\"lat\":47.2,\"lon\":-1.5},"
            + "{\"type\": \"node\", \"id\": 2, \"lat\": 47.2, \"lon\": -1.5, \"tags\": {\"amenity\": \"bench\"}},"
            + "{\"type\":\"way\",\"id\":3,\"nodes\":[1,2],\"tags\":{\"highway\":\"footway\"}}]}";

    private MapBlockRepository repository;
    private OpenStreetMapClient client;
    private MapBlockService service;

    @BeforeEach
    void setUp() {
        repository = mock(MapBlockRepository.class);
        client = mock(OpenStreetMapClient.class);
        service = new MapBlockService(repository, client);
        ReflectionTestUtils.setField(service, "refreshAfterDays", 730L);
    }

    @Test
    void storesTheWholeAnswerCompressed() throws Exception {
        when(repository.nextToFetch(NOW.minusDays(730))).thenReturn(Optional.of(new Pending(BLOCK, 0)));
        when(client.fetch(MapGrid.boundsOf(BLOCK))).thenReturn(Optional.of(ANSWER));

        assertThat(service.fetchNext(NOW)).isTrue();

        ArgumentCaptor<byte[]> stored = ArgumentCaptor.forClass(byte[].class);
        verify(repository).store(eq(BLOCK), stored.capture(), eq(3), eq(NOW));
        String unzipped = new String(new GZIPInputStream(new ByteArrayInputStream(stored.getValue())).readAllBytes(), StandardCharsets.UTF_8);
        assertThat(unzipped).isEqualTo(ANSWER);
    }

    @Test
    void doesNothingWhenEveryBlockIsStoredAndRecent() {
        when(repository.nextToFetch(any())).thenReturn(Optional.empty());

        assertThat(service.fetchNext(NOW)).isFalse();

        verify(client, never()).fetch(any());
    }

    @Test
    void keepsWhatIsStoredWhenTheDownloadFails() {
        when(repository.nextToFetch(any())).thenReturn(Optional.of(new Pending(BLOCK, 5000)));
        when(client.fetch(any())).thenReturn(Optional.empty());

        assertThat(service.fetchNext(NOW)).isFalse();

        verify(repository).markAttempt(BLOCK, NOW);
        verify(repository, never()).store(any(), any(), anyInt(), any());
    }

    @Test
    void keepsWhatIsStoredWhenTheNewAnswerIsAbnormallySmall() {
        when(repository.nextToFetch(any())).thenReturn(Optional.of(new Pending(BLOCK, 5000)));
        when(client.fetch(any())).thenReturn(Optional.of(ANSWER));

        assertThat(service.fetchNext(NOW)).isFalse();

        verify(repository).markAttempt(BLOCK, NOW);
        verify(repository, never()).store(any(), any(), anyInt(), any());
    }

    @Test
    void refusesAnAnswerThatIsNotMapData() {
        when(repository.nextToFetch(any())).thenReturn(Optional.of(new Pending(BLOCK, 0)));
        when(client.fetch(any())).thenReturn(Optional.of("<html>Too many requests</html>"));

        assertThat(service.fetchNext(NOW)).isFalse();

        verify(repository, never()).store(any(), any(), anyInt(), any());
    }

    @Test
    void countsTheElementsOfAnAnswer() {
        assertThat(MapBlockService.countElements(ANSWER)).isEqualTo(3);
        assertThat(MapBlockService.countElements("{\"elements\":[]}")).isZero();
        assertThat(MapBlockService.countElements("not json")).isEqualTo(-1);
    }
}
