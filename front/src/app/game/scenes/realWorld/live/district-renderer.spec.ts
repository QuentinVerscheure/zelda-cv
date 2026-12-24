import { OsmData, OsmElement, renderDistrict } from './district-renderer';

/** A 64 m x 64 m district around (47, -1.5), positions given in metres from its south-west corner. */
const LAT = 47;
const LON = -1.5;
const SIDE = 64;
const latOf = (north: number) => LAT + north / 110540;
const lonOf = (east: number) => LON + east / (111320 * Math.cos(((LAT + SIDE / 2 / 110540) * Math.PI) / 180));
// a few centimetres of margin: the size is rounded down to whole 2 m cells
const BBOX: [number, number, number, number] = [latOf(-0.05), lonOf(-0.05), latOf(SIDE + 0.05), lonOf(SIDE + 0.05)];

let nextId = 1;
const node = (east: number, north: number, tags?: Record<string, string>): OsmElement => ({
  type: 'node', id: nextId++, lat: latOf(north), lon: lonOf(east), tags,
});
function way(corners: [number, number][], tags: Record<string, string>, closed: boolean): OsmElement[] {
  const nodes = corners.map(([east, north]) => node(east, north));
  const ids = nodes.map((n) => n.id);
  return [...nodes, { type: 'way', id: nextId++, nodes: closed ? [...ids, ids[0]] : ids, tags }];
}

/** A two-floor building in the middle, a road south of it, a shop in the building, a tree and a bench. */
function district(): OsmData {
  return {
    elements: [
      ...way([[20, 30], [44, 30], [44, 46], [20, 46]], { building: 'yes', 'building:levels': '2' }, true),
      ...way([[0, 12], [64, 12]], { highway: 'residential' }, false),
      node(32, 31, { shop: 'bakery', name: 'Au bon pain' }),
      node(10, 40, { natural: 'tree' }),
      node(54, 24, { amenity: 'bench' }),
    ],
  };
}

describe('renderDistrict', () => {
  const data = district();
  const drawn = renderDistrict(data, { bbox: BBOX });
  const { map } = drawn;
  const cellAt = (east: number, north: number) =>
    map.collision[Math.floor(((SIDE - north) * 8) / map.tile)][Math.floor((east * 8) / map.tile)];
  const pixelAt = (image: { pixels: Uint8ClampedArray; width: number }, east: number, north: number) => {
    const at = (Math.floor((SIDE - north) * 8) * image.width + Math.floor(east * 8)) * 4;
    return Array.from(image.pixels.subarray(at, at + 4));
  };

  it('draws 8 pixels per metre, with a collision grid of 8 pixel cells', () => {
    expect([map.width, map.height]).toEqual([512, 512]);
    expect(map.tile).toBe(8);
    expect(map.collision.length).toBe(64);
    expect(drawn.ground[0].pixels.length).toBe(512 * 512 * 4);
  });

  it('blocks the buildings and the trees, not the road', () => {
    expect(cellAt(32, 38)).toBe('1');
    expect(cellAt(10.5, 39.5)).toBe('1');
    expect(cellAt(32, 12)).toBe('0');
  });

  it('paints the road with asphalt and the building footprint with its walls and roof', () => {
    const [r, g, b] = pixelAt(drawn.ground[0], 32, 12);
    expect(Math.abs(r - 92) + Math.abs(g - 96) + Math.abs(b - 112)).toBeLessThan(80);
    expect(pixelAt(drawn.ground[0], 32, 38)).not.toEqual(pixelAt(drawn.ground[0], 5, 55));
  });

  it('lets the top of the building rise behind it, in front of the player', () => {
    expect(map.over.length).toBeGreaterThan(0);
    const piece = map.over[0];
    // a two-floor building is 30 pixels high: its roof starts above its north wall (46 m)
    expect(piece.y).toBeLessThan((SIDE - 46) * 8);
    expect(drawn.atlases[piece.atlas].frames[piece.frame]).toEqual({ x: expect.any(Number), y: expect.any(Number), w: piece.w, h: piece.h });
  });

  it('gives the name of the shop on its front instead of drawing it', () => {
    expect(map.labels).toEqual([{ name: 'Au bon pain', x: expect.any(Number), y: expect.any(Number) }]);
    const [shop] = map.labels ?? [];
    expect(Math.abs(shop.x - 32 * 8)).toBeLessThan(17);
  });

  it('puts the foliage of the tree above the player', () => {
    expect(drawn.top.length).toBe(1);
    expect(pixelAt(drawn.top[0], 10, 41.5)[3]).toBe(255);
  });

  it('makes the player arrive on a free cell', () => {
    const row = Math.floor(map.spawn.y / map.tile);
    const column = Math.floor(map.spawn.x / map.tile);
    expect(map.collision[row][column]).toBe('0');
  });

  it('draws the same district twice the same way', () => {
    const again = renderDistrict(data, { bbox: BBOX });
    expect(again.map.collision).toEqual(map.collision);
    expect(again.ground[0].pixels).toEqual(drawn.ground[0].pixels);
  });
});
