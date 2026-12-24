/**
 * Draws a district of the real world from raw OpenStreetMap data, in the browser.
 * Same drawing as tools/real-world/render.py (which made the first images of the site), ported to
 * plain arrays so that it runs in a Web Worker: 1 tile (16 px) = 2 m, nothing is placed that the
 * map does not describe.
 * Input: the JSON of the OpenStreetMap API or of Overpass ({ elements: [...] }).
 * Output: what the scene displays (ground, building pieces in front of the player, foliage on top,
 * collision grid, names of the shops).
 */
import { RealWorldLabel, RealWorldMap, RealWorldOverlay } from '../../../../models/real-world-map.model';
import { blur, dilate, distanceToOutside, erode, fillPolygon, hash, label, mod, Point, strokeLine } from './raster';
import { SPRITE_DATA } from './sprites.generated';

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

export interface RenderOptions {
  /** minlat, minlon, maxlat, maxlon */
  bbox: [number, number, number, number];
  name?: string;
  /** lat, lon of the arrival point (default: the centre) */
  spawn?: [number, number];
}

/** An image as raw pixels (RGBA), positioned in map pixels. */
export interface RenderedImage {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}

export interface RenderedAtlas {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  frames: Record<string, { x: number; y: number; w: number; h: number }>;
}

export interface RenderedDistrict {
  map: RealWorldMap;
  ground: RenderedImage[];
  top: RenderedImage[];
  atlases: RenderedAtlas[];
}

type Tags = Record<string, string>;
type Rgb = [number, number, number];
interface Way {
  t: Tags;
  ll: Point[];
  wid: number;
}
interface Shop {
  x: number;
  family: string;
  name: string;
  seating: boolean;
  ys: number;
}
interface Building extends Way {
  shops: Shop[];
  doors: number[];
}
interface Sprite {
  width: number;
  height: number;
  pixels: Uint8Array;
}

const T = 16;
const CELL_M = 2;
const PPM = T / CELL_M;
const GROUND_H = 20;
const UP_H = 10;
const WINDOW_SPACING = 14;
const CT = 8;
const CHUNK = 1024;
const ATLAS_WIDTH = 2048;
const ATLAS_HEIGHT = 4096;

const [GRASS, LAWN, PAVE, SAND, DIRT, GRAVEL, SLAB, SETT, ASPHALT, WOOD, WATER] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const UNSET = 255;
const SURFACES: Record<string, number> = {
  asphalt: ASPHALT, paving_stones: SLAB, concrete: SLAB, 'concrete:plates': SLAB, paved: SLAB, tiles: SLAB,
  sett: SETT, cobblestone: SETT, unhewn_cobblestone: SETT, fine_gravel: GRAVEL, gravel: GRAVEL, pebblestone: GRAVEL,
  compacted: SAND, sand: SAND, ground: DIRT, dirt: DIRT, earth: DIRT, unpaved: DIRT, wood: WOOD, grass: GRASS,
};
/** widths in metres */
const CARS: Record<string, number> = {
  primary: 9, secondary: 9, trunk: 9, tertiary: 8, residential: 6, unclassified: 6, primary_link: 6,
  secondary_link: 6, living_street: 5, road: 6, service: 4,
};
const WALK: Record<string, number> = { pedestrian: 6, footway: 2.5, path: 2, steps: 2.5, cycleway: 2.5, track: 3 };

const P: Record<string, Rgb> = {
  k: [0, 0, 0], w: [240, 240, 232], g: [160, 160, 176], G: [128, 132, 156], l: [196, 198, 212],
  b: [196, 147, 106], d: [148, 99, 82], B: [224, 184, 136], r: [152, 48, 72], R: [200, 80, 96],
  y: [248, 200, 72], e: [64, 124, 92], E: [40, 88, 72], f: [96, 160, 128], s: [64, 104, 144],
  S: [96, 152, 184], o: [196, 124, 96], n: [56, 64, 80], N: [128, 144, 168], c: [208, 200, 184],
  C: [160, 152, 136], t: [88, 140, 128], T: [56, 100, 96], u: [48, 120, 168], m: [104, 68, 60],
  v: [96, 104, 128], V: [72, 76, 96], h: [200, 208, 208],
};
const STONES: Rgb[] = [[208, 200, 184], [216, 206, 186], [198, 190, 174], [222, 214, 198]];
const ROOF_COLOURS: Record<string, Rgb> = {
  slate: [96, 104, 128], roof_tiles: [184, 112, 88], tile: [184, 112, 88], tiles: [184, 112, 88], metal: [150, 160, 170],
  zinc: [150, 160, 170], copper: [88, 140, 128], concrete: [170, 168, 164], gravel: [176, 170, 158], tar_paper: [110, 110, 118],
  glass: [176, 208, 216], grass: [112, 152, 92],
};
const NAMED_COLOURS: Record<string, Rgb> = {
  red: [152, 48, 72], brown: [148, 99, 82], grey: [128, 132, 140], gray: [128, 132, 140], black: [72, 76, 96],
  green: [88, 120, 88], blue: [48, 120, 168], white: [220, 220, 214], beige: [208, 200, 184], orange: [196, 124, 96],
};
const SHOP_FAMILY: Record<string, string> = {
  bakery: 'pain', pastry: 'pain', chocolate: 'pain', confectionery: 'pain', butcher: 'epicerie', cheese: 'epicerie',
  greengrocer: 'epicerie', deli: 'epicerie', seafood: 'epicerie', convenience: 'epicerie', supermarket: 'epicerie',
  wine: 'epicerie', alcohol: 'epicerie', tea: 'epicerie', coffee: 'epicerie', clothes: 'habits',
  fashion_accessories: 'habits', bag: 'habits', leather: 'habits', boutique: 'habits', shoes: 'chaussures',
  jewelry: 'bijoux', watches: 'bijoux', optician: 'lunettes', hearing_aids: 'lunettes', hairdresser: 'coiffeur',
  beauty: 'beaute', cosmetics: 'beaute', perfumery: 'beaute', massage: 'beaute', books: 'livres', newsagent: 'livres',
  stationery: 'livres', mobile_phone: 'tech', electronics: 'tech', computer: 'tech', interior_decoration: 'maison',
  household_linen: 'maison', furniture: 'maison', houseware: 'maison', gift: 'maison', antiques: 'maison', art: 'maison',
  florist: 'fleurs', chemist: 'pharmacie', toys: 'maison', vacant: 'vide',
};
/** family -> awning colour 1, awning colour 2, pictogram */
const FAMILIES: Record<string, [Rgb | null, Rgb | null, string[]]> = {
  pain: [[196, 124, 96], [240, 240, 232], ['..bbb..', '.bBBBb.', 'bBbBbBb', '.bbbbb.']],
  epicerie: [[64, 124, 92], [240, 240, 232], ['r.y.e.r', 'ryyeerr', 'bbbbbbb']],
  habits: [[48, 120, 168], [240, 240, 232], ['uu.w.uu', '.uuuuu.', '..uuu..', '..uuu..']],
  chaussures: [[148, 99, 82], [240, 240, 232], ['..dd...', '..ddd..', 'dddddd.', 'kkkkkkk']],
  bijoux: [[72, 76, 96], [248, 200, 72], ['..www..', '.wSSSw.', '..wSw..', '...w...']],
  lunettes: [[48, 120, 168], [200, 208, 208], ['kk...kk', 'kSkkkSk', 'kk...kk']],
  coiffeur: [[152, 48, 72], [48, 120, 168], ['rwu', 'wur', 'urw', 'rwu', 'wur']],
  beaute: [[176, 96, 128], [248, 204, 212], ['.rr....', '.RR..w.', '.RR.www', '.RR.www']],
  livres: [[88, 120, 88], [224, 184, 136], ['ruyeurd', 'ruyeurd', 'ruyeurd', 'kkkkkkk']],
  tech: [[72, 76, 96], [150, 160, 170], ['kkkkk..', 'kSSSk.k', 'kSSSk.k', 'kkkkk.k']],
  maison: [[184, 112, 88], [240, 240, 232], ['..yy...', '.yyyy..', '..dd...', '.dddd..']],
  fleurs: [[64, 124, 92], [248, 204, 212], ['R.y.R.w', 'e.e.e.e', 'eeeeeee', '.ooooo.']],
  pharmacie: [[64, 124, 92], [240, 240, 232], ['..fff..', 'fffffff', 'fffffff', '..fff..']],
  banque: [[96, 104, 128], [200, 208, 208], ['ggggggg', 'g.g.g.g', 'g.g.g.g', 'ggggggg']],
  cafe: [[64, 124, 92], [240, 240, 232], ['..h.h..', '.wwww.w', '.wwwwww', '..ww...']],
  resto: [[152, 48, 72], [240, 240, 232], ['y.....y', 'y.www.y', 'y.www.y', '.......']],
  hotel: [[72, 76, 96], [248, 200, 72], ['y..y', 'yyyy', 'y..y', 'y..y']],
  vide: [null, null, []],
  autre: [[128, 132, 156], [240, 240, 232], []],
};
const EATING: Record<string, string> = {
  cafe: 'cafe', bar: 'cafe', pub: 'cafe', ice_cream: 'cafe', restaurant: 'resto', fast_food: 'resto',
  bank: 'banque', pharmacy: 'pharmacie',
};
/** tag key, tag value, sprite, blocks the way, rows drawn above the player */
const FURNITURE: [string, string, string, boolean, number][] = [
  ['amenity', 'bench', 'BENCH', true, 0], ['amenity', 'waste_basket', 'BIN', false, 0],
  ['amenity', 'bicycle_parking', 'BIKE', false, 0], ['barrier', 'bollard', 'BOLLARD', false, 0],
  ['leisure', 'picnic_table', 'PICNIC', true, 0], ['amenity', 'post_box', 'POSTBOX', false, 0],
  ['amenity', 'clock', 'CLOCK', false, 8], ['tourism', 'information', 'INFO', false, 0],
  ['advertising', 'poster_box', 'ADS', true, 0], ['advertising', 'column', 'ADS', true, 0],
  ['emergency', 'fire_hydrant', 'HYDRANT', false, 0], ['man_made', 'street_cabinet', 'CABINET', true, 0],
  ['amenity', 'recycling', 'RECYCL', true, 0], ['highway', 'traffic_signals', 'LIGHTS', false, 10],
  ['highway', 'street_lamp', 'LAMP', false, 6], ['highway', 'bus_stop', 'SIGN_BUS', false, 8],
  ['railway', 'tram_stop', 'SIGN_TRAM', false, 8],
];

let sprites: Record<string, Sprite> | undefined;
function loadSprites(): Record<string, Sprite> {
  if (!sprites) {
    sprites = {};
    for (const [name, [width, height, base64]] of Object.entries(SPRITE_DATA)) {
      const binary = atob(base64);
      const pixels = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        pixels[i] = binary.charCodeAt(i);
      }
      sprites[name] = { width, height, pixels };
    }
  }
  return sprites;
}

/** Number written in a tag, NaN when it is not a plain number. */
function tagNumber(value: string | undefined): number {
  const text = (value ?? '').replace('m', '').trim();
  return text === '' ? NaN : Number(text);
}

function shopFamily(t: Tags): string | null {
  if (t['amenity'] in EATING) {
    return EATING[t['amenity']];
  }
  if (t['tourism'] === 'hotel') {
    return 'hotel';
  }
  if ('shop' in t) {
    return SHOP_FAMILY[t['shop']] ?? 'autre';
  }
  return null;
}

const samePoint = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const isClosed = (ll: Point[]) => ll.length > 3 && samePoint(ll[0], ll[ll.length - 1]);
const isUnder = (t: Tags) => t['tunnel'] === 'yes' || (t['layer'] ?? '0').startsWith('-') || t['location'] === 'underground';
const centre = (ll: Point[]): Point => [
  ll.reduce((sum, p) => sum + p[0], 0) / ll.length,
  ll.reduce((sum, p) => sum + p[1], 0) / ll.length,
];

/** Joins the pieces of a multipolygon outline into closed rings. */
function joinRings(pieces: Point[][]): Point[][] {
  const parts = pieces.filter((p) => p.length > 1).map((p) => p.slice());
  const out: Point[][] = [];
  while (parts.length) {
    let ring = parts.pop() as Point[];
    let grown = true;
    while (grown && !samePoint(ring[0], ring[ring.length - 1])) {
      grown = false;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const end = ring[ring.length - 1];
        if (samePoint(part[0], end)) {
          ring = ring.concat(part.slice(1));
        } else if (samePoint(part[part.length - 1], end)) {
          ring = ring.concat(part.slice(0, -1).reverse());
        } else {
          continue;
        }
        parts.splice(i, 1);
        grown = true;
        break;
      }
    }
    if (ring.length > 3) {
      out.push(ring);
    }
  }
  return out;
}

/** Colour of a ground pixel (0xRRGGBB) from its kind and its position. */
function groundColour(kind: number, x: number, y: number): number {
  const lx = x % 16;
  const ly = y % 16;
  switch (kind) {
    case GRASS: {
      const h = ((x >> 4) * 7 + (y >> 4) * 13) % 3;
      if (h === 2 && lx === 8 && ly === 8) {
        return 0xf0f0e8;
      }
      if (
        (h === 0 && ((lx === 4 && ly === 9) || (lx === 5 && ly === 10) || (lx === 6 && ly === 9))) ||
        (h === 1 && ((lx === 10 && ly === 4) || (lx === 11 && ly === 5) || (lx === 12 && ly === 4)))
      ) {
        return 0x587858;
      }
      return 0x909868;
    }
    case LAWN: {
      const f = hash(x >> 4, y >> 4, 11);
      if (f % 2 === 0) {
        const fx = ((f >> 3) % 12) + 2;
        const fy = ((f >> 8) % 12) + 2;
        if (lx === fx && ly === fy) {
          return 0xf8c848;
        }
        if (Math.abs(lx - fx) + Math.abs(ly - fy) === 1) {
          return 0xf0f0e8;
        }
      }
      const c = hash(x >> 2, y >> 2, 10);
      const by = (c >> 6) % 2;
      if (x % 4 === (c >> 3) % 3 && y % 4 >= by && y % 4 <= by + 1 && c % 3 < 2) {
        return c % 3 === 0 ? 0x94ba70 : 0x547c4e;
      }
      return hash(x >> 2, y >> 2, 9) % 3 === 0 ? 0x78a062 : 0x70985c;
    }
    case PAVE:
      if (hash(x, y, 21) % 41 === 0) {
        return 0xd0ccc4;
      }
      return y % 16 === 0 || (x + (y >> 4) * 8) % 16 === 0 ? 0xb6b2aa : 0xc6c2ba;
    case SAND: {
      const pebble = (px: number, py: number) => {
        const c = hash(px >> 3, py >> 3, 3);
        const ox = ((c >> 3) % 6) + 1;
        return c % 4 === 0 && px % 8 >= ox && px % 8 <= ox + 1 && py % 8 === ((c >> 7) % 6) + 1;
      };
      if (y > 0 && pebble(x, y - 1)) {
        return 0xaa9e84;
      }
      if (pebble(x, y)) {
        return 0xece6d4;
      }
      if (hash(x >> 1, y, 2) % 19 === 0 && x % 2 === 0) {
        return 0xcabea0;
      }
      const h = hash(x, y, 1);
      return h % 31 === 1 ? 0xe6dec6 : h % 23 === 0 ? 0xc4b89a : 0xd6ccb0;
    }
    case DIRT: {
      const c = hash(x >> 3, y >> 3, 6);
      const ox = ((c >> 3) % 5) + 1;
      const oy = ((c >> 7) % 5) + 1;
      if (c % 3 === 0 && x % 8 >= ox && x % 8 <= ox + 1 && y % 8 >= oy && y % 8 <= oy + 1) {
        return y % 8 === oy + 1 ? 0x80604c : 0xcebea4;
      }
      if (hash(Math.floor(x / 3), y, 5) % 17 === 0) {
        return 0xa67a58;
      }
      const h = hash(x, y, 4);
      return h % 29 === 1 ? 0xc69c76 : h % 13 === 0 ? 0xa07454 : 0xb28662;
    }
    case GRAVEL:
      if (x % 2 === 1 && y % 2 === 1 && hash(x >> 1, y >> 1, 8) % 3 === 0) {
        return 0x968e7e;
      }
      return [0xcec6b4, 0xbeb6a4, 0xdcd6c6, 0xb0a896, 0xcec6b4, 0xc6beac, 0xd6cebc, 0xbeb6a4, 0xe8e2d4][
        hash(x >> 1, y >> 1, 7) % 9
      ];
    case SLAB:
      return lx === 0 || ly === 0 ? 0x747892 : lx === 15 || ly === 15 ? 0x80849c : lx === 1 || ly === 1 ? 0xc4c6d4 : 0xa0a0b0;
    case SETT: {
      const row = (y >> 2) * 3;
      if (y % 4 === 0 && (x + row) % 6 === 1) {
        return 0xb8b4b8;
      }
      return y % 4 === 3 || (x + row) % 6 === 0 ? 0x6c6874 : 0x969296;
    }
    case ASPHALT:
      return (x * 3 + y * 5) % 29 === 0 ? 0x747888 : (x * 7 + y * 11) % 13 === 0 ? 0x4c5060 : 0x5c6070;
    case WOOD:
      if (y % 4 > 1 && (x + (y >> 2) * 5) % 16 === 0) {
        return 0x946352;
      }
      return y % 4 === 1 ? 0xe0b888 : y % 4 === 0 ? 0x946352 : 0xc4936a;
    default:
      if (ly === 12 && lx >= 10 && lx <= 12) {
        return 0xc8d0d0;
      }
      return (ly === 6 && lx >= 3 && lx <= 6) || (ly === 5 && (lx === 2 || lx === 7)) ? 0x6098b8 : 0x406890;
  }
}

export function renderDistrict(osm: OsmData, options: RenderOptions): RenderedDistrict {
  const SPR = loadSprites();
  const [MINLAT, MINLON, MAXLAT, MAXLON] = options.bbox;
  const LAT0 = (MINLAT + MAXLAT) / 2;
  const LON0 = (MINLON + MAXLON) / 2;
  const COS = Math.cos((LAT0 * Math.PI) / 180);
  const CW = Math.trunc(((MAXLON - MINLON) * COS * 111320) / CELL_M);
  const CH = Math.trunc(((MAXLAT - MINLAT) * 110540) / CELL_M);
  const W = CW * T;
  const H = CH * T;
  const N = W * H;
  const project = (lat: number, lon: number): Point => [
    (lon - LON0) * COS * 111320 * PPM + W / 2,
    -(lat - LAT0) * 110540 * PPM + H / 2,
  ];

  // ---------------------------------------------------------------- reading the data
  const nodes = new Map<number, Point>();
  const points: { t: Tags; p: Point }[] = [];
  const ways: Way[] = [];
  const rawWays = new Map<number, Point[]>();
  const holes = new Map<number, Point[][]>();
  for (const el of osm.elements) {
    if (el.type === 'node' && el.lat != null && el.lon != null) {
      const known = nodes.has(el.id);
      const p = nodes.get(el.id) ?? project(el.lat, el.lon);
      nodes.set(el.id, p);
      if (el.tags && Object.keys(el.tags).length && !(known && points.some((q) => q.p === p))) {
        points.push({ t: el.tags, p });
      }
    }
  }
  for (const el of osm.elements) {
    if (el.type === 'way' && el.nodes && !rawWays.has(el.id)) {
      const ll = el.nodes.filter((n) => nodes.has(n)).map((n) => nodes.get(n) as Point);
      rawWays.set(el.id, ll);
      if (el.tags && Object.keys(el.tags).length && ll.length >= 2) {
        ways.push({ t: el.tags, ll, wid: el.id });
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
      ways.push({ t: { ...el.tags, area: 'yes' }, ll: ring, wid });
      holes.set(wid, inner);
    });
  }

  // ---------------------------------------------------------------- drawing tools on the whole map
  const scratch = new Uint8Array(N);
  /** every pixel of a polygon (holes removed) */
  const eachPolygonPixel = (ll: Point[], wid: number, visit: (i: number) => void) => {
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const [x, y] of ll) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    x0 = Math.max(0, Math.floor(x0) - 1);
    y0 = Math.max(0, Math.floor(y0) - 1);
    x1 = Math.min(W - 1, Math.ceil(x1) + 1);
    y1 = Math.min(H - 1, Math.ceil(y1) + 1);
    fillPolygon(scratch, W, H, ll, 1);
    for (const hole of holes.get(wid) ?? []) {
      fillPolygon(scratch, W, H, hole, 0);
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
  const eachLinePixel = (ll: Point[], width: number, visit: (i: number) => void) => strokeLine(W, H, ll, width, visit);

  const ground = new Uint8ClampedArray(N * 4);
  const paint = (i: number, r: number, g: number, b: number) => {
    ground[i * 4] = r;
    ground[i * 4 + 1] = g;
    ground[i * 4 + 2] = b;
  };

  // ---------------------------------------------------------------- 1. kind of ground, pixel by pixel
  const buildings: Building[] = [];
  const shelters: Point[][] = [];
  const lattices: Way[] = [];
  /** number of the building under each pixel (0 = none) */
  const bid = new Uint16Array(N);
  for (const way of ways) {
    const { t, ll, wid } = way;
    if ('building' in t && isClosed(ll) && t['building'] !== 'no' && !isUnder(t)) {
      if (t['building'] === 'roof' || t['amenity'] === 'shelter') {
        shelters.push(ll);
      } else if (t['man_made'] === 'tower' && (tagNumber(t['height']) || 0) >= 100) {
        lattices.push(way); // big lattice tower (Eiffel tower): the player walks under it
      } else if (buildings.length < 65535) {
        buildings.push({ ...way, shops: [], doors: [] });
        fillPolygon(bid, W, H, ll, buildings.length);
        for (const hole of holes.get(wid) ?? []) {
          fillPolygon(bid, W, H, hole, 0);
        }
      }
    } else if (t['amenity'] === 'shelter' && isClosed(ll)) {
      shelters.push(ll);
    }
  }

  const G = new Uint8Array(N).fill(UNSET);
  let green: Uint8Array | null = new Uint8Array(N);
  const GREEN_LANDUSE = ['grass', 'flowerbed', 'village_green', 'orchard', 'vineyard', 'forest', 'cemetery'];
  for (const { t, ll, wid } of ways) {
    if (
      isClosed(ll) &&
      (['park', 'garden'].includes(t['leisure']) || GREEN_LANDUSE.includes(t['landuse']) || ['wood', 'scrub', 'grassland'].includes(t['natural']))
    ) {
      eachPolygonPixel(ll, wid, (i) => ((green as Uint8Array)[i] = 1));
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
      const lawn = green;
      eachLinePixel(ll, Math.trunc(WALK[hw] * PPM), (i) => {
        if (kind >= 0) {
          G[i] = kind;
        } else if (lawn[i]) {
          G[i] = SAND; // garden path without a given surface
        }
      });
    }
  }
  green = null;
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
        const [xa, ya] = ll[k];
        const [xb, yb] = ll[k + 1];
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
    const sw = Math.ceil(W / 8);
    const sh = Math.ceil(H / 8);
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
      const c = groundColour(G[i], x, y);
      ground[i * 4] = c >> 16;
      ground[i * 4 + 1] = (c >> 8) & 255;
      ground[i * 4 + 2] = c & 255;
      ground[i * 4 + 3] = 255;
    }
  }

  /** paints the border of a zone: the pixels of the zone closer than `depth` to its outside */
  const paintEdge = (inside: (i: number) => boolean, depth: number, colour: Rgb, skipBuildings = false) => {
    const mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      mask[i] = inside(i) ? 1 : 0;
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
        if (bed[i] && gap[i] && (x + y) % 6 === 0 && !wet) {
          paint(i, 140, 140, 152);
        }
        if (rail[i] && !wet) {
          paint(i, 72, 76, 96);
        }
        if (nearRail[i] && gap[i] && (x + y) % 2 === 0) {
          paint(i, 212, 214, 224);
        }
      }
    }
  }

  // walls, fences, hedges
  const solidPixels = new Uint8Array(N);
  for (const { t, ll } of ways) {
    const barrier = t['barrier'];
    const outline = (width: number) =>
      eachLinePixel(ll, width, (i) => {
        paint(i, 0, 0, 0);
        solidPixels[i] = 1;
      });
    if (['wall', 'retaining_wall', 'city_wall'].includes(barrier)) {
      outline(7);
      eachLinePixel(ll, 5, (i) => {
        const dark = ((i % W) + Math.floor(i / W) * 3) % 9 === 0;
        paint(i, dark ? 140 : 176, dark ? 136 : 172, dark ? 136 : 168);
      });
    } else if (barrier === 'fence') {
      outline(4);
      eachLinePixel(ll, 2, (i) => paint(i, 196, 147, 106));
    } else if (barrier === 'hedge') {
      outline(14);
      eachLinePixel(ll, 12, (i) => {
        const x = i % W;
        const y = (i - x) / W;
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

  // ---------------------------------------------------------------- 2. buildings
  const roofTags = buildings.map((b) => b.t['roof:material']).filter((m) => m in ROOF_COLOURS);
  let defaultRoof = 'slate'; // otherwise the most common material of the district
  roofTags.forEach((m) => {
    const count = (name: string) => roofTags.filter((other) => other === name).length;
    if (!roofTags.includes(defaultRoof) || count(m) > count(defaultRoof)) {
      defaultRoof = m;
    }
  });

  /** building under a point, and whether the point is nearer to its south wall than to its north wall */
  const southWall = (px: number, py: number) => {
    const x = Math.round(px);
    const y = Math.round(py);
    for (const [dx, dy] of [[0, 0], [0, 8], [0, -8], [8, 0], [-8, 0], [0, 16], [0, -16], [16, 0], [-16, 0]]) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx >= 0 && xx < W && yy >= 0 && yy < H && bid[yy * W + xx]) {
        const id = bid[yy * W + xx];
        let ys = yy;
        while (ys + 1 < H && bid[(ys + 1) * W + xx] === id) {
          ys++;
        }
        let yn = yy;
        while (yn > 0 && bid[(yn - 1) * W + xx] === id) {
          yn--;
        }
        return { building: buildings[id - 1], x: xx, south: ys - yy <= yy - yn + 16, ys };
      }
    }
    return null;
  };

  const terraces: Point[] = [];
  const shopItems = [
    ...points,
    ...ways.filter(({ t }) => !('building' in t)).map(({ t, ll }) => ({ t, p: centre(ll) })),
  ];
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
      const xs = b.ll.map((p) => p[0]);
      b.shops.push({ x: Math.trunc((Math.min(...xs) + Math.max(...xs)) / 2), family, name: b.t['name'] ?? '', seating: false, ys: 0 });
    }
  }

  /** every building, painted from north to south */
  const BL = new Uint8ClampedArray(N * 4);
  const labels: RealWorldLabel[] = [];

  const paintBuilding = (b: Building) => {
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
    const xs = b.ll.map((p) => p[0]);
    const ys = b.ll.map((p) => p[1]);
    const x0 = Math.trunc(Math.max(0, Math.min(...xs) - 2));
    const y0 = Math.trunc(Math.max(0, Math.min(...ys) - hpx - 3));
    const x1 = Math.trunc(Math.min(W, Math.max(...xs) + 3));
    const y1 = Math.trunc(Math.min(H, Math.max(...ys) + 3));
    const w = x1 - x0;
    const h = y1 - y0;
    if (w < 3 || h < 3) {
      return;
    }
    const n = w * h;
    const F = new Uint8Array(n);
    const ringHoles = holes.get(b.wid) ?? [];
    fillPolygon(F, w, h, b.ll, 1, x0, y0);
    ringHoles.forEach((hole) => fillPolygon(F, w, h, hole, 0, x0, y0));
    let area = 0;
    for (let i = 0; i < n; i++) {
      area += F[i];
    }
    if (area < 12) {
      return;
    }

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
    const rc: Rgb = NAMED_COLOURS[t['roof:colour']] ?? ROOF_COLOURS[t['roof:material']] ?? (flat ? ROOF_COLOURS['gravel'] : ROOF_COLOURS[defaultRoof]);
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
      // chimneys
      const chimney = SPR['CHIMNEY'];
      for (let cy = 8; cy < h - 8; cy += 20) {
        for (let cx = 8; cx < w - 8; cx += 20) {
          const hh = hash(cx + x0, cy + y0, 9);
          const px = cx + (hh % 9);
          const py = cy + ((hh >> 4) % 9);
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
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (sweep[i] && !core[i]) {
          out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 0;
          out[i * 4 + 3] = 255;
        }
        if (out[i * 4 + 3]) {
          const j = ((y + y0) * W + x + x0) * 4;
          BL[j] = out[i * 4];
          BL[j + 1] = out[i * 4 + 1];
          BL[j + 2] = out[i * 4 + 2];
          BL[j + 3] = 255;
        }
      }
    }
  };

  const south = (b: Building) => Math.max(...b.ll.map((p) => p[1]));
  buildings
    .map((b, order) => ({ b, order, south: south(b) }))
    .sort((p, q) => p.south - q.south || p.order - q.order)
    .forEach(({ b }) => paintBuilding(b));

  // ---------------------------------------------------------------- 3. furniture (only what the map reports)
  const top = new Uint8ClampedArray(N * 4);
  const occupied = new Uint8Array(CW * CH);
  const solid = new Uint8Array(CW * CH);
  /** draws rows [rowFrom, rowTo[ of a sprite, its top left corner at (x, y) */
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
  const groundAt = (x: number, y: number) =>
    Math.min(Math.max(Math.trunc(y), 0), H - 1) * W + Math.min(Math.max(Math.trunc(x), 0), W - 1);
  /** places an object, foot centred on (x, y); `split` = rows of its top drawn above the player */
  const place = (sprite: Sprite, px: number, py: number, block = false, split = 0, needFree = true): boolean => {
    const x = Math.round(px);
    const y = Math.round(py);
    const cx = Math.floor(x / T);
    const cy = Math.floor(y / T);
    if (cx < 0 || cx >= CW || cy < 0 || cy >= CH) {
      return false;
    }
    const i = groundAt(x, y);
    if (bid[i] || BL[i * 4 + 3] || G[i] === WATER || (needFree && occupied[cy * CW + cx])) {
      return false;
    }
    occupied[cy * CW + cx] = 1;
    const left = x - (sprite.width >> 1);
    const topY = y - sprite.height + 2;
    put(top, sprite, left, topY, 0, split);
    put(ground, sprite, left, topY, split);
    if (block) {
      solid[cy * CW + cx] = 1;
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
        const cx = Math.floor(Math.trunc(x) / T);
        const cy = Math.floor(Math.trunc(y) / T);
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
  trees.sort((p, q) => p.y - q.y);
  for (const { t, x, y } of trees) {
    // trees: trunk on the ground, foliage above the player
    const genus = (t['genus'] || t['species'] || '').toLowerCase();
    const soil = G[groundAt(x, y)];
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
      put(ground, SPR['TREE_PIT'], Math.trunc(x) - 6, Math.trunc(y) - 4);
    }
    place(sprite, x, y, true, sprite.height - 9, false);
  }

  const setTop = (i: number, r: number, g: number, b: number, a: number) => {
    top[i * 4] = r;
    top[i * 4 + 1] = g;
    top[i * 4 + 2] = b;
    top[i * 4 + 3] = a;
  };
  for (const ll of shelters) {
    // shelters: glass roof above the player
    eachPolygonPixel(ll, -1, (i) => {
      const light = ((i % W) + Math.floor(i / W)) % 6 === 0;
      setTop(i, light ? 224 : 176, light ? 240 : 208, light ? 240 : 216, light ? 230 : 215);
    });
    eachLinePixel(ll, 1, (i) => setTop(i, 0, 0, 0, 255));
  }
  for (const { ll, wid } of lattices) {
    // iron lattice above the player, without collision
    const shape = new Uint8Array(N);
    eachPolygonPixel(ll, wid, (i) => (shape[i] = 1));
    const core = erode(shape, W, H, 3);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!shape[i]) {
          continue;
        }
        const a = (x + y) % 10;
        const d = mod(x - y, 10);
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

  // ---------------------------------------------------------------- 4. layers, collisions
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
  const over = scratch; // 1 = building pixel drawn in front of the player
  for (let y = 0; y < H; y++) {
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
        } else {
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
    const stack = new Int32Array(N);
    for (let start = 0; start < N; start++) {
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
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < W && ny < H && over[ny * W + nx] === 1) {
              over[ny * W + nx] = 2;
              stack[topOfStack++] = ny * W + nx;
            }
          }
        }
      }
      const width = x1 - x0 + 1;
      const height = y1 - y0 + 1;
      const crumb = size < 60; // crumbs are left on the ground
      const pixels = crumb ? null : new Uint8ClampedArray(width * height * 4);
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
        pieces.push({ x: x0, y: y0, width, height, pixels });
      }
    }
  }

  // collision grid twice finer than the tiles: the alleys stay open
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
  const cellShare = (count: Uint8Array, cx: number, cy: number) => {
    const f = cy * 2 * FW + cx * 2;
    return (count[f] + count[f + 1] + count[f + FW] + count[f + FW + 1]) / (T * T);
  };
  const fineOfCell = (cx: number, cy: number) => {
    const f = cy * 2 * FW + cx * 2;
    return [f, f + 1, f + FW, f + FW + 1];
  };
  for (let cy = 0; cy < CH; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      if (cellShare(counts.foot, cx, cy) > 0.3 || cellShare(counts.water, cx, cy) > 0.5 || cellShare(counts.solid, cx, cy) > 0.15) {
        solid[cy * CW + cx] = 1;
      }
    }
  }
  // small closed pockets (inner courtyards, enclosures) are made solid, so that nobody arrives or gets
  // locked in one. Big separate zones (the two sides of a railway) stay.
  const freeFine = solidFine.map((v) => (v ? 0 : 1));
  const pockets = label(freeFine, FW, FH);
  if (pockets.sizes.length > 2) {
    const total = pockets.sizes.reduce((sum, v) => sum + v, 0);
    const biggest = pockets.sizes.indexOf(Math.max(...pockets.sizes));
    for (let f = 0; f < FW * FH; f++) {
      const id = pockets.labels[f];
      if (id && id !== biggest && pockets.sizes[id] < Math.max(600, 0.03 * total)) {
        solidFine[f] = 1;
      }
    }
    for (let cy = 0; cy < CH; cy++) {
      for (let cx = 0; cx < CW; cx++) {
        if (fineOfCell(cx, cy).every((f) => solidFine[f])) {
          solid[cy * CW + cx] = 1;
        }
      }
    }
  }
  const free = new Uint8Array(CW * CH);
  for (let cy = 0; cy < CH; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      free[cy * CW + cx] = !solid[cy * CW + cx] && fineOfCell(cx, cy).every((f) => !solidFine[f]) ? 1 : 0;
    }
  }
  // arrival: the free cell nearest to the asked point, in a big zone and never in a nook
  const zones = label(free, CW, CH);
  const totalFree = zones.sizes.reduce((sum, v) => sum + v, 0);
  const bigZones = new Set<number>();
  zones.sizes.forEach((size, id) => id && size >= 0.15 * totalFree && bigZones.add(id));
  if (!bigZones.size && zones.sizes.length > 1) {
    bigZones.add(zones.sizes.indexOf(Math.max(...zones.sizes.slice(1)), 1));
  }
  const arrival = (cx: number, cy: number) => (zones.sizes.length > 1 ? bigZones.has(zones.labels[cy * CW + cx]) : free[cy * CW + cx] === 1);
  const [sx, sy] = options.spawn ? project(options.spawn[0], options.spawn[1]) : [W / 2, H / 2];
  let spawn: Point | null = null;
  for (let r = 0; r < Math.max(CW, CH) && !spawn; r++) {
    for (let dy = -r; dy <= r && !spawn; dy++) {
      for (let dx = -r; dx <= r && !spawn; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) {
          continue;
        }
        const cx = Math.floor(Math.trunc(sx) / T) + dx;
        const cy = Math.floor(Math.trunc(sy) / T) + dy;
        if (cx < 1 || cx >= CW - 1 || cy < 1 || cy >= CH - 1) {
          continue;
        }
        let ok = true;
        for (let yy = cy - 1; yy <= cy + 1 && ok; yy++) {
          for (let xx = cx - 1; xx <= cx + 1 && ok; xx++) {
            ok = arrival(xx, yy) && !occupied[yy * CW + xx];
          }
        }
        if (ok) {
          spawn = [cx, cy];
        }
      }
    }
  }
  spawn ??= [CW >> 1, CH >> 1];

  // ---------------------------------------------------------------- 5. images given to the scene
  const cut = (layer: Uint8ClampedArray, prefix: string, keepEmpty: boolean): RenderedImage[] => {
    const images: RenderedImage[] = [];
    for (let y = 0; y < H; y += CHUNK) {
      for (let x = 0; x < W; x += CHUNK) {
        const width = Math.min(CHUNK, W - x);
        const height = Math.min(CHUNK, H - y);
        const pixels = new Uint8ClampedArray(width * height * 4);
        let visible = keepEmpty;
        for (let row = 0; row < height; row++) {
          const from = ((y + row) * W + x) * 4;
          pixels.set(layer.subarray(from, from + width * 4), row * width * 4);
        }
        for (let k = 3; k < pixels.length && !visible; k += 4) {
          visible = pixels[k] > 0;
        }
        if (visible) {
          images.push({ key: `${prefix}_${x / CHUNK}_${y / CHUNK}`, x, y, width, height, pixels });
        }
      }
    }
    return images;
  };
  const groundImages = cut(ground, 'ground', true);
  const topImages = cut(top, 'top', false);

  // atlases of the building pieces (packed on shelves)
  const atlases: RenderedAtlas[] = [];
  const overs: RealWorldOverlay[] = [];
  let sheet = new Uint8ClampedArray(ATLAS_WIDTH * ATLAS_HEIGHT * 4);
  let frames: RenderedAtlas['frames'] = {};
  let ax = 0, ay = 0, rowHeight = 0;
  const closeAtlas = () => {
    const height = Math.max(1, ay + rowHeight);
    atlases.push({ width: ATLAS_WIDTH, height, pixels: sheet.slice(0, ATLAS_WIDTH * height * 4), frames });
  };
  pieces
    .map((piece, order) => ({ piece, order }))
    .sort((p, q) => q.piece.height - p.piece.height || p.order - q.order)
    .forEach(({ piece }, n) => {
      if (piece.width > ATLAS_WIDTH || piece.height > ATLAS_HEIGHT) {
        return;
      }
      if (ax + piece.width > ATLAS_WIDTH) {
        ax = 0;
        ay += rowHeight + 1;
        rowHeight = 0;
      }
      if (ay + piece.height > ATLAS_HEIGHT) {
        closeAtlas();
        sheet = new Uint8ClampedArray(ATLAS_WIDTH * ATLAS_HEIGHT * 4);
        frames = {};
        ax = ay = rowHeight = 0;
      }
      for (let row = 0; row < piece.height; row++) {
        sheet.set(piece.pixels.subarray(row * piece.width * 4, (row + 1) * piece.width * 4), ((ay + row) * ATLAS_WIDTH + ax) * 4);
      }
      frames[`o${n}`] = { x: ax, y: ay, w: piece.width, h: piece.height };
      overs.push({ atlas: atlases.length, frame: `o${n}`, x: piece.x, y: piece.y, w: piece.width, h: piece.height });
      ax += piece.width + 1;
      rowHeight = Math.max(rowHeight, piece.height);
    });
  closeAtlas();

  const places = ways
    .filter(
      ({ t, ll }) =>
        t['name'] && isClosed(ll) &&
        (t['place'] === 'square' || (t['highway'] === 'pedestrian' && t['name'].includes('Place')) || ['park', 'garden'].includes(t['leisure']))
    )
    .map(({ t, ll }) => ({ name: t['name'], x: Math.trunc(centre(ll)[0]), y: Math.trunc(centre(ll)[1]) }))
    .sort((p, q) => (p.name < q.name ? -1 : p.name > q.name ? 1 : 0));
  const collision: string[] = [];
  for (let fy = 0; fy < FH; fy++) {
    collision.push(Array.from(solidFine.subarray(fy * FW, (fy + 1) * FW), (v) => (v ? '1' : '0')).join(''));
  }
  const map: RealWorldMap = {
    name: options.name ?? '',
    width: W,
    height: H,
    tile: CT,
    metersPerTile: CELL_M,
    lat: LAT0,
    lon: LON0,
    spawn: { x: spawn[0] * T + 8, y: spawn[1] * T + 8 },
    ground: groundImages.map(({ key, x, y }) => ({ key, x, y })),
    top: topImages.map(({ key, x, y }) => ({ key, x, y })),
    overAtlases: atlases.length,
    over: overs,
    collision,
    places,
    labels,
    attribution: 'Données : OpenStreetMap et ses contributeurs',
  };
  return { map, ground: groundImages, top: topImages, atlases };
}
