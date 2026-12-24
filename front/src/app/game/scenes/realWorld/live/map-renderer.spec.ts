import { OsmData, OsmElement, prepareBlock, renderTile, RenderedTile } from './map-renderer';
import { latitudeOf, longitudeOf, TILE, worldX, worldY } from './world-grid';

/** Tile of the Place du Commerce, Nantes; the test district is placed in world pixels inside it. */
const TILE_X = Math.floor(worldX(-1.558) / TILE);
const TILE_Y = Math.floor(worldY(47.2132) / TILE);
const LEFT = TILE_X * TILE;
const TOP = TILE_Y * TILE;

let nextId = 1;
/** A node at (x, y) pixels from the top left corner of the tile. */
const node = (x: number, y: number, tags?: Record<string, string>): OsmElement => ({
  type: 'node', id: nextId++, lat: latitudeOf(TOP + y), lon: longitudeOf(LEFT + x), tags,
});
function way(corners: [number, number][], tags: Record<string, string>, closed: boolean): OsmElement[] {
  const nodes = corners.map(([x, y]) => node(x, y));
  const ids = nodes.map((n) => n.id);
  return [...nodes, { type: 'way', id: nextId++, nodes: closed ? [...ids, ids[0]] : ids, tags }];
}

/**
 * A two-floor building with a bakery, a road south of it, a tree, a bench, and a long building
 * that crosses the right border of the tile.
 */
const DATA: OsmData = {
  elements: [
    ...way([[300, 300], [500, 300], [500, 440], [300, 440]], { building: 'yes', 'building:levels': '2' }, true),
    ...way([[900, 600], [1200, 620], [1200, 760], [900, 740]], { building: 'yes', 'building:levels': '4', 'roof:material': 'roof_tiles' }, true),
    ...way([[-400, 560], [1500, 560]], { highway: 'residential' }, false),
    node(400, 436, { shop: 'bakery', name: 'Au bon pain' }),
    node(150, 300, { natural: 'tree' }),
    node(640, 480, { amenity: 'bench' }),
  ],
};

/** What the player sees of a tile: ground, then building pieces, then foliage. */
function flatten(tile: RenderedTile): Uint8ClampedArray {
  const out = new Uint8ClampedArray(tile.ground);
  const blit = (pixels: Uint8ClampedArray, x: number, y: number, w: number, h: number, sx: number, sy: number, stride: number) => {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const from = ((sy + j) * stride + sx + i) * 4;
        const to = ((y + j) * TILE + x + i) * 4;
        const alpha = pixels[from + 3] / 255;
        for (let c = 0; c < 3; c++) {
          out[to + c] = pixels[from + c] * alpha + out[to + c] * (1 - alpha);
        }
      }
    }
  };
  tile.overlays.forEach((o) => blit(tile.atlas!.pixels, o.x, o.y, o.w, o.h, o.atlasX, o.atlasY, tile.atlas!.width));
  if (tile.top) {
    blit(tile.top, 0, 0, TILE, TILE, 0, 0, TILE);
  }
  return out;
}

describe('real world tiles', () => {
  const block = prepareBlock(DATA);
  const tile = renderTile(block, TILE_X, TILE_Y);
  const cell = (x: number, y: number) => tile.collision[Math.floor(y / 8) * (TILE / 8) + Math.floor(x / 8)];
  const pixel = (pixels: Uint8ClampedArray, x: number, y: number) => Array.from(pixels.subarray((y * TILE + x) * 4, (y * TILE + x) * 4 + 4));

  it('draws a tile of 1024 pixels with a collision grid of 8 pixel cells', () => {
    expect(tile.ground.length).toBe(TILE * TILE * 4);
    expect(tile.collision.length).toBe((TILE / 8) ** 2);
  });

  it('blocks the buildings and the trees, not the road', () => {
    expect(cell(400, 370)).toBe(1);
    expect(cell(152, 296)).toBe(1);
    expect(cell(400, 560)).toBe(0);
  });

  it('paints the road with asphalt and the building over its footprint', () => {
    const [r, g, b] = pixel(tile.ground, 400, 560);
    expect(Math.abs(r - 92) + Math.abs(g - 96) + Math.abs(b - 112)).toBeLessThan(80);
    expect(pixel(tile.ground, 400, 400)).not.toEqual(pixel(tile.ground, 100, 900));
  });

  it('lets the top of a building rise behind it, in front of the player', () => {
    const piece = tile.overlays.find((o) => o.x < 400 && o.x + o.w > 400);
    // a two-floor building is 30 pixels high: its roof starts above its north wall (y = 300)
    expect(piece?.y).toBeLessThan(300);
    expect(piece!.y).toBeGreaterThan(260);
  });

  it('gives the name of the shop on its front instead of drawing it, in world pixels', () => {
    expect(tile.labels.map((l) => l.name)).toEqual(['Au bon pain']);
    expect(Math.abs(tile.labels[0].x - (LEFT + 400))).toBeLessThan(17);
    expect(tile.labels[0].y).toBeGreaterThan(TOP + 380);
  });

  it('puts the foliage of the tree above the player', () => {
    expect(tile.top).not.toBeNull();
    expect(pixel(tile.top!, 150, 288)[3]).toBe(255);
  });

  it('leaves a fence open at its gate and where a path goes through it', () => {
    // a fenced garden: a gate on its north side, a footpath through its south side, nothing on the others
    const garden: OsmData = {
      elements: [
        ...way([[600, 700], [900, 700], [900, 900], [600, 900]], { barrier: 'fence' }, true),
        node(750, 700, { barrier: 'gate' }),
        ...way([[700, 950], [700, 850]], { highway: 'footway' }, false),
      ],
    };
    const fenced = renderTile(prepareBlock(garden), TILE_X, TILE_Y);
    const blocked = (x: number, y: number) => fenced.collision[Math.floor(y / 8) * (TILE / 8) + Math.floor(x / 8)];
    expect(blocked(650, 700)).toBe(1); // the fence itself
    expect(blocked(900, 800)).toBe(1);
    expect(blocked(750, 700)).toBe(0); // the gate
    expect(blocked(700, 900)).toBe(0); // where the path enters
    expect(blocked(750, 800)).toBe(0); // inside the garden
  });

  it('draws the same thing whatever tile asks for it: two neighbours meet without a seam', () => {
    // a window shifted by half a tile must show exactly the right half of this tile and the left
    // half of its neighbour, the building that crosses the border included
    const neighbour = renderTile(block, TILE_X + 1, TILE_Y);
    const between = renderTile(block, TILE_X + 0.5, TILE_Y);
    const [a, b, c] = [flatten(tile), flatten(neighbour), flatten(between)];
    let different = 0;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const source = x < TILE / 2 ? a : b;
        const from = (y * TILE + ((x + TILE / 2) % TILE)) * 4;
        const to = (y * TILE + x) * 4;
        if (source[from] !== c[to] || source[from + 1] !== c[to + 1] || source[from + 2] !== c[to + 2]) {
          different++;
        }
      }
    }
    expect(different).toBe(0);
    const cells = TILE / 8;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const source = x < cells / 2 ? tile : neighbour;
        expect(between.collision[y * cells + x]).toBe(source.collision[y * cells + ((x + cells / 2) % cells)]);
      }
    }
    // the tiled roof of the long building is on both sides of the border
    expect(neighbour.overlays.length + neighbour.labels.length).toBeGreaterThan(0);
  });
});
