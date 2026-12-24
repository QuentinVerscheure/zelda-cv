package zeldaCV.controller;

import java.util.Map;
import java.util.concurrent.TimeUnit;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import zeldaCV.service.MapBlockService;
import zeldaCV.service.StatsService;
import zeldaCV.util.MapGrid;

/**
 * Real world map: raw OpenStreetMap data stored for the most visited zones. Read only: no map data
 * coming from a visitor is stored; the server only counts, anonymously, which blocks are asked.
 */
@RestController
@RequestMapping({"/api/map"})
@Tag(name = "Map", description = "Raw OpenStreetMap data (ODbL, © OpenStreetMap contributors) stored for the most visited zones of the real world map.")
public class MapController {

    private final MapBlockService mapBlockService;
    private final StatsService statsService;

    public MapController(MapBlockService mapBlockService, StatsService statsService) {
        this.mapBlockService = mapBlockService;
        this.statsService = statsService;
    }

    @GetMapping("/blocks/{x}/{y}")
    @Operation(summary = "Raw map data of one block of the grid",
        description = "The answer of the map data API for this block ({\"elements\": [...]}), gzip-compressed. "
            + "404 when the block is not stored: the browser then asks the public API itself. "
            + "Each request adds one to the anonymous daily counter of the block.")
    public ResponseEntity<byte[]> block(@PathVariable("x") int x, @PathVariable("y") int y, HttpServletRequest request) {
        if (!MapGrid.exists(x, y)) {
            return ResponseEntity.notFound().build();
        }
        // anonymous counter of the zones asked: the owner sees which ones deserve to be stored
        statsService.recordMapBlock(x, y, request.getHeader("User-Agent"));
        return mapBlockService.find(x, y)
                .map(data -> ResponseEntity.ok()
                        .contentType(MediaType.APPLICATION_JSON)
                        .header(HttpHeaders.CONTENT_ENCODING, "gzip")
                        .cacheControl(CacheControl.maxAge(1, TimeUnit.DAYS).cachePublic())
                        .body(data))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/status")
    @Operation(summary = "Progress of the storage", description = "Number of blocks wanted and stored, size, date of the oldest download.")
    public Map<String, Object> status() {
        return mapBlockService.status();
    }
}
