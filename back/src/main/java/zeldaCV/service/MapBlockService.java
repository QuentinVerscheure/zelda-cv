package zeldaCV.service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPOutputStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ClassPathResource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import zeldaCV.repository.MapBlockRepository;
import zeldaCV.repository.MapBlockRepository.Pending;
import zeldaCV.util.MapGrid;
import zeldaCV.util.MapGrid.Block;

/**
 * Real world map: keeps the raw answers of the map data API for the zones most likely to be
 * visited (around the places of map-places.json), so that visitors get them from this server
 * instead of the public API.
 * - A scheduled task downloads one block at a time, slowly: the public services ask for a light
 *   use. Once every block is stored, it refreshes the oldest ones (every two years by default).
 * - The whole answer is kept, not only what the drawing uses today.
 * - Nothing coming from a visitor is stored: a zone that is not here is asked by the browser
 *   directly to the public API.
 */
@Service
public class MapBlockService {

    private static final Logger log = LoggerFactory.getLogger(MapBlockService.class);
    private static final Pattern PLACE = Pattern.compile("\"lat\"\\s*:\\s*(-?[0-9.]+)\\s*,\\s*\"lon\"\\s*:\\s*(-?[0-9.]+)");
    private static final Pattern ELEMENT = Pattern.compile("\"type\"\\s*:\\s*\"(node|way|relation)\"");

    private final MapBlockRepository repository;
    private final OpenStreetMapClient client;

    @Value("${app.map.prefetch.enabled:true}")
    private boolean enabled;

    @Value("${app.map.prefetch.radius-meters:500}")
    private double radiusMeters;

    @Value("${app.map.refresh-after-days:730}")
    private long refreshAfterDays;

    public MapBlockService(MapBlockRepository repository, OpenStreetMapClient client) {
        this.repository = repository;
        this.client = client;
    }

    /** At startup: the blocks around every place of map-places.json are declared as wanted. */
    @EventListener(ApplicationReadyEvent.class)
    public void declareWantedBlocks() {
        Set<Block> blocks = new LinkedHashSet<>();
        Matcher place = PLACE.matcher(readPlaces());
        while (place.find()) {
            blocks.addAll(MapGrid.blocksAround(Double.parseDouble(place.group(1)), Double.parseDouble(place.group(2)), radiusMeters));
        }
        blocks.forEach(repository::want);
        log.info("Map data: {} blocks wanted around the known places", blocks.size());
    }

    /** One block per run (every hour by default): about 24 requests a day to the public services. */
    @Scheduled(initialDelayString = "${app.map.prefetch.initial-delay-ms:120000}", fixedDelayString = "${app.map.prefetch.interval-ms:3600000}")
    public void scheduledFetch() {
        if (enabled) {
            fetchNext(LocalDateTime.now());
        }
    }

    /** Downloads the next block of the queue; false when there was nothing to do or the download failed. */
    public boolean fetchNext(LocalDateTime now) {
        Optional<Pending> next = repository.nextToFetch(now.minusDays(refreshAfterDays));
        if (next.isEmpty()) {
            return false;
        }
        Block block = next.get().block();
        Optional<String> answer = client.fetch(MapGrid.boundsOf(block));
        int elements = answer.map(MapBlockService::countElements).orElse(-1);
        // a failed download, or an answer much smaller than the stored one (a service in trouble
        // can answer an almost empty map): what is stored stays
        if (elements < 0 || elements * 2 < next.get().storedElements()) {
            repository.markAttempt(block, now);
            log.warn("Map data: block {},{} not updated ({} elements, {} stored)", block.x(), block.y(), elements, next.get().storedElements());
            return false;
        }
        repository.store(block, gzip(answer.get()), elements, now);
        log.info("Map data: block {},{} stored ({} elements)", block.x(), block.y(), elements);
        return true;
    }

    /** The stored answer of a block (gzip-compressed JSON), if any. */
    public Optional<byte[]> find(int x, int y) {
        return repository.find(new Block(x, y));
    }

    /** Progress of the storage, for the owner of the site. */
    public Map<String, Object> status() {
        Object[] row = repository.summary();
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("wantedBlocks", ((Number) row[0]).longValue());
        status.put("storedBlocks", ((Number) row[1]).longValue());
        status.put("storedBytes", ((Number) row[2]).longValue());
        status.put("oldestDownload", row[3] == null ? null : row[3].toString());
        return status;
    }

    /** Number of map elements of an answer, -1 when it is not an answer of the map data API. */
    static int countElements(String json) {
        if (!json.stripLeading().startsWith("{") || !json.contains("\"elements\"")) {
            return -1;
        }
        Matcher element = ELEMENT.matcher(json);
        int count = 0;
        while (element.find()) {
            count++;
        }
        return count;
    }

    private static String readPlaces() {
        try (InputStream in = new ClassPathResource("map-places.json").getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static byte[] gzip(String text) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (GZIPOutputStream out = new GZIPOutputStream(bytes)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }
}
