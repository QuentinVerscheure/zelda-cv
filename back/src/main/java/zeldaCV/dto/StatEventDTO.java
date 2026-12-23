package zeldaCV.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import zeldaCV.util.StatRules;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "One anonymous usage event: it only increments today's counter for this category and name")
public class StatEventDTO {

    @NotNull(message = StatRules.CATEGORY_PATTERN_MESSAGE)
    @Pattern(regexp = StatRules.CATEGORY_PATTERN, message = StatRules.CATEGORY_PATTERN_MESSAGE)
    @Schema(example = "scene", allowableValues = {"visit", "scene", "action", "referrer", "device", "duration"})
    private String category;

    @NotNull(message = StatRules.NAME_PATTERN_MESSAGE)
    @Pattern(regexp = StatRules.NAME_PATTERN, message = StatRules.NAME_PATTERN_MESSAGE)
    @Schema(example = "sceneCV")
    private String name;
}
