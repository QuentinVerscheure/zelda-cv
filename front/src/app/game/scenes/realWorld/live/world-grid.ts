/**
 * Grid of the real world map. The whole world is one big picture in the Web Mercator projection,
 * WORLD_PIXELS pixels around the globe (about 8 pixels per metre in France):
 * - blocks of BLOCK pixels (about 500 m): one block = one answer of the map data API,
 * - tiles of TILE pixels (about 125 m): what the browser draws and displays, 4 x 4 per block.
 * Duplicated in the backend (zeldaCV.util.MapGrid): keep both in step.
 */
export const WORLD_PIXELS = 220_200_960;
export const BLOCK = 4096;
export const TILE = 1024;
/** Data is asked a bit beyond the block: a building on the border is drawn whole. */
export const BLOCK_MARGIN = 512;

export const worldX = (longitude: number) => (WORLD_PIXELS * (longitude + 180)) / 360;
export const worldY = (latitude: number) =>
  (WORLD_PIXELS * (1 - Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)) / Math.PI)) / 2;
export const longitudeOf = (x: number) => (x / WORLD_PIXELS) * 360 - 180;
export const latitudeOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD_PIXELS))) * 180) / Math.PI;

/** Zone covered by a block, margin included: south, west, north, east in degrees. */
export function blockBounds(blockX: number, blockY: number): [number, number, number, number] {
  const left = blockX * BLOCK - BLOCK_MARGIN;
  const top = blockY * BLOCK - BLOCK_MARGIN;
  const size = BLOCK + 2 * BLOCK_MARGIN;
  return [latitudeOf(top + size), longitudeOf(left), latitudeOf(top), longitudeOf(left + size)];
}
