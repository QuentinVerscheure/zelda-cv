package zeldaCV.dto;

import java.util.List;
import java.util.Map;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Aggregated, anonymous usage statistics over a period")
public record StatsReportDTO(
        @Schema(description = "First day of the period (Europe/Paris)", example = "2026-11-25") String from,
        @Schema(description = "Last day of the period (Europe/Paris)", example = "2026-12-24") String to,
        @Schema(description = "Page loads over the period") long visits,
        @Schema(description = "Sum of the daily unique visitors (someone coming on two days counts twice)") long uniqueVisitors,
        List<Day> days,
        @Schema(description = "Counters by category (scene, action, referrer, device, duration), most frequent first")
        Map<String, List<Count>> categories,
        @Schema(description = "Blocks of the real world map asked the most to this server, most frequent first")
        List<MapBlock> mapBlocks) {

    public record Day(String day, long visits, long uniqueVisitors) {
    }

    public record Count(String name, long hits) {
    }

    /**
     * A block of the real world grid (about 500 m) and how many times it was asked.
     * state: "stored" (served by this server), "waiting" (will be downloaded by the scheduled task),
     * "none" (the visitors get it from the public map services).
     */
    public record MapBlock(int x, int y, long hits, String state, double latitude, double longitude) {
    }
}
