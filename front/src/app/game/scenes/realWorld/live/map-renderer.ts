/**
 * Draws the real world from raw OpenStreetMap data, in the browser, one tile at a time.
 * Same drawing as tools/real-world/render.py (which made the first images of the site), on plain
 * arrays so that it runs in a Web Worker: nothing is placed that the map does not describe.
 *
 * - prepareBlock() reads the JSON of the OpenStreetMap API or of Overpass ({ elements: [...] })
 *   for one block of the grid (world-grid.ts) and places everything in world pixels.
 * - renderTile() draws one tile of that block: ground, building pieces in front of the player,
 *   foliage on top, collision grid, names of the shops.
 *
 * Two neighbour tiles must meet without a visible seam, so nothing may depend on the tile being
 * drawn: every pattern uses world pixels, a building is painted whole (then cut by the tiles) and
 * each tile is drawn with a margin around it.
 */
import { blur, dilate, distanceToOutside, erode, fillPolygon, hash, label, mod, Point, strokeLine } from './raster';
import {
  ASPHALT, CARS, CT, DIRT, EATING, FAMILIES, FURNITURE, GRASS, GROUND_H, LAWN, NAMED_COLOURS, P, PAVE, PPM, ROOF_COLOURS,
  SAND, SETT, SLAB, STONES, SURFACES, T, UNSET, UP_H, WALK, WATER, WINDOW_SPACING, WOOD, GRAVEL,
  centre, groundColour, isClosed, isUnder, joinRings, loadSprites, shopFamily, tagNumber, Rgb, Sprite, Tags,
} from './map-style';
import { BLOCK, TILE, worldX, worldY } from './world-grid';

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  members?: { type: string; ref: number; role: string }[];
  tags?: Record<string, string>;
}

export interface OsmData {
  elements: OsmElement[];
}

/** Name of a shop or of a place, in world pixels. */
export interface WorldLabel {
  name: string;
  x: number;
  y: number;
}

/** Part of a building drawn in front of the player: position in the tile and in its atlas. */
export interface TileOverlay {
  x: number;
  y: number;
  w: number;
  h: number;
  atlasX: number;
  atlasY: number;
}

export interface RenderedTile {
  tileX: number;
  tileY: number;
  /** TILE x TILE pixels, RGBA */
  ground: Uint8ClampedArray;
  /** foliage, glass shelters: TILE x TILE pixels, null when there is none */
  top: Uint8ClampedArray | null;
  atlas: { width: number; height: number; pixels: Uint8ClampedArray } | null;
  overlays: TileOverlay[];
  /** TILE / 8 cells a side, 1 = blocked */
  collision: Uint8Array;
  labels: WorldLabel[];
}

interface Way {
  t: Tags;
  ll: Point[];
  wid: number;
  /** min x, min y, max x, max y */
  box: [number, number, number, number];
}
interface Shop {
  x: number;
  family: string;
  name: string;
  seating: boolean;
  ys: number;
}
interface Painted {
  x0: number;
  y0: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  labels: WorldLabel[];
  terraces: Point[];
}
interface Building extends Way {
  shops: Shop[];
  doors: number[];
  south: number;
  order: number;
  painted?: Painted;
}

export interface PreparedBlock {
  ways: Way[];
  points: { t: Tags; p: Point }[];
  holes: Map<number, Point[][]>;
  /** in the order of the data */
  buildings: Building[];
  /** from north to south: the order they are painted in */
  paintOrder: Building[];
  shelters: Point[][];
  lattices: Way[];
  defaultRoof: string;
  /** squares and parks the menu can send the player to */
  places: WorldLabel[];
  /** where a wall, a fence or a hedge is open: a gate, or a path that goes through it (x, y, radius) */
  openings: [number, number, number][];
}

/** Each tile is drawn with this margin around it (more than the 30 m of the "far from everything" rule). */
const MARGIN = 256;
const WINDOW = TILE + 2 * MARGIN;
/** A building rises at most this high above its footprint (9 levels, plus its outline). */
const MAX_RISE = GROUND_H + UP_H * 8 + 4;
/** Painted buildings are kept to be reused by the neighbour tiles, up to this many bytes. */
const PAINTED_CACHE_BYTES = 48 * 1024 * 1024;
const ATLAS_WIDTH = 2048;

const boxOf = (ll: Point[]): [number, number, number, number] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ll) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
};

const BARRIERS = ['wall', 'retaining_wall', 'city_wall', 'fence', 'hedge'];
/** Points of the map where a barrier lets people through. */
const GATES = ['gate', 'entrance', 'lift_gate', 'swing_gate', 'sliding_gate', 'wicket_gate', 'kissing_gate', 'turnstile', 'stile', 'door'];
/** Half width of the gap left in a barrier for a gate, in pixels: the player goes through easily. */
const GATE_RADIUS = 14;

/** Point where two segments cross (ends included), or null. Segments lying on each other do not count. */
function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < 1e-9) {
    return null;
  }
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / denominator;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / denominator;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * rx, a[1] + t * ry] : null;
}

/** Crossings of the vertical line at `x` with the outline of a polygon, sorted from north to south. */
function crossings(rings: Point[][], x: number): number[] {
  const out: number[] = [];
  for (const ring of rings) {
    for (let k = 0; k + 1 < ring.length; k++) {
      const [xa, ya] = ring[k];
      const [xb, yb] = ring[k + 1];
      if ((xa <= x && x < xb) || (xb <= x && x < xa)) {
        out.push(ya + ((x - xa) / (xb - xa)) * (yb - ya));
      }
    }
  }
  return out.sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------------------------
// 1. reading a block
// ---------------------------------------------------------------------------------------------
export function prepareBlock(osm: OsmData): PreparedBlock {
  const nodes = new Map<number, Point>();
  const tagged = new Set<number>();
  const points: { t: Tags; p: Point }[] = [];
  const ways: Way[] = [];
  const rawWays = new Map<number, Point[]>();
  const holes = new Map<number, Point[][]>();
  for (const el of osm.elements) {
    if (el.type === 'node' && el.lat != null && el.lon != null) {
      let p = nodes.get(el.id);
      if (!p) {
        p = [worldX(el.lon), worldY(el.lat)];
        nodes.set(el.id, p);
      }
      // (Overpass can give a node twice: once with its tags, once as a bare point of a way)
      if (el.tags && Object.keys(el.tags).length && !tagged.has(el.id)) {
        tagged.add(el.id);
        points.push({ t: el.tags, p });
      }
    }
  }
  for (const el of osm.elements) {
    if (el.type === 'way' && el.nodes && !rawWays.has(el.id)) {
      const ll = el.nodes.filter((n) => nodes.has(n)).map((n) => nodes.get(n) as Point);
      rawWays.set(el.id, ll);
      if (el.tags && Object.keys(el.tags).length && ll.length >= 2) {
        ways.push({ t: el.tags, ll, wid: el.id, box: boxOf(ll) });
      }
    }
  }
  for (const el of osm.elements) {
    if (el.type !== 'relation' || el.tags?.['type'] !== 'multipolygon' || !el.members) {
      continue;
    }
    const ringsOf = (role: string) =>
      joinRings(
        (el.members ?? [])
          .filter((m) => m.type === 'way' && m.role === role && rawWays.has(m.ref))
          .map((m) => rawWays.get(m.ref) as Point[])
      );
    const inner = ringsOf('inner');
    ringsOf('outer').forEach((ring, k) => {
      const wid = el.id * 7 + k;
      ways.push({ t: { ...el.tags, area: 'yes' }, ll: ring, wid, box: boxOf(ring) });
      holes.set(wid, inner);
    });
  }

  const buildings: Building[] = [];
  const shelters: Point[][] = [];
  const lattices: Way[] = [];
  for (const way of ways) {
    const { t, ll } = way;
    if ('building' in t && isClosed(ll) && t['building'] !== 'no' && !isUnder(t)) {
      if (t['building'] === 'roof' || t['amenity'] === 'shelter') {
        shelters.push(ll);
      } else if (t['man_made'] === 'tower' && (tagNumber(t['height']) || 0) >= 100) {
        lattices.push(way); // big lattice tower (Eiffel tower): the player walks under it
      } else if (buildings.length < 65535) {
        buildings.push({ ...way, shops: [], doors: [], south: way.box[3], order: buildings.length });
      }
    } else if (t['amenity'] === 'shelter' && isClosed(ll)) {
      shelters.push(ll);
    }
  }

  /** building under a point, and whether the point is nearer to its south wall than to its north wall */
  const southWall = (px: number, py: number) => {
    const x = Math.round(px);
    const y = Math.round(py);
    for (const [dx, dy] of [[0, 0], [0, 8], [0, -8], [8, 0], [-8, 0], [0, 16], [0, -16], [16, 0], [-16, 0]]) {
      const xx = x + dx;
      const yy = y + dy;
      // the last building of the data that covers the point: it is the one drawn there
      for (let k = buildings.length - 1; k >= 0; k--) {
        const b = buildings[k];
        if (xx < b.box[0] || xx > b.box[2] || yy < b.box[1] || yy > b.box[3]) {
          continue;
        }
        const walls = crossings([b.ll], xx);
        const index = walls.findIndex((wall) => wall > yy);
        if (index % 2 !== 1) {
          continue; // outside the outline
        }
        const inHole = (holes.get(b.wid) ?? []).some((hole) => crossings([hole], xx).filter((wall) => wall > yy).length % 2 === 1);
        if (inHole) {
          continue;
        }
        // the stretch of the building around the point, between two walls (its own or a courtyard's)
        const all = crossings([b.ll, ...(holes.get(b.wid) ?? [])], xx);
        const next = all.findIndex((wall) => wall > yy);
        const yn = Math.ceil(all[next - 1]);
        const ys = Math.floor(all[next]);
        return { building: b, x: xx, south: ys - yy <= yy - yn + 16, ys };
      }
    }
    return null;
  };

  const shopItems = [...points, ...ways.filter(({ t }) => !('building' in t)).map(({ t, ll }) => ({ t, p: centre(ll) }))];
  for (const { t, p } of shopItems) {
    const family = shopFamily(t);
    const isDoor = ['yes', 'main', 'shop', 'home', 'staircase'].includes(t['entrance']) || ['yes', 'hinged'].includes(t['door']);
    const isShop = family && ['0', '0;1', '0;-1', '-1;0', '0;1;2'].includes(t['level'] ?? '0');
    if (!isDoor && !isShop) {
      continue;
    }
    const wall = southWall(p[0], p[1]);
    if (!wall?.south) {
      continue;
    }
    if (isDoor) {
      wall.building.doors.push(wall.x);
    }
    if (isShop) {
      const seating = ['yes', 'terrace', 'sidewalk', 'pedestrian_zone', 'street'].includes(t['outdoor_seating']);
      wall.building.shops.push({ x: wall.x, family: family as string, name: t['name'] ?? '', seating, ys: wall.ys });
    }
  }
  for (const b of buildings) {
    const family = shopFamily(b.t); // shop that fills a whole building
    if (family) {
      b.shops.push({ x: Math.trunc((b.box[0] + b.box[2]) / 2), family, name: b.t['name'] ?? '', seating: false, ys: 0 });
    }
  }

  // roofs without a given material take the most common one of the block
  const roofTags = buildings.map((b) => b.t['roof:material']).filter((m) => m in ROOF_COLOURS);
  const counts = new Map<string, number>();
  roofTags.forEach((m) => counts.set(m, (counts.get(m) ?? 0) + 1));
  let defaultRoof = 'slate';
  counts.forEach((count, material) => {
    if (count > (counts.get(defaultRoof) ?? 0) || (count === counts.get(defaultRoof) && material < defaultRoof)) {
      defaultRoof = material;
    }
  });

  const places = ways
    .filter(
      ({ t, ll }) =>
        t['name'] && isClosed(ll) &&
        (t['place'] === 'square' || (t['highway'] === 'pedestrian' && t['name'].includes('Place')) || ['park', 'garden'].includes(t['leisure']))
    )
    .map(({ t, ll }) => ({ name: t['name'], x: Math.trunc(centre(ll)[0]), y: Math.trunc(centre(ll)[1]) }));

  // a wall, a fence or a hedge is open where the map puts a gate, and where a street or a path goes
  // through it: nobody is locked out of a park that has entrances
  const openings: [number, number, number][] = [];
  for (const { t, p } of points) {
    if (GATES.includes(t['barrier']) || t['entrance']) {
      openings.push([p[0], p[1], GATE_RADIUS]);
    }
  }
  const barriers = ways.filter(({ t }) => BARRIERS.includes(t['barrier']));
  const paths = ways.filter(({ t }) => (t['highway'] in CARS || t['highway'] in WALK) && !isUnder(t));
  for (const barrier of barriers) {
    for (const path of paths) {
      if (
        path.box[2] < barrier.box[0] || path.box[0] > barrier.box[2] ||
        path.box[3] < barrier.box[1] || path.box[1] > barrier.box[3]
      ) {
        continue;
      }
      const width = (CARS[path.t['highway']] || WALK[path.t['highway']]) * PPM;
      for (let i = 0; i + 1 < barrier.ll.length; i++) {
        for (let k = 0; k + 1 < path.ll.length; k++) {
          const at = crossing(barrier.ll[i], barrier.ll[i + 1], path.ll[k], path.ll[k + 1]);
          if (at) {
            openings.push([at[0], at[1], Math.max(GATE_RADIUS, width / 2 + 4)]);
          }
        }
      }
    }
  }

  const paintOrder = buildings.slice().sort((p, q) => p.south - q.south || p.order - q.order);
  return { ways, points, holes, buildings, paintOrder, shelters, lattices, defaultRoof, places, openings };
}

// ---------------------------------------------------------------------------------------------
// 2. painting a building (whole, in world pixels: the same picture whatever tile asks for it)
// ---------------------------------------------------------------------------------------------
const paintedQueue: Building[] = [];
let paintedBytes = 0;

function painted(b: Building, block: PreparedBlock): Painted | null {
  if (b.painted) {
    return b.painted;
  }
  const result = paintBuilding(b, block);
  if (result) {
    b.painted = result;
    paintedQueue.push(b);
    paintedBytes += result.pixels.length;
    while (paintedBytes > PAINTED_CACHE_BYTES && paintedQueue.length > 1) {
      const old = paintedQueue.shift() as Building;
      paintedBytes -= old.painted?.pixels.length ?? 0;
      old.painted = undefined;
    }
  }
  return result;
}

/**
 * True when a building is close to the border of a block of the grid. Its neighbour block draws it
 * too, with other data around it: what depends on the rest of the block (the default roof) must
 * then be the same for everybody.
 */
function nearBlockBorder(b: Building): boolean {
  const reach = 128;
  return (
    Math.floor((b.box[0] - reach) / BLOCK) !== Math.floor((b.box[2] + reach) / BLOCK) ||
    Math.floor((b.box[1] - reach - MAX_RISE) / BLOCK) !== Math.floor((b.box[3] + reach) / BLOCK)
  );
}

function paintBuilding(b: Building, block: PreparedBlock): Painted | null {
  const t = b.t;
  const kind = t['building'];
  const worship = ['church', 'cathedral', 'chapel', 'basilica'].includes(kind) || t['amenity'] === 'place_of_worship';
  const floors = (t['building:levels'] ?? '').trim();
  let levels = floors === '' ? NaN : Math.trunc(Number(floors));
  if (Number.isNaN(levels)) {
    levels = Math.round(tagNumber(t['height']) / 3.2); // height in metres, when the floors are not given
  }
  if (!(levels > 0)) {
    levels = worship ? 6 : ['garage', 'garages', 'shed', 'kiosk', 'hut', 'service', 'toilets'].includes(kind) ? 1 : 3;
  }
  levels = Math.max(1, Math.min(9, levels));
  const hpx = GROUND_H + UP_H * (levels - 1);
  const x0 = Math.floor(b.box[0] - 2);
  const y0 = Math.floor(b.box[1] - hpx - 3);
  const w = Math.floor(b.box[2] + 3) - x0;
  const h = Math.floor(b.box[3] + 3) - y0;
  if (w < 3 || h < 3 || w * h > 16_000_000) {
    return null;
  }
  const n = w * h;
  const F = new Uint8Array(n);
  const ringHoles = block.holes.get(b.wid) ?? [];
  fillPolygon(F, w, h, b.ll, 1, x0, y0);
  ringHoles.forEach((hole) => fillPolygon(F, w, h, hole, 0, x0, y0));
  let area = 0;
  for (let i = 0; i < n; i++) {
    area += F[i];
  }
  if (area < 12) {
    return null;
  }
  const labels: WorldLabel[] = [];
  const terraces: Point[] = [];

  // the footprint is pulled up by the height of the building: roof on top, walls between
  const roof = new Uint8Array(n);
  const sweep = new Uint8Array(n);
  const wall = new Uint8Array(n);
  const z = new Int16Array(n).fill(-1); // height of a wall pixel above the ground
  const wallPixels: number[] = [];
  for (let x = 0; x < w; x++) {
    let nextF = Infinity;
    let nextEdge = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      const i = y * w + x;
      if (F[i]) {
        nextF = y;
        if (y + 1 >= h || !F[i + w]) {
          nextEdge = y;
        }
      }
      if (nextF - y <= hpx) {
        sweep[i] = 1;
        if (y + hpx < h && F[i + hpx * w]) {
          roof[i] = 1;
        } else {
          wall[i] = 1;
          z[i] = nextEdge - y < hpx ? nextEdge - y : hpx >> 1;
        }
      }
    }
  }
  for (let i = 0; i < n; i++) {
    if (wall[i]) {
      wallPixels.push(i);
    }
  }
  const out = new Uint8ClampedArray(n * 4);

  // ---- coordinate along the wall (so that windows and shop fronts follow slanted walls)
  const U = new Float64Array(n);
  const OBL = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    U[i] = (i % w) + x0;
  }
  let ucum = 1000;
  for (const ring of [b.ll, ...ringHoles]) {
    for (let k = 0; k + 1 < ring.length; k++) {
      const [xa, ya] = ring[k];
      const [xb, yb] = ring[k + 1];
      const L = Math.hypot(xb - xa, yb - ya);
      if (L < 1.5) {
        continue;
      }
      const nx = -(yb - ya) / L;
      const ny = (xb - xa) / L;
      const mx = Math.trunc((xa + xb) / 2 + nx * 2.5 - x0);
      const my = Math.trunc((ya + yb) / 2 + ny * 2.5 - y0);
      const inside = my >= 0 && my < h && mx >= 0 && mx < w && F[my * w + mx] === 1;
      const south = inside ? -ny : ny; // south part of the outward normal
      if (south > 0.12 && Math.abs(xb - xa) >= 1.5) {
        const from = Math.max(0, Math.floor(Math.min(xa, xb)) - x0);
        const to = Math.min(w - 1, Math.ceil(Math.max(xa, xb)) - x0);
        for (let x = from; x <= to; x++) {
          const X = x + x0;
          const ySegment = ya + ((X - xa) / (xb - xa)) * (yb - ya);
          for (let y = 0; y < h; y++) {
            const i = y * w + x;
            if (wall[i] && Math.abs(y + y0 + z[i] - ySegment) <= 2.5) {
              U[i] = ucum + (Math.abs(X - Math.min(xa, xb)) * L) / Math.abs(xb - xa);
              OBL[i] = Math.abs(xb - xa) / L;
            }
          }
        }
      }
      ucum += L + 9;
    }
  }
  const Ui = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    Ui[i] = Math.round(U[i]);
  }

  // ---- walls
  const base: Rgb =
    NAMED_COLOURS[t['building:colour']] ??
    (t['building:material'] === 'brick' ? [196, 124, 96] : STONES[hash(b.wid % 100000, 7) % STONES.length]);
  const dark = base.map((v) => v * 0.76) as Rgb;
  const wc = new Float32Array(n * 3);
  const set = (i: number, c: Rgb | number[], factor = 1) => {
    wc[i * 3] = c[0] * factor;
    wc[i * 3 + 1] = c[1] * factor;
    wc[i * 3 + 2] = c[2] * factor;
  };
  const BLACK: Rgb = [0, 0, 0];
  const level = (zz: number) => (zz < GROUND_H ? -1 : Math.floor((zz - GROUND_H) / UP_H));
  const inLevel = (zz: number) => (zz < GROUND_H ? zz : (zz - GROUND_H) % UP_H);
  for (const i of wallPixels) {
    const zz = z[i];
    set(i, hash(Ui[i], zz, 3) % 29 === 0 ? dark : base, OBL[i] < 0.45 ? 0.9 : 1); // very slanted wall: in the shade
    if (zz === GROUND_H || (level(zz) >= 0 && inLevel(zz) === 0) || zz >= hpx - 2) {
      set(i, dark); // floor bands, shade under the roof
    }
  }
  const taken = new Uint8Array(n); // parts of the ground floor already used

  const wallAt = (xg: number): [number | null, number] => {
    const x = xg - x0;
    const us: number[] = [];
    const obliques: number[] = [];
    if (x >= 0 && x < w) {
      for (let y = 0; y < h; y++) {
        const i = y * w + x;
        if (wall[i] && z[i] >= 1 && z[i] <= 3) {
          us.push(Ui[i]);
          obliques.push(OBL[i]);
        }
      }
    }
    if (!us.length) {
      return [null, 0];
    }
    const median = (values: number[]) => {
      values.sort((p, q) => p - q);
      const mid = values.length >> 1;
      return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
    };
    return [Math.trunc(median(us)), median(obliques)];
  };

  const seen = new Set<string>();
  const shops = b.shops
    .filter((s) => {
      const key = JSON.stringify(s);
      return !seen.has(key) && !!seen.add(key);
    })
    .sort((p, q) => p.x - q.x || (p.family < q.family ? -1 : p.family > q.family ? 1 : 0) || (p.name < q.name ? -1 : p.name > q.name ? 1 : 0));
  const placed: number[] = [];
  for (const shop of shops) {
    const [su, ob] = wallAt(shop.x);
    if (su === null || ob < 0.45 || placed.some((p) => Math.abs(su - p) < 34)) {
      continue;
    }
    const inZone = (i: number) => Ui[i] >= su - 15 && Ui[i] <= su + 15;
    let room = 0;
    for (const i of wallPixels) {
      if (inZone(i) && z[i] === 2) {
        room++;
      }
    }
    if (room < 14 * ob) {
      continue;
    }
    placed.push(su);
    const [c1, c2, icon] = FAMILIES[shop.family];
    const warm = shop.family === 'resto' || shop.family === 'cafe';
    const empty = shop.family === 'vide';
    // where the name is shown: above the middle of the front, else above the awning, else on the front
    const spots = [0, 0, 0].map(() => ({ sum: 0, count: 0, top: Infinity }));
    for (const i of wallPixels) {
      if (!inZone(i)) {
        continue;
      }
      taken[i] = 1;
      const u = Ui[i];
      const zz = z[i];
      const spot = Math.abs(u - su) <= 1 && zz >= 19 && zz <= 21 ? 0 : zz >= 14 ? 1 : 2;
      for (let k = spot; k < 3; k++) {
        spots[k].sum += i % w;
        spots[k].count++;
        spots[k].top = Math.min(spots[k].top, Math.floor(i / w));
      }
      if (zz <= 2) {
        set(i, dark, 0.8);
      }
      if (zz >= 3 && zz <= 13 && Math.abs(u - su) <= 13) {
        if (empty) {
          set(i, (u + zz) % 5 === 0 ? [120, 112, 104] : [96, 92, 88]);
        } else if (mod(u - zz, 9) === 0) {
          set(i, warm ? [255, 240, 180] : [128, 144, 168]);
        } else {
          set(i, warm ? [248, 216, 120] : [56, 64, 80]);
        }
        if (zz === 3 || zz === 13 || u === su - 13 || u === su + 13 || u === su + 4) {
          set(i, BLACK);
        }
      }
      if (u >= su + 6 && u <= su + 11 && zz >= 1 && zz <= 12) {
        set(i, [88, 100, 124]); // glass door
      }
      if (zz === 6 && u === su + 7) {
        set(i, [248, 200, 72]);
      }
      if (icon.length && ob >= 0.6) {
        const letter = icon[10 - zz]?.[u - (su - 10)];
        if (letter && letter !== '.') {
          set(i, P[letter]);
        }
      }
      if (c1 && c2 && zz >= 14 && zz <= 18) {
        set(i, zz === 18 || zz === 14 ? BLACK : Math.floor((u - su + 64) / 4) % 2 === 0 ? c1 : c2);
      }
    }
    if (shop.name && !empty) {
      // the name is not drawn: the scene writes it in plain letters when the player comes near
      const spot = spots.find((s) => s.count);
      if (spot) {
        labels.push({ name: shop.name, x: Math.trunc(spot.sum / spot.count) + x0, y: spot.top + y0 });
      }
    }
    if (shop.seating) {
      terraces.push([shop.x - 6, shop.ys + 30]);
    }
  }

  // doors: the real entrances when the map gives them, else one door in the middle of the longest front
  let doors = b.doors.map(wallAt);
  if (!doors.length && !placed.length && wallPixels.length) {
    const columns = new Uint8Array(w + 1);
    for (const i of wallPixels) {
      if (z[i] === 1 && OBL[i] >= 0.6) {
        columns[i % w] = 1;
      }
    }
    let best = [0, 0];
    let run = 0;
    let start = 0;
    for (let x = 0; x <= w; x++) {
      if (columns[x]) {
        run++;
      } else {
        if (run > best[0]) {
          best = [run, start];
        }
        run = 0;
        start = x + 1;
      }
    }
    if (best[0] >= 16) {
      doors = [wallAt(x0 + best[1] + (best[0] >> 1))];
    }
  }
  for (const [du, ob] of doors.slice(0, 3)) {
    if (du === null || ob < 0.45) {
      continue;
    }
    const inDoor = (i: number) => Ui[i] >= du - 6 && Ui[i] <= du + 5;
    if (wallPixels.some((i) => inDoor(i) && taken[i])) {
      continue;
    }
    for (const i of wallPixels) {
      const u = Ui[i];
      const zz = z[i];
      if (u >= du - 8 && u <= du + 7) {
        taken[i] = 1;
      }
      if (!inDoor(i)) {
        continue;
      }
      if (zz <= 17) {
        set(i, BLACK);
      }
      if (zz <= 16 && u >= du - 5 && u <= du + 4) {
        set(i, u === du - 1 || u === du ? [104, 68, 60] : [148, 99, 82]);
      }
      if (zz >= 3 && zz <= 14 && (u === du - 4 || u === du + 3)) {
        set(i, [196, 147, 106]);
      }
      if (zz === 8 && u === du + 1) {
        set(i, [248, 200, 72]);
      }
    }
  }

  // windows (not on very slanted walls: they would be a blur)
  const sill = base.map((v) => Math.min(255, v * 1.08));
  for (const i of wallPixels) {
    if (OBL[i] < 0.45) {
      continue;
    }
    const u = Ui[i];
    const zz = z[i];
    if (worship) {
      const wx = mod(u, 22);
      if (wx >= 8 && wx <= 13 && zz >= 8 && zz <= hpx - 8) {
        if (wx === 8 || wx === 13 || zz === 8 || zz === hpx - 8) {
          set(i, BLACK);
        } else if (mod(u * 3 + zz, 11) === 0) {
          set(i, [200, 80, 96]);
        } else {
          set(i, mod(u + zz * 3, 7) === 0 ? [248, 200, 72] : [48, 120, 168]);
        }
      }
      continue;
    }
    const wx = mod(u, WINDOW_SPACING);
    const upper = level(zz) >= 0;
    if (!upper && taken[i]) {
      continue;
    }
    const row = upper ? inLevel(zz) : zz; // height inside the floor
    const [from, to] = upper ? [2, 8] : [5, 15];
    if (row === from - 1 && wx >= 2 && wx <= 11) {
      set(i, sill);
    }
    if (wx >= 3 && wx <= 10 && row >= from && row <= to && (!upper || zz < hpx - 2)) {
      if (row === from || row === to || wx === 3 || wx === 10 || wx === 6 || wx === 7) {
        set(i, BLACK);
      } else {
        set(i, mod(u + zz, 6) === 0 ? [128, 144, 168] : [56, 64, 80]);
      }
    }
  }
  for (const i of wallPixels) {
    out[i * 4] = Math.trunc(Math.min(255, Math.max(0, wc[i * 3])));
    out[i * 4 + 1] = Math.trunc(Math.min(255, Math.max(0, wc[i * 3 + 1])));
    out[i * 4 + 2] = Math.trunc(Math.min(255, Math.max(0, wc[i * 3 + 2])));
    out[i * 4 + 3] = 255;
  }

  // ---- roof
  const flat = t['roof:shape'] === 'flat' || (t['roof:levels'] === '0' && t['roof:shape'] == null);
  const fallback = flat ? 'gravel' : nearBlockBorder(b) ? 'slate' : block.defaultRoof;
  const rc: Rgb = NAMED_COLOURS[t['roof:colour']] ?? ROOF_COLOURS[t['roof:material']] ?? ROOF_COLOURS[fallback];
  const dist = distanceToOutside(roof, w, h, true);
  const smooth = flat ? dist : blur(dist, w, h, 1.2);
  const roofEdge = (i: number, x: number, y: number) =>
    x === 0 || y === 0 || x === w - 1 || y === h - 1 || !roof[i - 1] || !roof[i + 1] || !roof[i - w] || !roof[i + w];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!roof[i]) {
        continue;
      }
      const X = x + x0;
      const Y = y + y0;
      const d = dist[i];
      let c: number[];
      if (roofEdge(i, x, y)) {
        c = BLACK;
      } else if (flat) {
        c = rc.map((v) => v * (d < 4 ? 1.12 : d < 5 ? 0.7 : hash(X, Y, 5) % 9 === 0 ? 0.9 : 1));
      } else {
        const gx = x === 0 ? smooth[i + 1] - smooth[i] : x === w - 1 ? smooth[i] - smooth[i - 1] : (smooth[i + 1] - smooth[i - 1]) / 2;
        const gy = y === 0 ? smooth[i + w] - smooth[i] : y === h - 1 ? smooth[i] - smooth[i - w] : (smooth[i + w] - smooth[i - w]) / 2;
        const norm = Math.max(Math.hypot(gx, gy), 1e-6);
        if (norm < 0.42 && d > 3 && worship) {
          c = [248, 200, 72];
        } else if (d >= 2 && d < 3) {
          c = rc.map((v) => v * 1.25 + 8);
        } else if (norm < 0.42 && d > 3) {
          c = rc.map((v) => v * 1.42 + 10); // ridge
        } else {
          const light = Math.round((0.93 + (0.25 * gx) / norm - (0.09 * gy) / norm) / 0.09) * 0.09;
          const tiles = Y % 4 === 3 || ((X + (Y >> 2) * 3) % 7 === 0 && Y % 4 !== 0);
          c = rc.map((v) => v * light * (tiles ? 0.9 : 1));
        }
      }
      out[i * 4] = Math.trunc(Math.min(255, Math.max(0, c[0])));
      out[i * 4 + 1] = Math.trunc(Math.min(255, Math.max(0, c[1])));
      out[i * 4 + 2] = Math.trunc(Math.min(255, Math.max(0, c[2])));
      out[i * 4 + 3] = 255;
    }
  }
  if (!flat) {
    // chimneys, on a grid of world pixels
    const chimney = loadSprites()['CHIMNEY'];
    for (let gy = Math.ceil((y0 + 8) / 20) * 20; gy < y0 + h - 8; gy += 20) {
      for (let gx = Math.ceil((x0 + 8) / 20) * 20; gx < x0 + w - 8; gx += 20) {
        const hh = hash(gx, gy, 9);
        const px = gx - x0 + (hh % 9);
        const py = gy - y0 + ((hh >> 4) % 9);
        if (hh % 11 === 0 && py + 6 < h && px + 7 < w && dist[(py + 2) * w + px + 3] > 7) {
          for (let k = 0; k < chimney.width * chimney.height; k++) {
            if (chimney.pixels[k * 4 + 3]) {
              const i = (py + Math.floor(k / chimney.width)) * w + px + (k % chimney.width);
              out.set(chimney.pixels.subarray(k * 4, k * 4 + 4), i * 4);
            }
          }
        }
      }
    }
  }
  const core = erode(sweep, w, h);
  for (let i = 0; i < n; i++) {
    if (sweep[i] && !core[i]) {
      out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 0;
      out[i * 4 + 3] = 255;
    }
  }
  return { x0, y0, width: w, height: h, pixels: out, labels, terraces };
}

// ---------------------------------------------------------------------------------------------
// 3. drawing a tile
// ---------------------------------------------------------------------------------------------
export function renderTile(block: PreparedBlock, tileX: number, tileY: number): RenderedTile {
  const SPR = loadSprites();
  const W = WINDOW;
  const H = WINDOW;
  const N = W * H;
  /** world pixel of the top left corner of the window (the tile and its margin) */
  const OX = tileX * TILE - MARGIN;
  const OY = tileY * TILE - MARGIN;
  const CW = W / T;
  const CH = H / T;
  const { holes } = block;
  const touches = (box: [number, number, number, number], reach: number) =>
    box[2] + reach >= OX && box[0] - reach < OX + W && box[3] + reach >= OY && box[1] - reach < OY + H;
  const ways = block.ways.filter((way) => touches(way.box, 80));
  const points = block.points.filter(({ p }) => p[0] >= OX - 64 && p[0] < OX + W + 64 && p[1] >= OY - 64 && p[1] < OY + H + 64);

  // ---- drawing tools on the window (the shapes are given in world pixels)
  const scratch = new Uint8Array(N);
  /** every pixel of a polygon (holes removed) */
  const eachPolygonPixel = (ll: Point[], wid: number, visit: (i: number) => void) => {
    const box = boxOf(ll);
    const x0 = Math.max(0, Math.floor(box[0] - OX) - 1);
    const y0 = Math.max(0, Math.floor(box[1] - OY) - 1);
    const x1 = Math.min(W - 1, Math.ceil(box[2] - OX) + 1);
    const y1 = Math.min(H - 1, Math.ceil(box[3] - OY) + 1);
    if (x1 < x0 || y1 < y0) {
      return;
    }
    fillPolygon(scratch, W, H, ll, 1, OX, OY);
    for (const hole of holes.get(wid) ?? []) {
      fillPolygon(scratch, W, H, hole, 0, OX, OY);
    }
    for (let y = y0; y <= y1; y++) {
      for (let i = y * W + x0; i <= y * W + x1; i++) {
        if (scratch[i]) {
          scratch[i] = 0;
          visit(i);
        }
      }
    }
  };
  const eachLinePixel = (ll: Point[], width: number, visit: (i: number) => void) => strokeLine(W, H, ll, width, visit, OX, OY);

  const ground = new Uint8ClampedArray(N * 4);
  const paint = (i: number, r: number, g: number, b: number) => {
    ground[i * 4] = r;
    ground[i * 4 + 1] = g;
    ground[i * 4 + 2] = b;
  };

  // ---------------------------------------------------------------- kind of ground, pixel by pixel
  /** number of the building under each pixel (0 = none) */
  const bid = new Uint16Array(N);
  for (const b of block.buildings) {
    if (touches(b.box, 2)) {
      fillPolygon(bid, W, H, b.ll, b.order + 1, OX, OY);
      for (const hole of holes.get(b.wid) ?? []) {
        fillPolygon(bid, W, H, hole, 0, OX, OY);
      }
    }
  }

  const G = new Uint8Array(N).fill(UNSET);
  const green = new Uint8Array(N);
  const GREEN_LANDUSE = ['grass', 'flowerbed', 'village_green', 'orchard', 'vineyard', 'forest', 'cemetery'];
  for (const { t, ll, wid } of ways) {
    if (
      isClosed(ll) &&
      (['park', 'garden'].includes(t['leisure']) || GREEN_LANDUSE.includes(t['landuse']) || ['wood', 'scrub', 'grassland'].includes(t['natural']))
    ) {
      eachPolygonPixel(ll, wid, (i) => (green[i] = 1));
    }
  }
  for (const { t, ll, wid } of ways) {
    const hw = t['highway'];
    if (isUnder(t) || !isClosed(ll)) {
      continue;
    }
    if (
      (hw in WALK && (t['area'] === 'yes' || hw === 'pedestrian')) ||
      t['railway'] === 'platform' || hw === 'platform' || t['public_transport'] === 'platform'
    ) {
      const kind = SURFACES[t['surface']] ?? SLAB;
      eachPolygonPixel(ll, wid, (i) => (G[i] = kind));
    } else if (t['amenity'] === 'parking') {
      const kind = SURFACES[t['surface']] ?? ASPHALT;
      eachPolygonPixel(ll, wid, (i) => (G[i] = kind));
    }
  }
  for (let i = 0; i < N; i++) {
    if (green[i]) {
      G[i] = LAWN;
    }
  }
  for (const { t, ll } of ways) {
    const hw = t['highway'];
    if (hw in WALK && !isUnder(t) && !(isClosed(ll) && t['area'] === 'yes')) {
      const kind = SURFACES[t['surface']] ?? (hw === 'pedestrian' ? SLAB : -1);
      eachLinePixel(ll, Math.trunc(WALK[hw] * PPM), (i) => {
        if (kind >= 0) {
          G[i] = kind;
        } else if (green[i]) {
          G[i] = SAND; // garden path without a given surface
        }
      });
    }
  }
  const roads = new Uint8Array(N);
  for (const { t, ll } of ways) {
    const hw = t['highway'];
    if (hw in CARS && !isUnder(t)) {
      const width = /^\d+$/.test((t['width'] ?? '').replace('.', '')) ? Number(t['width']) : CARS[hw];
      const kind = SURFACES[t['surface']] ?? ASPHALT;
      eachLinePixel(ll, Math.trunc(width * PPM), (i) => {
        G[i] = kind;
        roads[i] = 1;
      });
    }
  }
  const water = new Uint8Array(N);
  for (const { t, ll, wid } of ways) {
    if (
      isClosed(ll) && !isUnder(t) &&
      (t['natural'] === 'water' || t['waterway'] === 'riverbank' || ['basin', 'reservoir'].includes(t['landuse']))
    ) {
      eachPolygonPixel(ll, wid, (i) => (water[i] = 1));
    }
  }
  const coast = ways.filter(({ t }) => t['natural'] === 'coastline').map(({ ll }) => ll);
  if (coast.length) {
    // sea: OpenStreetMap draws the coast with the land on the left and the water on the right
    const line = new Uint8Array(N);
    coast.forEach((ll) => eachLinePixel(ll, 3, (i) => (line[i] = 1)));
    const notLine = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      notLine[i] = line[i] ? 0 : 1;
    }
    const zones = label(notLine, W, H);
    const votes = new Float64Array(zones.sizes.length);
    for (const ll of coast) {
      for (let k = 0; k + 1 < ll.length; k++) {
        const xa = ll[k][0] - OX;
        const ya = ll[k][1] - OY;
        const xb = ll[k + 1][0] - OX;
        const yb = ll[k + 1][1] - OY;
        const d = Math.hypot(xb - xa, yb - ya);
        if (d < 4) {
          continue;
        }
        const nx = -(yb - ya) / d;
        const ny = (xb - xa) / d;
        for (const side of [1, -1]) {
          const px = Math.trunc((xa + xb) / 2 + side * nx * 6);
          const py = Math.trunc((ya + yb) / 2 + side * ny * 6);
          if (px >= 0 && px < W && py >= 0 && py < H && zones.labels[py * W + px]) {
            votes[zones.labels[py * W + px]] += side * d;
          }
        }
      }
    }
    const sea = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      sea[i] = zones.labels[i] > 0 && votes[zones.labels[i]] > 0 ? 1 : 0;
    }
    const shore = dilate(sea, W, H, 3);
    for (let i = 0; i < N; i++) {
      if (sea[i] || (line[i] && shore[i])) {
        water[i] = 1;
      }
    }
  }
  for (let i = 0; i < N; i++) {
    if (water[i] && !bid[i]) {
      G[i] = WATER;
    }
  }
  for (const { t, ll } of ways) {
    // bridges and footbridges: the player walks above the water
    const hw = t['highway'];
    if ((hw in CARS || hw in WALK) && t['bridge'] != null && t['bridge'] !== 'no' && !isUnder(t)) {
      const kind = SURFACES[t['surface']] ?? (hw in CARS ? ASPHALT : ['footway', 'path', 'steps'].includes(hw) ? WOOD : SLAB);
      eachLinePixel(ll, Math.trunc((CARS[hw] || WALK[hw]) * PPM), (i) => {
        if (water[i]) {
          G[i] = kind;
        }
      });
    }
  }
  {
    // default ground: pavement in town, grass far from everything
    const sw = W / 8;
    const sh = H / 8;
    const empty = new Uint8Array(sw * sh);
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const i = y * 8 * W + x * 8;
        empty[y * sw + x] = G[i] === UNSET && !bid[i] ? 1 : 0;
      }
    }
    const far = distanceToOutside(empty, sw, sh, false);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (G[i] === UNSET) {
          G[i] = far[(y >> 3) * sw + (x >> 3)] * 8 > 30 * PPM ? GRASS : PAVE;
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const c = groundColour(G[i], x + OX, y + OY);
      ground[i * 4] = c >> 16;
      ground[i * 4 + 1] = (c >> 8) & 255;
      ground[i * 4 + 2] = c & 255;
      ground[i * 4 + 3] = 255;
    }
  }

  /** paints the border of a zone: the pixels of the zone closer than `depth` to its outside */
  const paintEdge = (inside: (i: number) => boolean, depth: number, colour: Rgb, skipBuildings = false) => {
    const mask = new Uint8Array(N);
    let any = false;
    for (let i = 0; i < N; i++) {
      if (inside(i)) {
        mask[i] = 1;
        any = true;
      }
    }
    if (!any) {
      return;
    }
    const core = erode(mask, W, H, depth, 1);
    for (let i = 0; i < N; i++) {
      if (mask[i] && !core[i] && !(skipBuildings && bid[i])) {
        paint(i, colour[0], colour[1], colour[2]);
      }
    }
  };
  const isRoad = (i: number) => roads[i] === 1 && G[i] === ASPHALT;
  paintEdge(isRoad, 3, [176, 176, 180]); // kerb
  paintEdge(isRoad, 1, [70, 72, 88]);
  paintEdge((i) => G[i] === LAWN, 1, [72, 108, 70]);
  paintEdge((i) => G[i] === WATER, 3, [200, 208, 208]);
  paintEdge((i) => G[i] === WATER, 1, [0, 40, 88]);
  const EDGES: [number, Rgb][] = [
    [SLAB, [128, 132, 156]], [SETT, [108, 104, 116]], [WOOD, [148, 99, 82]],
    [GRAVEL, [170, 162, 144]], [SAND, [188, 176, 148]], [DIRT, [148, 108, 80]],
  ];
  for (const [kind, colour] of EDGES) {
    paintEdge((i) => G[i] === kind, 1, colour, true);
  }

  // zebra crossings: white stripes across the road
  const roadWays = ways.filter(({ t }) => t['highway'] in CARS && !isUnder(t));
  for (const { t, p } of points) {
    if (t['highway'] !== 'crossing' || ['unmarked', 'no'].includes(t['crossing']) || t['crossing:markings'] === 'no') {
      continue;
    }
    const [px, py] = p;
    let best: [number, number, number] | null = null;
    for (const road of roadWays) {
      for (let k = 0; k + 1 < road.ll.length; k++) {
        const [xa, ya] = road.ll[k];
        const [xb, yb] = road.ll[k + 1];
        if (Math.min(xa, xb) - 2 <= px && px <= Math.max(xa, xb) + 2 && Math.min(ya, yb) - 2 <= py && py <= Math.max(ya, yb) + 2) {
          const d = Math.hypot(xb - xa, yb - ya);
          if (d > 1) {
            best = [(xb - xa) / d, (yb - ya) / d, CARS[road.t['highway']] * PPM];
          }
        }
      }
    }
    if (best) {
      const [tx, ty, width] = best;
      const nx = -ty;
      const ny = tx;
      const n = Math.floor(width / 8);
      for (let k = Math.floor(-n / 2) + 1; k < Math.floor(n / 2) + 1; k++) {
        const cx = px + nx * (k - 0.5) * 8;
        const cy = py + ny * (k - 0.5) * 8;
        const stripe: Point[] = [
          [cx - tx * 10 - nx * 2, cy - ty * 10 - ny * 2], [cx + tx * 10 - nx * 2, cy + ty * 10 - ny * 2],
          [cx + tx * 10 + nx * 2, cy + ty * 10 + ny * 2], [cx - tx * 10 + nx * 2, cy - ty * 10 + ny * 2],
        ];
        eachPolygonPixel(stripe, -1, (i) => isRoad(i) && paint(i, 232, 232, 224));
      }
    }
  }

  // tram rails
  const tram = ways.filter(({ t }) => t['railway'] === 'tram' && !isUnder(t)).map(({ ll }) => ll);
  if (tram.length) {
    const bed = new Uint8Array(N);
    const gap = new Uint8Array(N);
    tram.forEach((ll) => {
      eachLinePixel(ll, 15, (i) => (bed[i] = 1));
      eachLinePixel(ll, 11, (i) => (gap[i] = 1));
    });
    const rail = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      rail[i] = bed[i] && !gap[i] ? 1 : 0;
    }
    const nearRail = dilate(rail, W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const wet = G[i] === WATER;
        const sum = x + OX + y + OY;
        if (bed[i] && gap[i] && sum % 6 === 0 && !wet) {
          paint(i, 140, 140, 152);
        }
        if (rail[i] && !wet) {
          paint(i, 72, 76, 96);
        }
        if (nearRail[i] && gap[i] && sum % 2 === 0) {
          paint(i, 212, 214, 224);
        }
      }
    }
  }

  // walls, fences, hedges, left open at their gates and where a path goes through
  const gap = new Uint8Array(N);
  for (const [gx, gy, radius] of block.openings) {
    const cx = gx - OX;
    const cy = gy - OY;
    for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(H - 1, Math.ceil(cy + radius)); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(W - 1, Math.ceil(cx + radius)); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= radius * radius) {
          gap[y * W + x] = 1;
        }
      }
    }
  }
  const solidPixels = new Uint8Array(N);
  for (const { t, ll } of ways) {
    const barrier = t['barrier'];
    if (!BARRIERS.includes(barrier)) {
      continue;
    }
    const eachBarrierPixel = (width: number, visit: (i: number) => void) => eachLinePixel(ll, width, (i) => !gap[i] && visit(i));
    const outline = (width: number) =>
      eachBarrierPixel(width, (i) => {
        paint(i, 0, 0, 0);
        solidPixels[i] = 1;
      });
    if (['wall', 'retaining_wall', 'city_wall'].includes(barrier)) {
      outline(7);
      eachBarrierPixel(5, (i) => {
        const dark = ((i % W) + OX + (Math.floor(i / W) + OY) * 3) % 9 === 0;
        paint(i, dark ? 140 : 176, dark ? 136 : 172, dark ? 136 : 168);
      });
    } else if (barrier === 'fence') {
      outline(4);
      eachBarrierPixel(2, (i) => paint(i, 196, 147, 106));
    } else if (barrier === 'hedge') {
      outline(14);
      eachBarrierPixel(12, (i) => {
        const x = (i % W) + OX;
        const y = Math.floor(i / W) + OY;
        if (hash(x, y, 32) % 7 === 0) {
          paint(i, 32, 76, 64);
        } else if (hash(x, y, 31) % 5 === 0) {
          paint(i, 84, 148, 100);
        } else {
          paint(i, 52, 108, 80);
        }
      });
    }
  }

  // ---------------------------------------------------------------- buildings, from north to south
  const BL = new Uint8ClampedArray(N * 4);
  const labels: WorldLabel[] = [];
  const terraces: Point[] = [];
  for (const b of block.paintOrder) {
    if (!touches([b.box[0], b.box[1] - MAX_RISE, b.box[2], b.box[3]], 4)) {
      continue;
    }
    const picture = painted(b, block);
    if (!picture) {
      continue;
    }
    labels.push(...picture.labels);
    terraces.push(...picture.terraces);
    const fromX = Math.max(0, OX - picture.x0);
    const toX = Math.min(picture.width, OX + W - picture.x0);
    for (let y = Math.max(0, OY - picture.y0); y < Math.min(picture.height, OY + H - picture.y0); y++) {
      for (let x = fromX; x < toX; x++) {
        const k = (y * picture.width + x) * 4;
        if (picture.pixels[k + 3]) {
          const j = ((y + picture.y0 - OY) * W + x + picture.x0 - OX) * 4;
          BL[j] = picture.pixels[k];
          BL[j + 1] = picture.pixels[k + 1];
          BL[j + 2] = picture.pixels[k + 2];
          BL[j + 3] = 255;
        }
      }
    }
  }

  // ---------------------------------------------------------------- furniture (only what the map reports)
  const top = new Uint8ClampedArray(N * 4);
  const occupied = new Uint8Array(CW * CH);
  const solid = new Uint8Array(CW * CH);
  /** draws rows [rowFrom, rowTo[ of a sprite, its top left corner at (x, y) of the window */
  const put = (layer: Uint8ClampedArray, sprite: Sprite, x: number, y: number, rowFrom = 0, rowTo = sprite.height) => {
    for (let sy = rowFrom; sy < rowTo; sy++) {
      const py = y + sy;
      if (py < 0 || py >= H) {
        continue;
      }
      for (let sx = 0; sx < sprite.width; sx++) {
        const px = x + sx;
        const k = (sy * sprite.width + sx) * 4;
        const alpha = sprite.pixels[k + 3] / 255;
        if (px < 0 || px >= W || !alpha) {
          continue;
        }
        const j = (py * W + px) * 4;
        for (let c = 0; c < 3; c++) {
          layer[j + c] = Math.trunc(sprite.pixels[k + c] * alpha + layer[j + c] * (1 - alpha));
        }
        layer[j + 3] = Math.max(layer[j + 3], sprite.pixels[k + 3]);
      }
    }
  };
  /** places an object, foot centred on a world position; `split` = rows of its top drawn above the player */
  const place = (sprite: Sprite, worldPx: number, worldPy: number, block_ = false, split = 0, needFree = true): boolean => {
    const x = Math.round(worldPx) - OX;
    const y = Math.round(worldPy) - OY;
    if (x < 0 || x >= W || y < 0 || y >= H) {
      return false;
    }
    const cell = Math.floor(y / T) * CW + Math.floor(x / T);
    const i = y * W + x;
    if (bid[i] || BL[i * 4 + 3] || G[i] === WATER || (needFree && occupied[cell])) {
      return false;
    }
    occupied[cell] = 1;
    const left = x - (sprite.width >> 1);
    const topY = y - sprite.height + 2;
    put(top, sprite, left, topY, 0, split);
    put(ground, sprite, left, topY, split);
    if (block_) {
      solid[cell] = 1;
    }
    return true;
  };

  const FURNITURE_WAYS = ['bench', 'fountain', 'bicycle_parking', 'recycling'];
  const items = [
    ...points,
    ...ways
      .filter(({ t }) => FURNITURE_WAYS.includes(t['amenity']) || t['leisure'] === 'picnic_table')
      .map(({ t, ll }) => ({ t, p: centre(ll) })),
  ];
  const trees: { t: Tags; x: number; y: number }[] = [];
  for (const { t, p } of items) {
    const [x, y] = p;
    if (t['natural'] === 'tree') {
      trees.push({ t, x, y });
    } else if (t['amenity'] === 'fountain' || t['man_made'] === 'water_well') {
      if (place(SPR['FOUNTAIN'], x, y + 12, true)) {
        const cx = Math.floor((Math.trunc(x) - OX) / T);
        const cy = Math.floor((Math.trunc(y) - OY) / T);
        for (let yy = Math.max(cy - 1, 0); yy <= Math.min(cy, CH - 1); yy++) {
          for (let xx = Math.max(cx - 1, 0); xx <= Math.min(cx + 1, CW - 1); xx++) {
            solid[yy * CW + xx] = 1;
          }
        }
      }
    } else if (
      (t['tourism'] === 'artwork' && ['statue', 'sculpture', 'bust'].includes(t['artwork_type'])) ||
      ['statue', 'bust'].includes(t['memorial']) || t['historic'] === 'monument'
    ) {
      place(SPR['STATUE'], x, y, true);
    } else if (t['historic'] === 'memorial' && ['stele', 'stone', 'war_memorial', 'obelisk'].includes(t['memorial'])) {
      place(SPR['STELE'], x, y, true);
    } else {
      const match = FURNITURE.find(([key, value]) => t[key] === value);
      if (match) {
        place(SPR[match[2]], x, y, match[3], match[4]);
      }
    }
  }
  for (const [x, y] of terraces) {
    place(SPR['TERRACE'], x, y, true, 12); // terraces: only when the map says there are tables outside
  }
  trees.sort((p, q) => p.y - q.y || p.x - q.x);
  for (const { t, x, y } of trees) {
    // trees: trunk on the ground, foliage above the player
    const lx = Math.trunc(x) - OX;
    const ly = Math.trunc(y) - OY;
    if (lx < 0 || lx >= W || ly < 0 || ly >= H) {
      continue;
    }
    const genus = (t['genus'] || t['species'] || '').toLowerCase();
    const soil = G[ly * W + lx];
    let sprite = SPR['T_STREET'];
    if (t['leaf_type'] === 'needleleaved') {
      sprite = SPR['T_CONIFER'];
    } else if (genus.includes('platan')) {
      sprite = SPR['T_PLANE'];
    } else if (genus.includes('popul')) {
      sprite = SPR['T_POPLAR'];
    } else if (genus.includes('prunus') || genus.includes('magnol')) {
      sprite = SPR['T_BLOSSOM'];
    } else if (soil === LAWN && hash(Math.trunc(x), Math.trunc(y), 2) % 2 === 0) {
      sprite = SPR['T_OAK'];
    }
    if (![LAWN, GRASS, DIRT, SAND].includes(soil)) {
      put(ground, SPR['TREE_PIT'], lx - 6, ly - 4);
    }
    place(sprite, x, y, true, sprite.height - 9, false);
  }

  const setTop = (i: number, r: number, g: number, b: number, a: number) => {
    top[i * 4] = r;
    top[i * 4 + 1] = g;
    top[i * 4 + 2] = b;
    top[i * 4 + 3] = a;
  };
  for (const ll of block.shelters) {
    // shelters: glass roof above the player
    eachPolygonPixel(ll, -1, (i) => {
      const light = ((i % W) + OX + Math.floor(i / W) + OY) % 6 === 0;
      setTop(i, light ? 224 : 176, light ? 240 : 208, light ? 240 : 216, light ? 230 : 215);
    });
    eachLinePixel(ll, 1, (i) => setTop(i, 0, 0, 0, 255));
  }
  for (const { ll, wid, box } of block.lattices) {
    // iron lattice above the player, without collision
    if (!touches(box, 4)) {
      continue;
    }
    const shape = new Uint8Array(N);
    eachPolygonPixel(ll, wid, (i) => (shape[i] = 1));
    const core = erode(shape, W, H, 3, 1);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!shape[i]) {
          continue;
        }
        const a = (x + OX + y + OY) % 10;
        const d = mod(x + OX - y - OY, 10);
        if (!core[i]) {
          setTop(i, 84, 62, 52, 255);
        } else if (a === 1) {
          setTop(i, 156, 124, 96, 255);
        } else if (a === 0 || d === 0 || d === 1) {
          setTop(i, 120, 92, 72, 255);
        }
      }
    }
  }

  // ---------------------------------------------------------------- layers, collisions
  // passages under buildings (porches, arcades): the player walks there, the building is drawn above
  const passage = new Uint8Array(N);
  for (const { t, ll } of ways) {
    const hw = t['highway'];
    if ((hw in CARS || hw in WALK) && (t['tunnel'] === 'building_passage' || ['yes', 'arcade', 'colonnade'].includes(t['covered']))) {
      eachLinePixel(ll, Math.max(24, Math.trunc((CARS[hw] || WALK[hw]) * PPM)), (i) => (passage[i] = 1));
    }
  }
  // part of a building on its own footprint: under the player; part that rises behind it: in front
  const FW = W / CT;
  const FH = H / CT;
  const counts = { foot: new Uint8Array(FW * FH), water: new Uint8Array(FW * FH), solid: new Uint8Array(FW * FH), passage: new Uint8Array(FW * FH) };
  const over = scratch; // 1 = building pixel of the tile drawn in front of the player
  for (let y = 0; y < H; y++) {
    const inTileRow = y >= MARGIN && y < MARGIN + TILE;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const f = (y >> 3) * FW + (x >> 3);
      const foot = bid[i] && !passage[i];
      counts.foot[f] += foot ? 1 : 0;
      counts.water[f] += G[i] === WATER ? 1 : 0;
      counts.solid[f] += solidPixels[i];
      counts.passage[f] += passage[i];
      if (BL[i * 4 + 3]) {
        if (foot) {
          ground.set(BL.subarray(i * 4, i * 4 + 4), i * 4);
        } else if (inTileRow && x >= MARGIN && x < MARGIN + TILE) {
          over[i] = 1;
        }
      }
    }
  }

  interface Piece {
    x: number;
    y: number;
    width: number;
    height: number;
    pixels: Uint8ClampedArray;
  }
  const pieces: Piece[] = [];
  {
    const stack = new Int32Array(TILE * TILE);
    for (let sy = MARGIN; sy < MARGIN + TILE; sy++) {
      for (let sx = MARGIN; sx < MARGIN + TILE; sx++) {
        const start = sy * W + sx;
        if (over[start] !== 1) {
          continue;
        }
        let size = 0;
        let x0 = W, y0 = H, x1 = 0, y1 = 0;
        let topOfStack = 0;
        stack[topOfStack++] = start;
        over[start] = 2;
        while (topOfStack) {
          const i = stack[--topOfStack];
          size++;
          const x = i % W;
          const y = (i - x) / W;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const j = (y + dy) * W + x + dx;
              if (over[j] === 1) {
                over[j] = 2;
                stack[topOfStack++] = j;
              }
            }
          }
        }
        const width = x1 - x0 + 1;
        const height = y1 - y0 + 1;
        const pixels = size < 60 ? null : new Uint8ClampedArray(width * height * 4); // crumbs are left on the ground
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const i = y * W + x;
            if (over[i] === 2) {
              over[i] = 3;
              if (pixels) {
                pixels.set(BL.subarray(i * 4, i * 4 + 4), ((y - y0) * width + x - x0) * 4);
              } else {
                ground.set(BL.subarray(i * 4, i * 4 + 4), i * 4);
              }
            }
          }
        }
        if (pixels) {
          pieces.push({ x: x0 - MARGIN, y: y0 - MARGIN, width, height, pixels });
        }
      }
    }
  }

  // collision grid twice finer than the 16 px cells: the alleys stay open
  const fineArea = CT * CT;
  const solidFine = new Uint8Array(FW * FH);
  for (let fy = 0; fy < FH; fy++) {
    for (let fx = 0; fx < FW; fx++) {
      const f = fy * FW + fx;
      const cell = (fy >> 1) * CW + (fx >> 1);
      solidFine[f] =
        (solid[cell] && !(counts.passage[f] / fineArea > 0.5)) ||
        counts.foot[f] / fineArea > 0.5 || counts.water[f] / fineArea > 0.5 || counts.solid[f] / fineArea > 0.2
          ? 1
          : 0;
    }
  }
  // small closed pockets (inner courtyards, enclosures) are made solid, so that nobody arrives or
  // gets locked in one. A zone that reaches the edge of the window may be bigger than it looks: it stays.
  const pockets = label(solidFine.map((v) => (v ? 0 : 1)), FW, FH);
  const open = new Uint8Array(pockets.sizes.length);
  for (let k = 0; k < FW; k++) {
    open[pockets.labels[k]] = open[pockets.labels[(FH - 1) * FW + k]] = 1;
    open[pockets.labels[k * FW]] = open[pockets.labels[k * FW + FW - 1]] = 1;
  }
  const cells = TILE / CT;
  const collision = new Uint8Array(cells * cells);
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const f = (y + MARGIN / CT) * FW + x + MARGIN / CT;
      const id = pockets.labels[f];
      collision[y * cells + x] = solidFine[f] || (!open[id] && pockets.sizes[id] < 600) ? 1 : 0;
    }
  }

  // ---------------------------------------------------------------- what the scene receives
  const cut = (layer: Uint8ClampedArray, keepEmpty: boolean): Uint8ClampedArray | null => {
    const pixels = new Uint8ClampedArray(TILE * TILE * 4);
    for (let row = 0; row < TILE; row++) {
      const from = ((row + MARGIN) * W + MARGIN) * 4;
      pixels.set(layer.subarray(from, from + TILE * 4), row * TILE * 4);
    }
    if (!keepEmpty) {
      let visible = false;
      for (let k = 3; k < pixels.length && !visible; k += 4) {
        visible = pixels[k] > 0;
      }
      if (!visible) {
        return null;
      }
    }
    return pixels;
  };

  // atlas of the building pieces (packed on shelves)
  const overlays: TileOverlay[] = [];
  let ax = 0, ay = 0, rowHeight = 0;
  pieces.sort((p, q) => q.height - p.height || p.y - q.y || p.x - q.x);
  for (const piece of pieces) {
    if (ax + piece.width > ATLAS_WIDTH) {
      ax = 0;
      ay += rowHeight + 1;
      rowHeight = 0;
    }
    overlays.push({ x: piece.x, y: piece.y, w: piece.width, h: piece.height, atlasX: ax, atlasY: ay });
    ax += piece.width + 1;
    rowHeight = Math.max(rowHeight, piece.height);
  }
  let atlas: RenderedTile['atlas'] = null;
  if (pieces.length) {
    const height = ay + rowHeight;
    const pixels = new Uint8ClampedArray(ATLAS_WIDTH * height * 4);
    pieces.forEach((piece, k) => {
      for (let row = 0; row < piece.height; row++) {
        pixels.set(
          piece.pixels.subarray(row * piece.width * 4, (row + 1) * piece.width * 4),
          ((overlays[k].atlasY + row) * ATLAS_WIDTH + overlays[k].atlasX) * 4
        );
      }
    });
    atlas = { width: ATLAS_WIDTH, height, pixels };
  }

  const inTile = ({ x, y }: WorldLabel) => x >= tileX * TILE && x < (tileX + 1) * TILE && y >= tileY * TILE && y < (tileY + 1) * TILE;
  return {
    tileX,
    tileY,
    ground: cut(ground, true) as Uint8ClampedArray,
    top: cut(top, false),
    atlas,
    overlays,
    collision,
    labels: labels.filter(inTile),
  };
}
