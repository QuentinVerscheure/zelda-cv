/**
 * Look of the real world map: kinds of ground and their colours, shop families, street furniture.
 * Same choices as tools/real-world/render.py, which made the first images of the site.
 */
import { hash, Point } from './raster';
import { SPRITE_DATA } from './sprites.generated';

export type Tags = Record<string, string>;
export type Rgb = [number, number, number];
export interface Sprite {
  width: number;
  height: number;
  pixels: Uint8Array;
}

export const T = 16;
export const CELL_M = 2;
export const PPM = T / CELL_M;
export const GROUND_H = 20;
export const UP_H = 10;
export const WINDOW_SPACING = 14;
export const CT = 8;
export const CHUNK = 1024;
export const ATLAS_WIDTH = 2048;
export const ATLAS_HEIGHT = 4096;

export const [GRASS, LAWN, PAVE, SAND, DIRT, GRAVEL, SLAB, SETT, ASPHALT, WOOD, WATER] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const UNSET = 255;
export const SURFACES: Record<string, number> = {
  asphalt: ASPHALT, paving_stones: SLAB, concrete: SLAB, 'concrete:plates': SLAB, paved: SLAB, tiles: SLAB,
  sett: SETT, cobblestone: SETT, unhewn_cobblestone: SETT, fine_gravel: GRAVEL, gravel: GRAVEL, pebblestone: GRAVEL,
  compacted: SAND, sand: SAND, ground: DIRT, dirt: DIRT, earth: DIRT, unpaved: DIRT, wood: WOOD, grass: GRASS,
};
/** widths in metres */
export const CARS: Record<string, number> = {
  primary: 9, secondary: 9, trunk: 9, tertiary: 8, residential: 6, unclassified: 6, primary_link: 6,
  secondary_link: 6, living_street: 5, road: 6, service: 4,
};
export const WALK: Record<string, number> = { pedestrian: 6, footway: 2.5, path: 2, steps: 2.5, cycleway: 2.5, track: 3 };

export const P: Record<string, Rgb> = {
  k: [0, 0, 0], w: [240, 240, 232], g: [160, 160, 176], G: [128, 132, 156], l: [196, 198, 212],
  b: [196, 147, 106], d: [148, 99, 82], B: [224, 184, 136], r: [152, 48, 72], R: [200, 80, 96],
  y: [248, 200, 72], e: [64, 124, 92], E: [40, 88, 72], f: [96, 160, 128], s: [64, 104, 144],
  S: [96, 152, 184], o: [196, 124, 96], n: [56, 64, 80], N: [128, 144, 168], c: [208, 200, 184],
  C: [160, 152, 136], t: [88, 140, 128], T: [56, 100, 96], u: [48, 120, 168], m: [104, 68, 60],
  v: [96, 104, 128], V: [72, 76, 96], h: [200, 208, 208],
};
export const STONES: Rgb[] = [[208, 200, 184], [216, 206, 186], [198, 190, 174], [222, 214, 198]];
export const ROOF_COLOURS: Record<string, Rgb> = {
  slate: [96, 104, 128], roof_tiles: [184, 112, 88], tile: [184, 112, 88], tiles: [184, 112, 88], metal: [150, 160, 170],
  zinc: [150, 160, 170], copper: [88, 140, 128], concrete: [170, 168, 164], gravel: [176, 170, 158], tar_paper: [110, 110, 118],
  glass: [176, 208, 216], grass: [112, 152, 92],
};
export const NAMED_COLOURS: Record<string, Rgb> = {
  red: [152, 48, 72], brown: [148, 99, 82], grey: [128, 132, 140], gray: [128, 132, 140], black: [72, 76, 96],
  green: [88, 120, 88], blue: [48, 120, 168], white: [220, 220, 214], beige: [208, 200, 184], orange: [196, 124, 96],
};
export const SHOP_FAMILY: Record<string, string> = {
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
export const FAMILIES: Record<string, [Rgb | null, Rgb | null, string[]]> = {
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
export const EATING: Record<string, string> = {
  cafe: 'cafe', bar: 'cafe', pub: 'cafe', ice_cream: 'cafe', restaurant: 'resto', fast_food: 'resto',
  bank: 'banque', pharmacy: 'pharmacie',
};
/** tag key, tag value, sprite, blocks the way, rows drawn above the player */
export const FURNITURE: [string, string, string, boolean, number][] = [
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
export function loadSprites(): Record<string, Sprite> {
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
export function tagNumber(value: string | undefined): number {
  const text = (value ?? '').replace('m', '').trim();
  return text === '' ? NaN : Number(text);
}

export function shopFamily(t: Tags): string | null {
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

export const samePoint = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
export const isClosed = (ll: Point[]) => ll.length > 3 && samePoint(ll[0], ll[ll.length - 1]);
export const isUnder = (t: Tags) => t['tunnel'] === 'yes' || (t['layer'] ?? '0').startsWith('-') || t['location'] === 'underground';
export const centre = (ll: Point[]): Point => [
  ll.reduce((sum, p) => sum + p[0], 0) / ll.length,
  ll.reduce((sum, p) => sum + p[1], 0) / ll.length,
];

/** Joins the pieces of a multipolygon outline into closed rings. */
export function joinRings(pieces: Point[][]): Point[][] {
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
export function groundColour(kind: number, x: number, y: number): number {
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

