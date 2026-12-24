package zeldaCV.util;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.List;

import org.junit.jupiter.api.Test;

import zeldaCV.util.MapGrid.Block;
import zeldaCV.util.MapGrid.Bounds;

class MapGridTest {

    // Place du Commerce, Nantes
    private static final double LAT = 47.2132;
    private static final double LON = -1.558;

    @Test
    void aPlaceAlwaysFallsInTheSameBlock() {
        // the frontend computes the same numbers: this value is checked there too
        assertThat(MapGrid.blockAt(LAT, LON)).isEqualTo(new Block(26647, 18862));
    }

    @Test
    void pixelsConvertBackToTheSameCoordinates() {
        assertThat(MapGrid.latitude(MapGrid.pixelY(LAT))).isCloseTo(LAT, within(1e-9));
        assertThat(MapGrid.longitude(MapGrid.pixelX(LON))).isCloseTo(LON, within(1e-9));
        // north is up: a bigger latitude is a smaller row
        assertThat(MapGrid.pixelY(LAT + 0.01)).isLessThan(MapGrid.pixelY(LAT));
    }

    @Test
    void theBoundsOfABlockCoverItWithAMarginAllAround() {
        Bounds bounds = MapGrid.boundsOf(MapGrid.blockAt(LAT, LON));
        assertThat(LAT).isBetween(bounds.south(), bounds.north());
        assertThat(LON).isBetween(bounds.west(), bounds.east());
        // about 630 m: a block of about 500 m plus about 60 m on each side
        double heightMeters = (bounds.north() - bounds.south()) * 110_540;
        double widthMeters = (bounds.east() - bounds.west()) * 111_320 * Math.cos(Math.toRadians(LAT));
        assertThat(heightMeters).isBetween(600d, 660d);
        assertThat(widthMeters).isBetween(600d, 660d);
    }

    @Test
    void neighbourBlocksOverlapOnlyByTheirMargins() {
        Block block = MapGrid.blockAt(LAT, LON);
        Bounds here = MapGrid.boundsOf(block);
        Bounds east = MapGrid.boundsOf(new Block(block.x() + 1, block.y()));
        double overlap = here.east() - east.west();
        assertThat(overlap).isCloseTo((here.east() - here.west()) * 2 * MapGrid.MARGIN_PIXELS / (MapGrid.BLOCK_PIXELS + 2 * MapGrid.MARGIN_PIXELS), within(1e-9));
    }

    @Test
    void blocksAroundAPlaceCoverItsSurroundings() {
        List<Block> blocks = MapGrid.blocksAround(LAT, LON, 500);
        assertThat(blocks).contains(MapGrid.blockAt(LAT, LON)).doesNotHaveDuplicates();
        // 1 km across with blocks of about 500 m: 2 or 3 blocks in each direction
        assertThat(blocks.size()).isBetween(4, 9);
        assertThat(blocks).contains(MapGrid.blockAt(LAT + 0.004, LON), MapGrid.blockAt(LAT, LON - 0.006));
    }
}
