package zeldaCV.service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.zip.GZIPInputStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import zeldaCV.util.MapGrid.Bounds;

/**
 * Downloads the raw OpenStreetMap data of a zone, as JSON ({"elements": [...]}): first from
 * Overpass (the public service made for reading the map), then from the main OpenStreetMap API.
 * Both give the nodes of the zone, the ways that use them with all their nodes, and the
 * multipolygon relations of the zone.
 */
@Component
public class OpenStreetMapClient {

    private static final Logger log = LoggerFactory.getLogger(OpenStreetMapClient.class);

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20)).build();

    @Value("${app.map.overpass-url:https://overpass-api.de/api/interpreter}")
    private String overpassUrl;

    @Value("${app.map.osm-api-url:https://api.openstreetmap.org/api/0.6/map.json}")
    private String osmApiUrl;

    /** Both services ask the programs that call them to say who they are. */
    @Value("${app.map.user-agent:zelda-cv (https://quentinverscheure.fr)}")
    private String userAgent;

    /** The JSON answer for that zone, empty when no service answered properly. */
    public Optional<String> fetch(Bounds bounds) {
        String box = String.format(Locale.ROOT, "%.7f,%.7f,%.7f,%.7f", bounds.south(), bounds.west(), bounds.north(), bounds.east());
        String query = "[out:json][timeout:60];(node(" + box + ");way(" + box + ");)->.core;"
                + "relation(" + box + ")[\"type\"=\"multipolygon\"]->.mp;"
                + ".core out body;.mp out body;way.core;>;out skel qt;";
        Optional<String> answer = send("Overpass", HttpRequest.newBuilder(URI.create(overpassUrl))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString("data=" + URLEncoder.encode(query, StandardCharsets.UTF_8))));
        if (answer.isPresent()) {
            return answer;
        }
        String bbox = String.format(Locale.ROOT, "%.7f,%.7f,%.7f,%.7f", bounds.west(), bounds.south(), bounds.east(), bounds.north());
        return send("OpenStreetMap API", HttpRequest.newBuilder(URI.create(osmApiUrl + "?bbox=" + bbox)).GET());
    }

    private Optional<String> send(String service, HttpRequest.Builder request) {
        try {
            HttpResponse<byte[]> response = http.send(
                    request.header("User-Agent", userAgent).header("Accept-Encoding", "gzip").timeout(Duration.ofSeconds(120)).build(),
                    HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() != 200) {
                log.warn("Map data: {} answered HTTP {}", service, response.statusCode());
                return Optional.empty();
            }
            boolean gzipped = response.headers().firstValue("Content-Encoding").map(v -> v.toLowerCase(Locale.ROOT).contains("gzip")).orElse(false);
            byte[] body = gzipped ? new GZIPInputStream(new ByteArrayInputStream(response.body())).readAllBytes() : response.body();
            return Optional.of(new String(body, StandardCharsets.UTF_8));
        } catch (IOException e) {
            log.warn("Map data: {} could not be reached ({})", service, e.toString());
            return Optional.empty();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        }
    }
}
