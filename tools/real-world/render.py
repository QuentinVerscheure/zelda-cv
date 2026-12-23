"""Rendu « monde réel » v5 : 1 tuile (16 px) = 2 m. Données OpenStreetMap -> calques de jeu.
Sorties : sol (sous le joueur), morceaux de bâtiments passant devant le joueur (rendus transparents
quand il passe derrière), calque haut (feuillages, abris), grille de collisions, métadonnées.
Tout est dessiné par le code ; rien n'est posé qui ne soit décrit par la carte.
"""
import gzip
import json
import math
import os
import sys
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A      # noqa: E402
import assets2 as B     # noqa: E402

import argparse

ap = argparse.ArgumentParser(description="OpenStreetMap extract -> layers of the real world scene")
ap.add_argument("src", help="OSM XML extract (.osm or .osm.gz)")
ap.add_argument("out", help="output folder (front/src/assets/game/realworld/<id>)")
ap.add_argument("--name", default="", help="name of the district, shown by the game")
ap.add_argument("--bbox", default="", help="minlat,minlon,maxlat,maxlon (default: the <bounds> of the extract)")
ap.add_argument("--spawn", default="", help="lat,lon of the arrival point (default: centre of the district)")
ARGS = ap.parse_args()
SRC, OUT = ARGS.src, ARGS.out
T, CELL_M = 16, 2.0
PPM = T / CELL_M                                          # pixels par mètre
K = (0, 0, 0)
GROUND_H, UP_H, WSP = 20, 10, 14                          # rez-de-chaussée, étage, entraxe des fenêtres (px)

root = ET.parse(gzip.open(SRC) if SRC.endswith(".gz") else SRC).getroot()
if ARGS.bbox:
    MINLAT, MINLON, MAXLAT, MAXLON = (float(v) for v in ARGS.bbox.split(","))
else:
    bnd = root.find("bounds").attrib
    MINLAT, MINLON, MAXLAT, MAXLON = (float(bnd[k]) for k in ("minlat", "minlon", "maxlat", "maxlon"))
LAT0, LON0 = (MINLAT + MAXLAT) / 2, (MINLON + MAXLON) / 2
CW = int((MAXLON - MINLON) * math.cos(math.radians(LAT0)) * 111320 / CELL_M)
CH = int((MAXLAT - MINLAT) * 110540 / CELL_M)
W, H = CW * T, CH * T


def proj(lat, lon):
    return ((lon - LON0) * math.cos(math.radians(LAT0)) * 111320 * PPM + W / 2, -(lat - LAT0) * 110540 * PPM + H / 2)


nodes, ways, points, rawways, holes = {}, [], [], {}, {}
for el in root.iter("node"):
    nodes[el.get("id")] = (float(el.get("lat")), float(el.get("lon")))
    tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
    if tags:
        points.append((tags, proj(*nodes[el.get("id")]), int(el.get("id"))))
for el in root.iter("way"):
    tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
    ll = [proj(*nodes[n.get("ref")]) for n in el.findall("nd") if n.get("ref") in nodes]
    rawways[el.get("id")] = ll
    if tags and len(ll) >= 2:
        ways.append((tags, ll, int(el.get("id"))))


def rings(parts):
    parts, out = [p[:] for p in parts if len(p) > 1], []
    while parts:
        r = parts.pop()
        grown = True
        while grown and r[0] != r[-1]:
            grown = False
            for i, p in enumerate(parts):
                if p[0] == r[-1]:
                    r += p[1:]
                elif p[-1] == r[-1]:
                    r += p[-2::-1]
                else:
                    continue
                parts.pop(i); grown = True
                break
        if len(r) > 3:
            out.append(r)
    return out


for el in root.iter("relation"):
    tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
    if tags.get("type") != "multipolygon":
        continue
    mem = lambda role: rings([rawways[m.get("ref")] for m in el.findall("member")
                              if m.get("type") == "way" and m.get("role") == role and m.get("ref") in rawways])
    inner = mem("inner")
    for k, ring in enumerate(mem("outer")):
        wid = int(el.get("id")) * 7 + k
        ways.append((dict(tags, area="yes"), ring, wid))
        holes[wid] = inner

closed = lambda ll: len(ll) > 3 and ll[0] == ll[-1]
under = lambda t: t.get("tunnel") == "yes" or t.get("layer", "0").startswith("-") or t.get("location") == "underground"


def mask(fn):
    im = Image.new("L", (W, H), 0)
    fn(ImageDraw.Draw(im))
    return np.array(im) > 0


def poly_mask(ll, wid):
    def f(d):
        d.polygon(ll, fill=255)
        for hole in holes.get(wid, []):
            d.polygon(hole, fill=0)
    return mask(f)


def line_mask(ll, width):
    def f(d):
        d.line(ll, fill=255, width=width)
        r = width / 2
        for x, y in ll:
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return mask(f)


# ---------------------------------------------------------------- 1. nature du sol, pixel par pixel
GRASS, LAWN, PAVE, SAND, DIRT, GRAVEL, SLAB, SETT, ASPHALT, WOOD, WATER = range(11)
SURF = {"asphalt": ASPHALT, "paving_stones": SLAB, "concrete": SLAB, "concrete:plates": SLAB, "paved": SLAB, "tiles": SLAB,
        "sett": SETT, "cobblestone": SETT, "unhewn_cobblestone": SETT, "fine_gravel": GRAVEL, "gravel": GRAVEL, "pebblestone": GRAVEL,
        "compacted": SAND, "sand": SAND, "ground": DIRT, "dirt": DIRT, "earth": DIRT, "unpaved": DIRT, "wood": WOOD, "grass": GRASS}
CARS = {"primary": 9, "secondary": 9, "trunk": 9, "tertiary": 8, "residential": 6, "unclassified": 6, "primary_link": 6,
        "secondary_link": 6, "living_street": 5, "road": 6, "service": 4}
WALK = {"pedestrian": 6, "footway": 2.5, "path": 2, "steps": 2.5, "cycleway": 2.5, "track": 3}

bim = Image.new("L", (W, H), 0)
bdraw = ImageDraw.Draw(bim)
buildings, shelters, lattices = [], [], []


def tall(t):
    try:
        return float(t.get("height", "0").replace("m", "").strip())
    except ValueError:
        return 0


for t, ll, wid in ways:
    if "building" in t and closed(ll) and t["building"] != "no" and not under(t):
        if t["building"] == "roof" or t.get("amenity") == "shelter":
            shelters.append(ll)
            continue
        if t.get("man_made") == "tower" and tall(t) >= 100:   # grande tour en treillis (tour Eiffel) : on passe dessous
            lattices.append((ll, wid))
            continue
        buildings.append({"t": t, "ll": ll, "wid": wid})
        bdraw.polygon(ll, fill=255)
        for hole in holes.get(wid, []):
            bdraw.polygon(hole, fill=0)
    elif t.get("amenity") == "shelter" and closed(ll):
        shelters.append(ll)
F_ALL = np.array(bim) > 0

G = np.full((H, W), 255, np.uint8)
green = np.zeros((H, W), bool)
for t, ll, wid in ways:                                    # espaces verts
    if closed(ll) and (t.get("leisure") in ("park", "garden") or t.get("landuse") in ("grass", "flowerbed", "village_green", "orchard", "vineyard", "forest", "cemetery")
                       or t.get("natural") in ("wood", "scrub", "grassland")):
        green |= poly_mask(ll, wid)
for t, ll, wid in ways:                                    # surfaces piétonnes et places
    hw = t.get("highway")
    if under(t) or not closed(ll):
        continue
    if (hw in WALK and (t.get("area") == "yes" or hw == "pedestrian")) or t.get("railway") == "platform" or hw == "platform" \
            or t.get("public_transport") == "platform":
        G[poly_mask(ll, wid)] = SURF.get(t.get("surface"), SLAB)
    elif t.get("amenity") == "parking":
        G[poly_mask(ll, wid)] = SURF.get(t.get("surface"), ASPHALT)
G[green] = LAWN
for t, ll, wid in ways:                                    # chemins et rues piétonnes (lignes)
    hw = t.get("highway")
    if hw in WALK and not under(t) and not (closed(ll) and (t.get("area") == "yes")):
        m = line_mask(ll, int(WALK[hw] * PPM))
        if t.get("surface") in SURF:
            G[m] = SURF[t["surface"]]
        elif hw == "pedestrian":
            G[m] = SLAB
        else:
            G[m & green] = SAND                              # allée de jardin sans revêtement indiqué
roads = np.zeros((H, W), bool)
for t, ll, wid in ways:                                    # chaussées
    hw = t.get("highway")
    if hw in CARS and not under(t):
        m = line_mask(ll, int((float(t["width"]) if t.get("width", "").replace(".", "").isdigit() else CARS[hw]) * PPM))
        G[m] = SURF.get(t.get("surface"), ASPHALT)
        roads |= m
water = np.zeros((H, W), bool)
for t, ll, wid in ways:
    if closed(ll) and (t.get("natural") == "water" or t.get("waterway") == "riverbank" or t.get("landuse") in ("basin", "reservoir")) and not under(t):
        water |= poly_mask(ll, wid)
coast = [ll for t, ll, _ in ways if t.get("natural") == "coastline"]
if coast:                                                  # mer : OSM trace la côte avec la terre à gauche, l'eau à droite
    cm = mask(lambda d: [d.line(ll, fill=255, width=3) for ll in coast])
    clab, cn = ndimage.label(~cm)
    votes = np.zeros(cn + 1)
    for ll in coast:
        for (xa, ya), (xb, yb) in zip(ll, ll[1:]):
            d = math.hypot(xb - xa, yb - ya)
            if d < 4:
                continue
            nx, ny = -(yb - ya) / d, (xb - xa) / d
            for side in (1, -1):
                px_, py_ = int((xa + xb) / 2 + side * nx * 6), int((ya + yb) / 2 + side * ny * 6)
                if 0 <= px_ < W and 0 <= py_ < H and clab[py_, px_]:
                    votes[clab[py_, px_]] += side * d
    sea = (votes > 0)[clab] & (clab > 0)
    water |= sea | (cm & ndimage.binary_dilation(sea, iterations=3))
G[water & ~F_ALL] = WATER
for t, ll, wid in ways:                                    # ponts et passerelles : on marche au-dessus de l'eau
    hw = t.get("highway")
    if (hw in CARS or hw in WALK) and t.get("bridge") not in (None, "no") and not under(t):
        m = line_mask(ll, int((CARS.get(hw) or WALK[hw]) * PPM))
        G[m & water] = SURF.get(t.get("surface"), ASPHALT if hw in CARS else WOOD if hw in ("footway", "path", "steps") else SLAB)
small = (G != 255) | F_ALL                                 # sol par défaut : trottoir en ville, herbe loin de tout
far = ndimage.distance_transform_edt(~small[::8, ::8]) * 8 > 30 * PPM
G[(G == 255) & np.kron(far, np.ones((8, 8), bool))[:H, :W]] = GRASS
G[G == 255] = PAVE


def g_pave(a, x, y):                                       # trottoir : grandes dalles discrètes
    a[:] = (198, 194, 186)
    a[(y % 16 == 0) | ((x + (y // 16) * 8) % 16 == 0)] = (182, 178, 170)
    a[B.hsh(x, y, 21) % 41 == 0] = (208, 204, 196)


TEX = {GRASS: A.g_grass, LAWN: B.g_garden, PAVE: g_pave, SAND: B.g_light, DIRT: B.g_dirt, GRAVEL: B.g_gravel, SLAB: A.g_slab,
       SETT: A.g_sett, ASPHALT: A.g_asphalt, WOOD: A.g_wood, WATER: A.g_water}
img = np.zeros((H, W, 3), np.uint8)
for y0 in range(0, H, 512):
    yy, xx = np.mgrid[y0:min(y0 + 512, H), 0:W].astype(np.int64)
    g = G[y0:y0 + 512]
    for k, fn in TEX.items():
        m = g == k
        if m.any():
            a = np.zeros(g.shape + (3,), np.uint8)
            fn(a, xx, yy)
            img[y0:y0 + 512][m] = a[m]


def edge_of(m, it=1):
    return m & ~ndimage.binary_erosion(m, iterations=it, border_value=1)


road_px = roads & (G == ASPHALT)
img[edge_of(road_px, 3)] = (176, 176, 180)                 # bordure de trottoir
img[edge_of(road_px, 1)] = (70, 72, 88)
lawn = G == LAWN
img[edge_of(lawn, 1)] = (72, 108, 70)
wpx = G == WATER
img[edge_of(wpx, 3)] = (200, 208, 208)
img[edge_of(wpx, 1)] = (0, 40, 88)
for k in (SLAB, SETT, WOOD, GRAVEL, SAND, DIRT):
    m = G == k
    img[edge_of(m, 1) & ~F_ALL] = (np.array([(128, 132, 156), (108, 104, 116), (148, 99, 82), (170, 162, 144), (188, 176, 148), (148, 108, 80)][[SLAB, SETT, WOOD, GRAVEL, SAND, DIRT].index(k)]))

# passages piétons : bandes blanches en travers de la chaussée
zeb = Image.new("L", (W, H), 0)
zd = ImageDraw.Draw(zeb)
road_ways = [(t, ll) for t, ll, _ in ways if t.get("highway") in CARS and not under(t)]
for t, (px_, py_), _ in points:
    if t.get("highway") == "crossing" and t.get("crossing") not in ("unmarked", "no") and t.get("crossing:markings") != "no":
        best = None
        for rt, ll in road_ways:
            for (xa, ya), (xb, yb) in zip(ll, ll[1:]):
                if min(xa, xb) - 2 <= px_ <= max(xa, xb) + 2 and min(ya, yb) - 2 <= py_ <= max(ya, yb) + 2:
                    d = math.hypot(xb - xa, yb - ya)
                    if d > 1:
                        best = ((xb - xa) / d, (yb - ya) / d, CARS[rt["highway"]] * PPM)
        if best:
            tx, ty, wd = best
            nx, ny = -ty, tx
            n = int(wd // 8)
            for i in range(-n // 2 + 1, n // 2 + 1):
                cx, cy = px_ + nx * (i - 0.5) * 8, py_ + ny * (i - 0.5) * 8
                zd.polygon([(cx - tx * 10 - nx * 2, cy - ty * 10 - ny * 2), (cx + tx * 10 - nx * 2, cy + ty * 10 - ny * 2),
                            (cx + tx * 10 + nx * 2, cy + ty * 10 + ny * 2), (cx - tx * 10 + nx * 2, cy - ty * 10 + ny * 2)], fill=255)
img[(np.array(zeb) > 0) & road_px] = (232, 232, 224)

# rails de tram
tram = [ll for t, ll, _ in ways if t.get("railway") == "tram" and not under(t)]
bed = mask(lambda d: [d.line(ll, fill=255, width=15) for ll in tram])
gap = mask(lambda d: [d.line(ll, fill=255, width=11) for ll in tram])
YYs, XXs = np.mgrid[0:H, 0:W].astype(np.int32)
img[bed & gap & ((XXs + YYs) % 6 == 0) & ~wpx] = (140, 140, 152)
img[bed & ~gap & ~wpx] = (72, 76, 96)
img[ndimage.binary_dilation(bed & ~gap) & gap & ((XXs + YYs) % 2 == 0)] = (212, 214, 224)

# murs, clôtures, haies
solid_px = np.zeros((H, W), bool)
for t, ll, _ in ways:
    b = t.get("barrier")
    if b in ("wall", "retaining_wall", "city_wall"):
        o, i = line_mask(ll, 7), line_mask(ll, 5)
        img[o] = K; img[i] = (176, 172, 168); img[i & ((XXs + YYs * 3) % 9 == 0)] = (140, 136, 136); solid_px |= o
    elif b == "fence":
        o, i = line_mask(ll, 4), line_mask(ll, 2)
        img[o] = K; img[i] = (196, 147, 106); solid_px |= o
    elif b == "hedge":
        o, i = line_mask(ll, 14), line_mask(ll, 12)
        img[o] = K; img[i] = (52, 108, 80); img[i & (B.hsh(XXs.astype(np.int64), YYs.astype(np.int64), 31) % 5 == 0)] = (84, 148, 100)
        img[i & (B.hsh(XXs.astype(np.int64), YYs.astype(np.int64), 32) % 7 == 0)] = (32, 76, 64); solid_px |= o

# ---------------------------------------------------------------- 2. bâtiments
STONES = [(208, 200, 184), (216, 206, 186), (198, 190, 174), (222, 214, 198)]
ROOFCOL = {"slate": (96, 104, 128), "roof_tiles": (184, 112, 88), "tile": (184, 112, 88), "tiles": (184, 112, 88), "metal": (150, 160, 170),
           "zinc": (150, 160, 170), "copper": (88, 140, 128), "concrete": (170, 168, 164), "gravel": (176, 170, 158), "tar_paper": (110, 110, 118),
           "glass": (176, 208, 216), "grass": (112, 152, 92)}
NAMED = {"red": (152, 48, 72), "brown": (148, 99, 82), "grey": (128, 132, 140), "gray": (128, 132, 140), "black": (72, 76, 96), "green": (88, 120, 88),
         "blue": (48, 120, 168), "white": (220, 220, 214), "beige": (208, 200, 184), "orange": (196, 124, 96)}
tagged = [b["t"]["roof:material"] for b in buildings if b["t"].get("roof:material") in ROOFCOL]
DEFAULT_ROOF = max(set(tagged), key=tagged.count) if tagged else "slate"   # matériau le plus courant du quartier
FOOD = {"bakery": "pain", "pastry": "pain", "chocolate": "pain", "confectionery": "pain", "butcher": "epicerie", "cheese": "epicerie", "greengrocer": "epicerie",
        "deli": "epicerie", "seafood": "epicerie", "convenience": "epicerie", "supermarket": "epicerie", "wine": "epicerie", "alcohol": "epicerie",
        "tea": "epicerie", "coffee": "epicerie", "clothes": "habits", "fashion_accessories": "habits", "bag": "habits", "leather": "habits", "boutique": "habits",
        "shoes": "chaussures", "jewelry": "bijoux", "watches": "bijoux", "optician": "lunettes", "hearing_aids": "lunettes", "hairdresser": "coiffeur",
        "beauty": "beaute", "cosmetics": "beaute", "perfumery": "beaute", "massage": "beaute", "books": "livres", "newsagent": "livres", "stationery": "livres",
        "mobile_phone": "tech", "electronics": "tech", "computer": "tech", "interior_decoration": "maison", "household_linen": "maison", "furniture": "maison",
        "houseware": "maison", "gift": "maison", "antiques": "maison", "art": "maison", "florist": "fleurs", "chemist": "pharmacie", "toys": "maison", "vacant": "vide"}
FAMILY = {  # famille -> (store 1, store 2, pictogramme)
    "pain": ((196, 124, 96), (240, 240, 232), ["..bbb..", ".bBBBb.", "bBbBbBb", ".bbbbb."]),
    "epicerie": ((64, 124, 92), (240, 240, 232), ["r.y.e.r", "ryyeerr", "bbbbbbb"]),
    "habits": ((48, 120, 168), (240, 240, 232), ["uu.w.uu", ".uuuuu.", "..uuu..", "..uuu.."]),
    "chaussures": ((148, 99, 82), (240, 240, 232), ["..dd...", "..ddd..", "dddddd.", "kkkkkkk"]),
    "bijoux": ((72, 76, 96), (248, 200, 72), ["..www..", ".wSSSw.", "..wSw..", "...w..."]),
    "lunettes": ((48, 120, 168), (200, 208, 208), ["kk...kk", "kSkkkSk", "kk...kk"]),
    "coiffeur": ((152, 48, 72), (48, 120, 168), ["rwu", "wur", "urw", "rwu", "wur"]),
    "beaute": ((176, 96, 128), (248, 204, 212), [".rr....", ".RR..w.", ".RR.www", ".RR.www"]),
    "livres": ((88, 120, 88), (224, 184, 136), ["ruyeurd", "ruyeurd", "ruyeurd", "kkkkkkk"]),
    "tech": ((72, 76, 96), (150, 160, 170), ["kkkkk..", "kSSSk.k", "kSSSk.k", "kkkkk.k"]),
    "maison": ((184, 112, 88), (240, 240, 232), ["..yy...", ".yyyy..", "..dd...", ".dddd.."]),
    "fleurs": ((64, 124, 92), (248, 204, 212), ["R.y.R.w", "e.e.e.e", "eeeeeee", ".ooooo."]),
    "pharmacie": ((64, 124, 92), (240, 240, 232), ["..fff..", "fffffff", "fffffff", "..fff.."]),
    "banque": ((96, 104, 128), (200, 208, 208), ["ggggggg", "g.g.g.g", "g.g.g.g", "ggggggg"]),
    "cafe": ((64, 124, 92), (240, 240, 232), ["..h.h..", ".wwww.w", ".wwwwww", "..ww..."]),
    "resto": ((152, 48, 72), (240, 240, 232), ["y.....y", "y.www.y", "y.www.y", "......."]),
    "hotel": ((72, 76, 96), (248, 200, 72), ["y..y", "yyyy", "y..y", "y..y"]),
    "vide": (None, None, []),
    "autre": ((128, 132, 156), (240, 240, 232), []),
}
EAT = {"cafe": "cafe", "bar": "cafe", "pub": "cafe", "ice_cream": "cafe", "restaurant": "resto", "fast_food": "resto", "bank": "banque", "pharmacy": "pharmacie"}


def family(t):
    if t.get("amenity") in EAT:
        return EAT[t["amenity"]]
    if t.get("tourism") == "hotel":
        return "hotel"
    if "shop" in t:
        return FOOD.get(t["shop"], "autre")
    return None


# numéro du bâtiment sous chaque pixel
bid = np.zeros((H, W), np.int32)
bi = Image.new("I", (W, H), 0)
bidr = ImageDraw.Draw(bi)
for i, b in enumerate(buildings):
    bidr.polygon(b["ll"], fill=i + 1)
    for hole in holes.get(b["wid"], []):
        bidr.polygon(hole, fill=0)
    b["shops"], b["doors"] = [], []
bid = np.array(bi).astype(np.int32)


def south_wall(x, y):
    """Renvoie (bâtiment, vrai) si le point est dans un bâtiment, plus près de sa façade sud que de sa façade nord."""
    x, y = int(round(x)), int(round(y))
    for dx, dy in ((0, 0), (0, 8), (0, -8), (8, 0), (-8, 0), (0, 16), (0, -16), (16, 0), (-16, 0)):
        xx, yy = x + dx, y + dy
        if 0 <= xx < W and 0 <= yy < H and bid[yy, xx]:
            i = bid[yy, xx]
            col = bid[:, xx] == i
            ys = yy
            while ys + 1 < H and col[ys + 1]:
                ys += 1
            yn = yy
            while yn > 0 and col[yn - 1]:
                yn -= 1
            return i - 1, xx, (ys - yy) <= (yy - yn) + 16, ys
    return None, x, False, y


terraces = []
shop_items = [(t, p) for t, p, _ in points] + [(t, (sum(x for x, _ in ll) / len(ll), sum(y for _, y in ll) / len(ll))) for t, ll, _ in ways if "building" not in t]
for t, (x, y) in shop_items:
    fam = family(t)
    if t.get("entrance") in ("yes", "main", "shop", "home", "staircase") or t.get("door") in ("yes", "hinged"):
        i, xx, south, ys = south_wall(x, y)
        if i is not None and south:
            buildings[i]["doors"].append(xx)
    if not fam or t.get("level", "0") not in ("0", "0;1", "0;-1", "-1;0", "0;1;2"):
        continue
    i, xx, south, ys = south_wall(x, y)
    if i is not None and south:
        buildings[i]["shops"].append((xx, fam, t.get("name", ""), t.get("outdoor_seating") in ("yes", "terrace", "sidewalk", "pedestrian_zone", "street"), ys))
for b in buildings:                                        # commerce qui occupe tout un bâtiment
    fam = family(b["t"])
    if fam:
        xs = [x for x, _ in b["ll"]]
        b["shops"].append((int((min(xs) + max(xs)) / 2), fam, b["t"].get("name", ""), False, 0))

BL = np.zeros((H, W, 4), np.uint8)                         # tous les bâtiments, peints du nord au sud
labels = []
stats = {"shops": 0, "names": 0}


def paint_building(b):
    t = b["t"]
    kind = t.get("building")
    worship = kind in ("church", "cathedral", "chapel", "basilica") or t.get("amenity") == "place_of_worship"
    try:
        levels = int(float(t.get("building:levels", "")))
    except ValueError:
        try:                                                # hauteur en mètres, à défaut du nombre d'étages
            levels = round(float(t.get("height", "").replace("m", "").strip()) / 3.2)
        except ValueError:
            levels = 0
    if levels <= 0:
        levels = 6 if worship else 1 if kind in ("garage", "garages", "shed", "kiosk", "hut", "service", "toilets") else 3
    levels = max(1, min(9, levels))
    hpx = GROUND_H + UP_H * (levels - 1)
    xs, ys = [p[0] for p in b["ll"]], [p[1] for p in b["ll"]]
    x0, y0 = int(max(0, min(xs) - 2)), int(max(0, min(ys) - hpx - 3))
    x1, y1 = int(min(W, max(xs) + 3)), int(min(H, max(ys) + 3))
    if x1 - x0 < 3 or y1 - y0 < 3:
        return
    lm = Image.new("L", (x1 - x0, y1 - y0), 0)
    ld = ImageDraw.Draw(lm)
    ld.polygon([(x - x0, y - y0) for x, y in b["ll"]], fill=255)
    for hole in holes.get(b["wid"], []):
        ld.polygon([(x - x0, y - y0) for x, y in hole], fill=0)
    F = np.array(lm) > 0
    if F.sum() < 12:
        return
    hgt, wdt = F.shape
    sh = lambda m, k: np.vstack([m[min(k, hgt):], np.zeros((min(k, hgt), wdt), bool)]) if k else m          # décale vers le haut
    roof = sh(F, hpx)
    sweep = np.zeros_like(F)
    for k in range(0, hpx + 1, 1):
        sweep |= sh(F, k)
    wall = sweep & ~roof
    edge_s = F & ~np.vstack([F[1:], np.zeros((1, wdt), bool)])
    z = np.full(F.shape, -1, int)
    for k in range(hpx):
        hit = wall & (z < 0) & sh(edge_s, k)
        z[hit] = k
    z[wall & (z < 0)] = hpx // 2
    yy, xx = np.mgrid[0:hgt, 0:wdt]
    X = xx + x0
    out = np.zeros(F.shape + (4,), np.uint8)
    hsb = B.hsh(b["wid"] % 100000, 7)

    # ---- coordonnée le long du mur (pour que fenêtres et enseignes suivent les façades en biais)
    E = yy + y0 + z
    U = X.astype(float).copy()
    OBL = np.ones(F.shape)
    ucum = 1000.0
    for ring in [b["ll"]] + holes.get(b["wid"], []):
        for (xa, ya), (xb, yb) in zip(ring, ring[1:]):
            L = math.hypot(xb - xa, yb - ya)
            if L < 1.5:
                continue
            nx, ny = -(yb - ya) / L, (xb - xa) / L
            mx, my = (xa + xb) / 2 + nx * 2.5 - x0, (ya + yb) / 2 + ny * 2.5 - y0
            inside = 0 <= int(my) < hgt and 0 <= int(mx) < wdt and F[int(my), int(mx)]
            oy = -ny if inside else ny                           # composante sud de la normale extérieure
            if oy > 0.12 and abs(xb - xa) >= 1.5:
                yseg = ya + (X - xa) / (xb - xa) * (yb - ya)
                m = wall & (X >= math.floor(min(xa, xb))) & (X <= math.ceil(max(xa, xb))) & (np.abs(E - yseg) <= 2.5)
                U[m] = ucum + (np.abs(X - min(xa, xb)) * L / abs(xb - xa))[m]
                OBL[m] = abs(xb - xa) / L
            ucum += L + 9
    Ui = np.round(U).astype(np.int64)

    # ---- murs
    base = np.array(NAMED.get(t.get("building:colour"), (196, 124, 96) if t.get("building:material") == "brick" else STONES[hsb % len(STONES)]), float)
    dark = base * 0.76
    wc = np.zeros(F.shape + (3,), float)
    wc[:] = base
    wc[(B.hsh(Ui, z.astype(np.int64), 3) % 29) == 0] = dark
    wc[OBL < 0.45] *= 0.9                                                      # mur très en biais : dans l'ombre
    lev = np.where(z < GROUND_H, -1, (z - GROUND_H) // UP_H)
    lz = np.where(z < GROUND_H, z, (z - GROUND_H) % UP_H)
    wc[(z == GROUND_H) | ((lev >= 0) & (lz == 0))] = dark                      # bandeaux d'étage
    wc[z >= hpx - 2] = dark                                                    # ombre sous le toit
    taken = np.zeros(F.shape, bool)                                           # zones occupées au rez-de-chaussée

    def stamp(rows, ua, ztop, pal):
        for j, r in enumerate(rows):
            for i, c in enumerate(r):
                if c != ".":
                    wc[wall & (Ui == ua + i) & (z == ztop - j)] = pal[c]

    def u_at(xg):
        m = wall & (X == xg) & (z >= 1) & (z <= 3)
        return (int(np.median(Ui[m])), float(np.median(OBL[m]))) if m.any() else (None, 0)

    shops = sorted(set(b["shops"]))
    placed = []
    for sx, fam, name, seating, ys_ in shops:
        su, ob = u_at(sx)
        if su is None or ob < 0.45 or any(abs(su - p) < 34 for p in placed):
            continue
        zone = wall & (Ui >= su - 15) & (Ui <= su + 15)
        if (zone & (z == 2)).sum() < 14 * ob:
            continue
        placed.append(su)
        taken |= zone
        stats["shops"] += 1
        c1, c2, icon = FAMILY[fam]
        wc[zone & (z <= 2)] = dark * 0.8
        glass = zone & (z >= 3) & (z <= 13) & (Ui >= su - 13) & (Ui <= su + 13)
        warm = fam in ("resto", "cafe")
        if fam == "vide":
            wc[glass] = (96, 92, 88); wc[glass & ((Ui + z) % 5 == 0)] = (120, 112, 104)
        else:
            wc[glass] = (248, 216, 120) if warm else (56, 64, 80)
            wc[glass & ((Ui - z) % 9 == 0)] = (255, 240, 180) if warm else (128, 144, 168)
        wc[glass & ((z == 3) | (z == 13) | (Ui == su - 13) | (Ui == su + 13) | (Ui == su + 4))] = 0
        wc[zone & (Ui >= su + 6) & (Ui <= su + 11) & (z >= 1) & (z <= 12)] = (88, 100, 124)      # porte vitrée
        wc[zone & (z == 6) & (Ui == su + 7)] = (248, 200, 72)
        if icon and ob >= 0.6:
            stamp(icon, su - 10, 10, A.P)
        if c1:
            aw = zone & (z >= 14) & (z <= 18)
            wc[aw] = np.where((((Ui - su + 64) // 4) % 2 == 0)[..., None], np.array(c1, float), np.array(c2, float))[aw]
            wc[aw & ((z == 18) | (z == 14))] = 0
        if name and fam != "vide":                              # le nom n'est pas dessiné : la scène l'affiche en clair à l'approche
            at = wall & (Ui >= su - 1) & (Ui <= su + 1) & (z >= 19) & (z <= 21)
            if not at.any():
                at = zone & (z >= 14)
            if not at.any():
                at = zone
            ys_l, xs_l = np.nonzero(at)
            if len(xs_l):
                labels.append({"name": name, "x": int(xs_l.mean()) + x0, "y": int(ys_l.min()) + y0})
                stats["names"] += 1
        if seating:
            terraces.append((sx - 6, ys_ + 30))

    # portes : entrées réelles si la carte en donne, sinon une porte au milieu de la plus longue façade
    doors = [u_at(d) for d in b["doors"]]
    if not doors and not placed and wall.any():
        colsw = (wall & (z == 1) & (OBL >= 0.6)).any(0)
        best, cur, start = (0, 0), 0, 0
        for i, v in enumerate(list(colsw) + [False]):
            if v:
                cur += 1
            else:
                if cur > best[0]:
                    best = (cur, start)
                cur, start = 0, i + 1
        if best[0] >= 16:
            doors = [u_at(x0 + best[1] + best[0] // 2)]
    for du, ob in doors[:3]:
        if du is None or ob < 0.45:
            continue
        dz = wall & (Ui >= du - 6) & (Ui <= du + 5)
        if (dz & taken).any():
            continue
        taken |= wall & (Ui >= du - 8) & (Ui <= du + 7)
        wc[dz & (z <= 17)] = 0
        wc[dz & (z <= 16) & (Ui >= du - 5) & (Ui <= du + 4)] = (148, 99, 82)
        wc[dz & (z <= 16) & ((Ui == du - 1) | (Ui == du))] = (104, 68, 60)
        wc[dz & (z >= 3) & (z <= 14) & ((Ui == du - 4) | (Ui == du + 3))] = (196, 147, 106)
        wc[dz & (z == 8) & (Ui == du + 1)] = (248, 200, 72)

    # fenêtres (pas sur les murs trop en biais : on n'y verrait qu'une bouillie)
    okw = OBL >= 0.45
    if worship:
        wx = Ui % 22
        lan = wall & okw & (wx >= 8) & (wx <= 13) & (z >= 8) & (z <= hpx - 8)
        wc[lan] = (48, 120, 168)
        wc[lan & ((Ui + z * 3) % 7 == 0)] = (248, 200, 72); wc[lan & ((Ui * 3 + z) % 11 == 0)] = (200, 80, 96)
        wc[lan & ((wx == 8) | (wx == 13) | (z == 8) | (z == hpx - 8))] = 0
    else:
        wx = Ui % WSP
        up = wall & okw & (lev >= 0) & (wx >= 3) & (wx <= 10) & (lz >= 2) & (lz <= 8) & (z < hpx - 2)
        gf = wall & okw & (lev < 0) & (wx >= 3) & (wx <= 10) & (z >= 5) & (z <= 15) & ~taken
        for wm, za, zb, zz in ((up, 2, 8, lz), (gf, 5, 15, z)):
            wc[wall & okw & (zz == za - 1) & (wx >= 2) & (wx <= 11) & ((lev >= 0) if wm is up else ((lev < 0) & ~taken))] = np.clip(base * 1.08, 0, 255)
            wc[wm] = (56, 64, 80)
            wc[wm & ((Ui + z) % 6 == 0)] = (128, 144, 168)
            wc[wm & ((zz == za) | (zz == zb) | (wx == 3) | (wx == 10) | (wx == 6) | (wx == 7))] = 0
    out[wall, :3] = np.clip(wc, 0, 255)[wall].astype(np.uint8)
    out[wall, 3] = 255

    # ---- toit
    flat = t.get("roof:shape") == "flat" or t.get("roof:levels") == "0" and t.get("roof:shape") in (None, "flat")
    rc = np.array(NAMED.get(t.get("roof:colour")) or ROOFCOL.get(t.get("roof:material")) or (ROOFCOL["gravel"] if flat else ROOFCOL[DEFAULT_ROOF]), float)
    dist = ndimage.distance_transform_edt(np.pad(roof, 1))[1:-1, 1:-1]
    r3 = np.zeros(F.shape + (3,), float)
    if flat:
        r3[:] = rc
        r3[(B.hsh(X.astype(np.int64), (yy + y0).astype(np.int64), 5) % 9) == 0] = rc * 0.9
        r3[dist < 4] = rc * 1.12; r3[(dist >= 4) & (dist < 5)] = rc * 0.7
    else:
        gy, gx = np.gradient(ndimage.gaussian_filter(dist, 1.2))
        nrm = np.maximum(np.hypot(gx, gy), 1e-6)
        light = 0.93 + 0.25 * gx / nrm - 0.09 * gy / nrm
        light = np.round(light / 0.09) * 0.09
        ridge = (nrm < 0.42) & (dist > 3)
        r3[:] = rc[None, None] * light[..., None]
        rows = ((yy + y0) % 4 == 3) | ((((xx + x0) + ((yy + y0) // 4) * 3) % 7 == 0) & ((yy + y0) % 4 != 0))
        r3[rows] *= 0.9
        r3[ridge] = np.clip(rc * 1.42 + 10, 0, 255)
        r3[(dist >= 2) & (dist < 3)] = np.clip(rc * 1.25 + 8, 0, 255)
        if worship:
            r3[ridge] = (248, 200, 72)
    r3[roof & ~ndimage.binary_erosion(roof)] = 0
    out[roof, :3] = np.clip(r3, 0, 255)[roof].astype(np.uint8)
    out[roof, 3] = 255
    if not flat:                                              # cheminées (décor de toiture)
        for cy in range(8, hgt - 8, 20):
            for cx in range(8, wdt - 8, 20):
                hh = B.hsh(cx + x0, cy + y0, 9)
                px_, py_ = cx + hh % 9, cy + (hh >> 4) % 9
                if hh % 11 == 0 and py_ + 6 < hgt and px_ + 7 < wdt and dist[py_ + 2, px_ + 3] > 7:
                    ch = np.array(A.CHIMNEY)
                    out[py_:py_ + ch.shape[0], px_:px_ + ch.shape[1]][ch[..., 3] > 0] = ch[ch[..., 3] > 0]
    outline = sweep & ~ndimage.binary_erosion(sweep)
    out[outline] = (0, 0, 0, 255)
    reg = BL[y0:y1, x0:x1]
    m = out[..., 3] > 0
    reg[m] = out[m]


for b in sorted(buildings, key=lambda b: max(p[1] for p in b["ll"])):
    paint_building(b)

# ---------------------------------------------------------------- 3. mobilier (uniquement ce que la carte signale)
top = np.zeros((H, W, 4), np.uint8)
ground_rgba = np.dstack([img, np.full((H, W), 255, np.uint8)])
occ = np.zeros((CH, CW), bool)
solid = np.zeros((CH, CW), bool)
blocked_px = F_ALL | (BL[..., 3] > 0)


def put(layer, sprite, x, y):
    s = np.array(sprite)
    hh, ww = s.shape[:2]
    xa, ya = max(x, 0), max(y, 0)
    xb, yb = min(x + ww, W), min(y + hh, H)
    if xb <= xa or yb <= ya:
        return
    part = s[ya - y:yb - y, xa - x:xb - x]
    reg = layer[ya:yb, xa:xb]
    al = part[..., 3:4].astype(float) / 255
    reg[..., :3] = (part[..., :3] * al + reg[..., :3] * (1 - al)).astype(np.uint8)
    reg[..., 3] = np.maximum(reg[..., 3], part[..., 3])


def place(sprite, x, y, block=False, split=0, need_free=True):
    """pose un objet, pied centré en (x, y) ; `split` = nombre de lignes du haut qui passent au-dessus du joueur"""
    x, y = int(round(x)), int(round(y))
    cx, cy = x // T, y // T
    if not (0 <= cx < CW and 0 <= cy < CH) or blocked_px[min(y, H - 1), min(x, W - 1)] or G[min(y, H - 1), min(x, W - 1)] == WATER:
        return False
    if need_free and occ[cy, cx]:
        return False
    occ[cy, cx] = True
    px_, py_ = x - sprite.width // 2, y - sprite.height + 2
    if split:
        put(top, sprite.crop((0, 0, sprite.width, split)), px_, py_)
        put(ground_rgba, sprite.crop((0, split, sprite.width, sprite.height)), px_, py_ + split)
    else:
        put(ground_rgba, sprite, px_, py_)
    if block:
        solid[cy, cx] = True
    return True


count = {}
SIMPLE = [("amenity", "bench", A.BENCH, True, 0), ("amenity", "waste_basket", B.BIN, False, 0), ("amenity", "bicycle_parking", A.BIKE, False, 0),
          ("barrier", "bollard", A.BOLLARD, False, 0), ("leisure", "picnic_table", A.PICNIC, True, 0), ("amenity", "post_box", A.POSTBOX, False, 0),
          ("amenity", "clock", A.CLOCK, False, 8), ("tourism", "information", A.INFO, False, 0), ("advertising", "poster_box", A.ADS, True, 0),
          ("advertising", "column", A.ADS, True, 0), ("emergency", "fire_hydrant", A.HYDRANT, False, 0), ("man_made", "street_cabinet", A.CABINET, True, 0),
          ("amenity", "recycling", A.RECYCL, True, 0), ("highway", "traffic_signals", A.LIGHTS, False, 10), ("highway", "street_lamp", A.LAMP, False, 6),
          ("highway", "bus_stop", A.sign("u"), False, 8), ("railway", "tram_stop", A.sign("e"), False, 8)]
pts_all = [(t, p) for t, p, _ in points] + [(t, (sum(x for x, _ in ll) / len(ll), sum(y for _, y in ll) / len(ll))) for t, ll, _ in ways
                                             if t.get("amenity") in ("bench", "fountain", "bicycle_parking", "recycling") or t.get("leisure") == "picnic_table"]
trees = []
for t, (x, y) in pts_all:
    if t.get("natural") == "tree":
        trees.append((t, x, y))
    elif t.get("amenity") == "fountain" or t.get("man_made") == "water_well":
        f = B.fountain()
        if place(f, x, y + 12, True):
            cx, cy = int(x) // T, int(y) // T
            solid[max(cy - 1, 0):cy + 1, max(cx - 1, 0):cx + 2] = True
            count["fontaine"] = count.get("fontaine", 0) + 1
    elif (t.get("tourism") == "artwork" and t.get("artwork_type") in ("statue", "sculpture", "bust")) or t.get("memorial") in ("statue", "bust") \
            or t.get("historic") == "monument":
        if place(B.STATUE, x, y, True):
            count["statue"] = count.get("statue", 0) + 1
    elif t.get("historic") == "memorial" and t.get("memorial") in ("stele", "stone", "war_memorial", "obelisk"):
        place(A.STELE, x, y, True)
    else:
        for k, v, spr, blk, sp in SIMPLE:
            if t.get(k) == v and not (v == "tram_stop" and t.get("public_transport") == "stop_position" and False):
                if place(spr, x, y, blk, sp):
                    count[v] = count.get(v, 0) + 1
                break
for sx, sy in terraces:                                    # terrasses : seulement si la carte indique des tables dehors
    ter = B.terrace()
    if place(ter, sx, sy, True, 12):
        count["terrasse"] = count.get("terrasse", 0) + 1
for t, x, y in sorted(trees, key=lambda q: q[2]):          # arbres : tronc au sol, feuillage au-dessus du joueur
    genus = (t.get("genus") or t.get("species") or "").lower()
    if t.get("leaf_type") == "needleleaved":
        spr = B.T_CONIFER
    elif "platan" in genus:
        spr = B.T_PLANE
    elif "popul" in genus:
        spr = B.T_POPLAR
    elif "prunus" in genus or "magnol" in genus:
        spr = B.T_BLOSSOM
    elif G[min(int(y), H - 1), min(int(x), W - 1)] == LAWN and B.hsh(int(x), int(y), 2) % 2 == 0:
        spr = B.T_OAK
    else:
        spr = B.T_STREET
    if G[min(max(int(y), 0), H - 1), min(max(int(x), 0), W - 1)] not in (LAWN, GRASS, DIRT, SAND):
        put(ground_rgba, A.art(["..kkkkkkkk..", ".kddddddddk.", "kddddddddddk", "kddddddddddk", ".kddddddddk.", "..kkkkkkkk.."], dict(A.P, k=(120, 116, 112), d=(128, 96, 76))),
            int(x) - 6, int(y) - 4)
    if place(spr, x, y, True, spr.height - 9, need_free=False):
        count["arbre"] = count.get("arbre", 0) + 1

shl = Image.new("RGBA", (W, H), (0, 0, 0, 0))               # abris : toit vitré au-dessus du joueur
sdr = ImageDraw.Draw(shl)
for p in shelters:
    sdr.polygon(p, fill=(176, 208, 216, 215), outline=K + (255,))
sa = np.array(shl)
sa[(sa[..., 3] == 215) & ((XXs + YYs) % 6 == 0)] = (224, 240, 240, 230)
top[sa[..., 3] > 0] = sa[sa[..., 3] > 0]

for ll, wid in lattices:                                    # treillis de fer au-dessus du joueur, sans collision
    lm_ = poly_mask(ll, wid)
    iron = lm_ & (((XXs + YYs) % 10 == 0) | ((XXs - YYs) % 10 == 0) | ((XXs + YYs) % 10 == 1) | ((XXs - YYs) % 10 == 1))
    top[iron] = (120, 92, 72, 255)
    top[iron & ((XXs + YYs) % 10 == 1)] = (156, 124, 96, 255)
    rim = lm_ & ~ndimage.binary_erosion(lm_, iterations=3)
    top[rim] = (84, 62, 52, 255)

# ---------------------------------------------------------------- 4. calques, collisions, export
# passages sous les immeubles (porches, arcades) : on y marche, et l'immeuble passe au-dessus du joueur
passage = np.zeros((H, W), bool)
for t, ll, wid in ways:
    hw = t.get("highway")
    if (hw in CARS or hw in WALK) and (t.get("tunnel") == "building_passage" or t.get("covered") in ("yes", "arcade", "colonnade")):
        passage |= line_mask(ll, max(24, int((CARS.get(hw) or WALK[hw]) * PPM)))
foot = F_ALL & ~passage
under_b = (BL[..., 3] > 0) & foot                          # partie d'un bâtiment sur sa propre emprise : sous le joueur
over_b = (BL[..., 3] > 0) & ~foot                          # partie qui dépasse derrière : devant le joueur
ground_rgba[under_b] = BL[under_b]
lab, nlab = ndimage.label(over_b, structure=np.ones((3, 3)))
sizes = ndimage.sum(over_b, lab, range(1, nlab + 1))
objs = ndimage.find_objects(lab)
pieces = []
for i, sl in enumerate(objs):
    if sizes[i] < 60:                                       # miettes : laissées au sol
        m = lab[sl] == i + 1
        ground_rgba[sl][m] = BL[sl][m]
        continue
    crop = BL[sl].copy()
    crop[lab[sl] != i + 1] = 0
    pieces.append((sl[1].start, sl[0].start, Image.fromarray(crop, "RGBA")))

CT = 8                                                     # grille de collision deux fois plus fine que les tuiles : les ruelles restent franchissables
fine = lambda m: m.reshape(CH * T // CT, CT, CW * T // CT, CT).mean((1, 3))
solid_fine = (np.kron(solid, np.ones((T // CT, T // CT), bool)) & ~(fine(passage) > 0.5)) | (fine(foot) > 0.5) | (fine(G == WATER) > 0.5) | (fine(solid_px) > 0.2)
cell = lambda m: m.reshape(CH, T, CW, T).mean((1, 3))
solid |= (cell(foot) > 0.3) | (cell(G == WATER) > 0.5) | (cell(solid_px) > 0.15)

# point d'arrivée : la case libre la plus proche du point demandé (par défaut le centre)
sx, sy = proj(*(float(v) for v in ARGS.spawn.split(","))) if ARGS.spawn else (W / 2, H / 2)
# petites poches fermées (cours intérieures, enclos) : rendues infranchissables, pour qu'on ne puisse ni
# y arriver ni s'y retrouver enfermé. Les grandes zones séparées (deux côtés d'une voie ferrée) restent.
flab, fn = ndimage.label(~solid_fine)
if fn > 1:
    sizes_f = ndimage.sum(~solid_fine, flab, range(1, fn + 1))
    small_f = np.concatenate([[False], sizes_f < max(600, 0.03 * sizes_f.sum())])
    small_f[int(np.argmax(sizes_f)) + 1] = False
    solid_fine |= small_f[flab]
    solid |= solid_fine.reshape(CH, T // CT, CW, T // CT).all((1, 3))
free = ~solid & ~solid_fine.reshape(CH, T // CT, CW, T // CT).any((1, 3))
fl, _n = ndimage.label(free)
if _n:                                                     # on arrive dans une grande zone, jamais dans un recoin
    sizes_z = ndimage.sum(free, fl, range(1, _n + 1))
    big = np.nonzero(sizes_z >= 0.15 * sizes_z.sum())[0] + 1
    arrival = np.isin(fl, big if len(big) else [int(np.argmax(sizes_z)) + 1])
else:
    arrival = free
best = None
for r in range(0, max(CW, CH)):
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if max(abs(dx), abs(dy)) != r:
                continue
            cx, cy = int(sx) // T + dx, int(sy) // T + dy
            if best is None and 1 <= cx < CW - 1 and 1 <= cy < CH - 1 and arrival[cy - 1:cy + 2, cx - 1:cx + 2].all() and not occ[cy - 1:cy + 2, cx - 1:cx + 2].any():
                best = (cx, cy)
    if best:
        break
spawn = best
reach = (fl == fl[spawn[1], spawn[0]])
os.makedirs(OUT, exist_ok=True)
CHUNK = 1024


def save(im, name):
    q = im.convert("RGBA")
    cols = q.getcolors(100000)
    if im.mode == "RGB" and cols and len(cols) <= 256:
        im = im.convert("P", palette=Image.ADAPTIVE, colors=256)
    im.save(os.path.join(OUT, name), optimize=False)


gr = Image.fromarray(ground_rgba[..., :3], "RGB")
tp = Image.fromarray(top, "RGBA")
chunks, tops = [], []
for y in range(0, H, CHUNK):
    for x in range(0, W, CHUNK):
        box = (x, y, min(x + CHUNK, W), min(y + CHUNK, H))
        name = f"ground_{x // CHUNK}_{y // CHUNK}.png"
        save(gr.crop(box).quantize(256, dither=Image.NONE) if True else gr.crop(box), name)
        chunks.append({"key": name[:-4], "x": x, "y": y})
        tc = tp.crop(box)
        if tc.getbbox():
            name = f"top_{x // CHUNK}_{y // CHUNK}.png"
            tc.save(os.path.join(OUT, name))
            tops.append({"key": name[:-4], "x": x, "y": y})

# atlas des morceaux de bâtiments (rangement en étagères)
AW = 2048
pieces.sort(key=lambda p: -p[2].height)
atlases, frames, overs = [], {}, []
cur, cx_, cy_, rowh = Image.new("RGBA", (AW, 4096), (0, 0, 0, 0)), 0, 0, 0
for n, (px_, py_, im) in enumerate(pieces):
    if im.width > AW:
        continue
    if cx_ + im.width > AW:
        cx_, cy_, rowh = 0, cy_ + rowh + 1, 0
    if cy_ + im.height > 4096:
        atlases.append((cur, frames, cy_ + rowh)); cur, frames, cx_, cy_, rowh = Image.new("RGBA", (AW, 4096), (0, 0, 0, 0)), {}, 0, 0, 0
    cur.paste(im, (cx_, cy_))
    frames[f"o{n}"] = {"frame": {"x": cx_, "y": cy_, "w": im.width, "h": im.height}}
    overs.append({"atlas": len(atlases), "frame": f"o{n}", "x": px_, "y": py_, "w": im.width, "h": im.height})
    cx_ += im.width + 1
    rowh = max(rowh, im.height)
atlases.append((cur, frames, cy_ + rowh))
for i, (im, fr, hh) in enumerate(atlases):
    im.crop((0, 0, AW, max(1, hh))).save(os.path.join(OUT, f"over_{i}.png"))
    json.dump({"frames": fr, "meta": {"image": f"over_{i}.png", "size": {"w": AW, "h": max(1, hh)}, "scale": "1"}}, open(os.path.join(OUT, f"over_{i}.json"), "w"))

places = []
for t, ll, wid in ways:
    if t.get("name") and closed(ll) and (t.get("place") == "square" or (t.get("highway") == "pedestrian" and "Place" in t["name"]) or t.get("leisure") in ("park", "garden")):
        places.append({"name": t["name"], "x": int(sum(p[0] for p in ll) / len(ll)), "y": int(sum(p[1] for p in ll) / len(ll))})
meta = {"name": ARGS.name, "bbox": [MINLAT, MINLON, MAXLAT, MAXLON], "width": W, "height": H, "tile": CT, "metersPerTile": CELL_M, "lat": LAT0, "lon": LON0,
        "spawn": {"x": spawn[0] * T + 8, "y": spawn[1] * T + 8},
        "ground": chunks, "top": tops, "overAtlases": len(atlases), "over": overs,
        "collision": ["".join("1" if v else "0" for v in row) for row in solid_fine],
        "places": sorted(places, key=lambda p: p["name"]), "labels": labels, "attribution": "Données : OpenStreetMap et ses contributeurs"}
json.dump(meta, open(os.path.join(OUT, "map.json"), "w"), ensure_ascii=False, separators=(",", ":"))

full = Image.fromarray(ground_rgba, "RGBA")
ov = Image.fromarray(np.where(over_b[..., None], BL, 0).astype(np.uint8), "RGBA")
full.alpha_composite(ov); full.alpha_composite(tp)
full.convert("RGB").save(OUT + "_apercu.png")
print("taille", W, H, "| bâtiments", len(buildings), "| commerces", stats, "| objets", count, "| morceaux", len(overs), "atlas", [a[2] for a in atlases],
      "| cases libres atteignables %.0f%%" % (100 * reach.sum() / free.sum()), "| départ", spawn, "| toit par défaut", DEFAULT_ROOF)
