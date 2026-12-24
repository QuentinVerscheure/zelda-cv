package zeldaCV.util;

import java.util.ArrayList;
import java.util.List;

/**
 * Grid of the real world map. The whole world is one big picture in the Web Mercator projection,
 * {@link #WORLD_PIXELS} pixels around the globe (about 8 pixels per metre in France), cut into
 * square blocks of {@link #BLOCK_PIXELS} pixels (about 500 m): one block = one stored answer of the
 * map data API. The browser cuts each block into 4 x 4 drawing tiles.
 *
 * Duplicated in the frontend (real world scene): keep both in step.
 */
public final class MapGrid {

    public static final double WORLD_PIXELS = 220_200_960d;
    public static final int BLOCK_PIXELS = 4096;
    /** Data is asked a bit beyond the block (about 60 m): a building on the border is drawn whole. */
    public static final int MARGIN_PIXELS = 512;
    private static final double EARTH_CIRCUMFERENCE_METERS = 40_075_016.686;

    /** A block of the grid: column and row. */
    public record Block(int x, int y) {
    }

    /** Zone covered by a block, margin included, in degrees. */
    public record Bounds(double south, double west, double north, double east) {
    }

    private MapGrid() {
    }

    public static double pixelX(double longitude) {
        return WORLD_PIXELS * (longitude + 180) / 360;
    }

    public static double pixelY(double latitude) {
        double phi = Math.toRadians(latitude);
        return WORLD_PIXELS * (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2;
    }

    public static double longitude(double pixelX) {
        return pixelX / WORLD_PIXELS * 360 - 180;
    }

    public static double latitude(double pixelY) {
        return Math.toDegrees(Math.atan(Math.sinh(Math.PI * (1 - 2 * pixelY / WORLD_PIXELS))));
    }

    /** True for a block that exists on the grid. */
    public static boolean exists(int x, int y) {
        int blocks = (int) (WORLD_PIXELS / BLOCK_PIXELS);
        return x >= 0 && x < blocks && y >= 0 && y < blocks;
    }

    public static Block blockAt(double latitude, double longitude) {
        return new Block((int) Math.floor(pixelX(longitude) / BLOCK_PIXELS), (int) Math.floor(pixelY(latitude) / BLOCK_PIXELS));
    }

    public static Bounds boundsOf(Block block) {
        double left = (double) block.x() * BLOCK_PIXELS - MARGIN_PIXELS;
        double top = (double) block.y() * BLOCK_PIXELS - MARGIN_PIXELS;
        double size = BLOCK_PIXELS + 2 * MARGIN_PIXELS;
        return new Bounds(latitude(top + size), longitude(left), latitude(top), longitude(left + size));
    }

    /** Every block that has a part closer than radiusMeters (east-west or north-south) to the point. */
    public static List<Block> blocksAround(double latitude, double longitude, double radiusMeters) {
        double pixelsPerMeter = WORLD_PIXELS / (EARTH_CIRCUMFERENCE_METERS * Math.cos(Math.toRadians(latitude)));
        double radius = radiusMeters * pixelsPerMeter;
        double x = pixelX(longitude);
        double y = pixelY(latitude);
        List<Block> blocks = new ArrayList<>();
        for (int by = (int) Math.floor((y - radius) / BLOCK_PIXELS); by <= (int) Math.floor((y + radius) / BLOCK_PIXELS); by++) {
            for (int bx = (int) Math.floor((x - radius) / BLOCK_PIXELS); bx <= (int) Math.floor((x + radius) / BLOCK_PIXELS); bx++) {
                blocks.add(new Block(bx, by));
            }
        }
        return blocks;
    }
}
