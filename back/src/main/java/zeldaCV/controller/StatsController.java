package zeldaCV.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import zeldaCV.dto.StatEventDTO;
import zeldaCV.dto.StatsReportDTO;
import zeldaCV.service.StatsService;

/**
 * Anonymous usage statistics: the browser reports what a visit did (house entered, CV downloaded...),
 * the server only keeps daily counters. No cookie, no stored IP address, no visitor identifier.
 */
@RestController
@RequestMapping({"/api/stats"})
@Tag(name = "Stats", description = "Anonymous usage statistics: daily counters only, without cookie, stored IP or visitor identifier. "
        + "Reading them is reserved to the owner of the site.")
public class StatsController {

    public static final String TOKEN_HEADER = "X-Stats-Token";

    private final StatsService statsService;

    public StatsController(StatsService statsService) {
        this.statsService = statsService;
    }

    @PostMapping("/events")
    @Operation(summary = "Count one usage event",
        description = "Adds one to today's counter for this category and name. Requests from bots are ignored. Rate limited per IP.")
    public ResponseEntity<Void> recordEvent(@Valid @RequestBody StatEventDTO event, HttpServletRequest request) {
        statsService.record(event.getCategory(), event.getName(), request.getRemoteAddr(), request.getHeader("User-Agent"));
        return ResponseEntity.noContent().build();
    }

    @GetMapping
    @Operation(summary = "Read the statistics",
        description = "Totals over the last days. Requires the owner's token in the " + TOKEN_HEADER
            + " header; answers 404 when no token is configured on the server.")
    public StatsReportDTO report(
            @Parameter(in = ParameterIn.HEADER, name = TOKEN_HEADER, required = true, description = "Owner's token")
            @RequestHeader(name = TOKEN_HEADER, required = false) String token,
            @Parameter(description = "Number of days, today included (1 to 760)")
            @RequestParam(name = "days", defaultValue = "30") int days) {
        statsService.checkToken(token);
        return statsService.report(days);
    }
}
