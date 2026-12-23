"""Planche des éléments de la carte du monde réel. Tout est dessiné par ce code (aucune image importée)."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

K = (0, 0, 0)
P = {"k": K, "w": (240, 240, 232), "g": (160, 160, 176), "G": (128, 132, 156), "l": (196, 198, 212),
     "b": (196, 147, 106), "d": (148, 99, 82), "B": (224, 184, 136), "r": (152, 48, 72), "R": (200, 80, 96),
     "y": (248, 200, 72), "e": (64, 124, 92), "E": (40, 88, 72), "f": (96, 160, 128), "s": (64, 104, 144),
     "S": (96, 152, 184), "o": (196, 124, 96), "n": (56, 64, 80), "N": (128, 144, 168), "c": (208, 200, 184),
     "C": (160, 152, 136), "t": (88, 140, 128), "T": (56, 100, 96), "u": (48, 120, 168), "m": (104, 68, 60),
     "v": (96, 104, 128), "V": (72, 76, 96), "h": (200, 208, 208)}
GRASS, TUFT, GRASS_L, LIGHT, SPROUT = (144, 152, 104), (88, 120, 88), (168, 176, 120), (200, 200, 184), (96, 160, 128)
SLATE, SLATE_D, SLATE_L = (96, 104, 128), (72, 76, 96), (128, 136, 160)


def art(rows, pal=P):
    w = max(len(r) for r in rows)
    im = Image.new("RGBA", (w, len(rows)), (0, 0, 0, 0))
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c != ".":
                im.putpixel((x, y), pal[c] + (255,))
    return im


def arr(a):
    return Image.fromarray(a.astype(np.uint8), "RGB").convert("RGBA")


def ground(fn, w=32, h=32):
    yy, xx = np.mgrid[0:h, 0:w]
    a = np.zeros((h, w, 3), np.uint8)
    fn(a, xx, yy)
    return arr(a)


def g_grass(a, x, y):
    a[:] = GRASS
    hh = (x // 16) * 7 + (y // 16) * 13
    lx, ly = x % 16, y % 16
    a[(hh % 3 == 0) & (((lx == 4) & (ly == 9)) | ((lx == 5) & (ly == 10)) | ((lx == 6) & (ly == 9)))] = TUFT
    a[(hh % 3 == 1) & (((lx == 10) & (ly == 4)) | ((lx == 11) & (ly == 5)) | ((lx == 12) & (ly == 4)))] = TUFT
    a[(hh % 3 == 2) & (lx == 8) & (ly == 8)] = (240, 240, 232)


def g_garden(a, x, y):
    a[:] = (136, 152, 100); a[(x + 2 * y) % 6 == 0] = (96, 128, 88); a[(x + 2 * y) % 6 == 3] = GRASS_L


def g_light(a, x, y):
    a[:] = LIGHT
    lx, ly = x % 16, y % 16
    a[((lx == 5) & (ly == 8)) | ((lx == 6) & (ly == 9)) | ((lx == 7) & (ly == 8)) | ((lx == 6) & (ly == 10))] = SPROUT


def g_dirt(a, x, y):
    a[:] = (176, 128, 96)
    a[((x % 8 < 2) & (y % 8 < 2)) | (((x + 4) % 8 < 2) & ((y + 4) % 8 < 2))] = (214, 178, 150)


def g_gravel(a, x, y):
    a[:] = (208, 196, 168)
    a[(x * 7 + y * 13) % 11 == 0] = (176, 160, 132); a[(x * 5 + y * 3) % 17 == 0] = (232, 224, 200)


def g_slab(a, x, y):
    lx, ly = x % 16, y % 16
    a[:] = P["g"]; a[(lx == 1) | (ly == 1)] = P["l"]; a[(lx == 15) | (ly == 15)] = P["G"]; a[(lx == 0) | (ly == 0)] = (116, 120, 146)


def g_sett(a, x, y):
    a[:] = (150, 146, 150)
    a[(y % 4 == 3) | ((x + (y // 4) * 3) % 6 == 0)] = (108, 104, 116); a[(y % 4 == 0) & ((x + (y // 4) * 3) % 6 == 1)] = (184, 180, 184)


def g_asphalt(a, x, y):
    a[:] = (92, 96, 112)
    a[(x * 7 + y * 11) % 13 == 0] = (76, 80, 96); a[(x * 3 + y * 5) % 29 == 0] = (116, 120, 136)


def g_zebra(a, x, y):
    g_asphalt(a, x, y); a[(x % 8 < 4) & (y > 5) & (y < 26)] = (232, 232, 224)


def g_wood(a, x, y):
    a[:] = P["b"]; a[y % 4 == 0] = P["d"]; a[y % 4 == 1] = P["B"]; a[(y % 4 > 1) & ((x + (y // 4) * 5) % 16 == 0)] = P["d"]


def g_water(a, x, y):
    a[:] = P["s"]
    lx, ly = x % 16, y % 16
    a[(ly == 6) & (lx >= 3) & (lx <= 6)] = P["S"]; a[(ly == 5) & ((lx == 2) | (lx == 7))] = P["S"]
    a[(ly == 12) & (lx >= 10) & (lx <= 12)] = P["h"]


def g_quay(a, x, y):
    g_water(a, x, y); t = y < 10
    a[t] = P["G"]; a[t & ((x % 8 == 0) | (y == 5))] = (64, 72, 96); a[y < 3] = P["l"]; a[y == 0] = K; a[y == 10] = (0, 40, 88)
    a[(y == 11) & (x % 4 < 2)] = P["h"]


def g_rails(a, x, y):
    g_slab(a, x, y)
    for c in (10, 21):
        a[(x == c) | (x == c + 1)] = P["V"]; a[x == c - 1] = P["l"]
    a[(y % 6 == 0) & (x > 8) & (x < 24) & (x != 10) & (x != 11) & (x != 21) & (x != 22)] = P["G"]


def blob(size, circles):
    yy, xx = np.mgrid[0:size[1], 0:size[0]]
    m = np.zeros(size[::-1], bool)
    for cx, cy, r in circles:
        m |= (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
    return m, xx, yy


def foliage(m, xx, yy, cx, cy, cols=(P["E"], P["e"], P["f"])):
    out = np.zeros(m.shape + (4,), np.uint8)
    out[m] = cols[0] + (255,)
    d = np.hypot(xx - cx, yy - cy)
    arcs = m & ((d % 5) < 1.3) & (xx < cx + 2) & (yy < cy - 4)
    out[arcs] = cols[2] + (255,)
    out[m & ~arcs & (xx + yy < cx + cy - 14)] = cols[1] + (255,)
    out[m & ~ndimage.binary_erosion(m)] = K + (255,)
    return Image.fromarray(out, "RGBA")


def on(base_size, *layers):
    im = Image.new("RGBA", base_size, (0, 0, 0, 0))
    for layer, pos in layers:
        im.alpha_composite(layer, pos)
    return im


TRUNK = art(["...kkkkkk...", "..kddddmmk..", "..kddddmmk..", "..kddddmmk..", ".kkddddmmkk.", "kbbddddmmbbk", ".kkkkkkkkkk."])
STRUNK = art(["kkkk", "kdmk", "kdmk", "kdmk", "kkkk"])
big = on((32, 34), (TRUNK, (10, 27)), (foliage(*blob((32, 24), [(16, 12, 11), (7, 14, 6), (25, 14, 6), (11, 7, 6), (21, 7, 6), (16, 17, 6)]), 20, 28), (0, 5)))
small = on((16, 21), (STRUNK, (6, 16)), (foliage(*blob((16, 15), [(8, 8, 6), (4, 9, 4), (12, 9, 4), (8, 5, 5)]), 10, 18), (0, 2)))
# conifère : étages triangulaires
cm = np.zeros((26, 16), bool)
for top, half in ((0, 4), (6, 6), (12, 8)):
    for j in range(10):
        wdt = max(1, int(half * (j + 1) / 10))
        cm[top + j, 8 - wdt:8 + wdt] = True
cyy, cxx = np.mgrid[0:26, 0:16]
conifer = on((16, 27), (STRUNK, (6, 22)), (foliage(cm, cxx, cyy, 12, 30, ((32, 72, 64), (48, 100, 80), (80, 136, 104))), (0, 0)))
bush = foliage(*blob((16, 14), [(8, 8, 5), (4, 9, 4), (12, 9, 4), (8, 5, 4)]), 10, 16)
hm, hx, hy = blob((32, 12), [(5, 6, 5), (12, 6, 5), (20, 6, 5), (27, 6, 5)])
hedge = foliage(hm, hx, hy, 30, 14)
fl = ground(g_garden, 32, 16)
for i, (x, y) in enumerate([(3, 3), (9, 9), (15, 4), (21, 10), (27, 5), (6, 12), (24, 2), (13, 12)]):
    fl.alpha_composite(art([".x.", "xyx", ".x."], dict(P, x=[P["R"], P["w"], (176, 120, 200)][i % 3])), (x, y))
ImageDraw.Draw(fl).rectangle([0, 0, 31, 15], outline=P["d"])

BENCH = art(["kkkkkkkkkkkkkk", "kBBBBBBBBBBBBk", "kbbbbbbbbbbbbk", "kkkkkkkkkkkkkk", "kdk........kdk", "kkk........kkk"])
LAMP = art([".kkkk.", "kyyyyk", "kywyyk", "kyyyyk", ".kkkk.", "..kk..", "..lk..", "..lk..", "..lk..", "..lk..", "..lk..", "..lk..", "..lk..", ".kkkk."])
BOLLARD = art([".kk.", "klgk", "kggk", "kgGk", "kkkk"])
BIN = art([".kkkkkk.", "kllllllk", "kkkkkkkk", ".kEeEek.", ".keEeEk.", ".kEeEek.", ".keEeEk.", ".kEeEek.", ".kkkkkk."])
BIKE = art([".kkkk..kkkk.", "kllllkkllllk", "kl..lkkl..lk", "kl..lkkl..lk", "kl..lkkl..lk", "kk..kkkk..kk"])
STATUE = art(["....kkkk....", "...kttttk...", "...kttttk...", "....kttk....", "..kkttttkk..", ".kttttttttk.", ".ktkttttktk.", ".ktkttttktk.",
              "..kkttttkk..", "...kttttk...", "...ktkktk...", "...ktkktk...", ".kkkkkkkkkk.", ".kllllllllk.", ".kggggggggk.", ".kggggggggk.",
              "kkkkkkkkkkkk", "kllllllllllk", "kGGGGGGGGGGk", "kkkkkkkkkkkk"])
STELE = art(["..kkkk..", ".kllllk.", "kllggglk", "klgkkgGk", "klggggGk", "klgkkgGk", "klggggGk", "klgkkgGk", "klggggGk", "kkkkkkkk", "kGGGGGGk", "kkkkkkkk"])
PICNIC = art(["kkkkkkkkkkkkkkkk", "kBBBBBBBBBBBBBBk", "kkkkkkkkkkkkkkkk", "..kk........kk..", "kkkkkkkkkkkkkkkk", "kbbbbbbbbbbbbbbk",
              "kbbbbbbbbbbbbbbk", "kkkkkkkkkkkkkkkk", "kBBBBBBBBBBBBBBk", "kkkkkkkkkkkkkkkk"])
POSTBOX = art([".kkkkkk.", "kyyyyyyk", "kykkkkyk", "kyyyyyyk", "kyyyyyyk", "kyywwyyk", "kyyyyyyk", "kkkkkkkk", "..kggk..", "..kggk..", "..kggk..", ".kkkkkk."])
CLOCK = art(["..kkkk..", ".kwwwwk.", "kwwkwwwk", "kwwkkwwk", "kwwwwwwk", ".kwwwwk.", "..kkkk..", "...kk...", "...lk...", "...lk...", "...lk...",
             "...lk...", "...lk...", "..kkkk.."])
INFO = art(["kkkkkkkkkk", "kuuuuuuuuk", "kuwwwwwwuk", "kuwuuuuwuk", "kuwwwwwwuk", "kuuuuuuuuk", "kkkkkkkkkk", "...kggk...", "...kggk...", "...kggk...", "..kkkkkk.."])
ADS = art([".kkkkkk.", "kGGGGGGk", "kkkkkkkk", "krryywwk", "krryywwk", "kuuwwrrk", "kuuwwrrk", "kyyuurrk", "kyyuurrk", "kwwrryyk", "kwwrryyk",
           "kkkkkkkk", "kGGGGGGk", "kkkkkkkk"])
HYDRANT = art([".kkkk.", "krRRrk", "kkrrkk", "krRrrk", "krwwrk", "krRrrk", "krrrrk", "kkkkkk"])
CABINET = art(["kkkkkkkkkk", "kllllllllk", "kggggkgggk", "kggggkgggk", "kggggkgggk", "kggggkgggk", "kGGGGkGGGk", "kkkkkkkkkk"])
RECYCL = art([".kkkkkkkkkk.", "keeeeeeeeeek", "kekkeeeekkek", "keeeeeeeeeek", "kEEEEEEEEEEk", "kEEEEEEEEEEk", "kEEEwwEEEEEk", "kEEEEEEEEEEk",
              "kEEEEEEEEEEk", "kkkkkkkkkkkk"])
LIGHTS = art(["kkkkkk", "knRRnk", "knRRnk", "knnnnk", "knyynk", "knyynk", "knnnnk", "knffnk", "knffnk", "kkkkkk", "..lk..", "..lk..", "..lk..", "..lk..",
              "..lk..", "..lk..", ".kkkk."])


def sign(c):
    return art(["kkkkkkkk", "kxxxxxxk", "kxwwwwxk", "kxxwwxxk", "kxxwwxxk", "kxxxxxxk", "kkkkkkkk", "...lk...", "...lk...", "...lk...", "...lk...",
                "...lk...", "...lk...", "..kkkk.."], dict(P, x=P[c]))


FENCE = art([".kk....kk....kk.", "kbbkkkkbbkkkkbbk", "kbbBBBBbbBBBBbbk", "kbbkkkkbbkkkkbbk", "kbbk..kbbk..kbbk", "kbbkkkkbbkkkkbbk", "kbbBBBBbbBBBBbbk",
             "kkkkkkkkkkkkkkkk"])
WALL = art(["kkkkkkkkkkkkkkkk", "kllllllllllllllk", "kgggkgggggkggggk", "kkkkkkkkkkkkkkkk", "kgkgggggkgggggkk", "kkkkkkkkkkkkkkkk", "kGGGkGGGGGkGGGGk",
            "kkkkkkkkkkkkkkkk"])
GATE = art(["kk..........kk", "kgkkkkkkkkkkgk", "kgknknknknkngk", "kgknknknknkngk", "kgkkkkkkkkkkgk", "kgknknknknkngk", "kgknknknknkngk", "kgknknknknkngk",
            "kgkkkkkkkkkkgk", "kk..........kk"])
PARASOL = art(["....kkkkkkkk....", "..kkrrwwrrwwkk..", ".krrrwwrrwwrrrk.", "krrrrwwrrwwrrrrk", "krrrrwwrrwwrrrrk", ".krrrwwrrwwrrrk.",
               "..kkrrwwrrwwkk..", "....kkkkkkkk....", ".......kk.......", "..kkk..kk..kkk..", "..kbk.kbbk.kbk..", "..kkk.kkkk.kkk.."])
fy_, fx_ = np.mgrid[0:28, 0:28]
fd = np.hypot(fx_ - 13.5, fy_ - 13.5)
fa = np.zeros((28, 28, 4), np.uint8)
for r, c in ((13.5, K), (12.5, P["l"]), (9.5, K), (8.5, P["s"]), (3, P["h"]), (1.5, P["l"])):
    fa[fd < r] = c + (255,)
fa[(fd < 12.5) & (fd >= 9.5) & (fy_ > 13)] = P["g"] + (255,)
fa[(fd < 8.5) & (fd >= 3) & ((fx_ + 2 * fy_) % 7 == 0)] = P["S"] + (255,)
FOUNTAIN = Image.fromarray(fa, "RGBA")
sh = Image.new("RGBA", (40, 14), (0, 0, 0, 0))
ImageDraw.Draw(sh).rectangle([0, 0, 39, 13], fill=(176, 208, 216, 215), outline=K + (255,))
sa = np.array(sh); sy, sx = np.mgrid[0:14, 0:40]
sa[(sa[..., 3] == 215) & ((sx + sy) % 6 == 0)] = (224, 240, 240, 230)
SHELTER = on((40, 26), (ground(g_slab, 40, 26), (0, 0)), (BENCH, (13, 14)), (Image.fromarray(sa, "RGBA"), (0, 2)))

# ---------------------------------------------------------------- bâtiments
WALLS = {"pierre": ((208, 200, 184), (160, 152, 136)), "brique": ((196, 124, 96), (120, 80, 80)), "granit": ((160, 160, 176), (104, 108, 136))}
ROOFS = {"ardoise": SLATE, "tuile": (184, 112, 88), "zinc": (150, 160, 170), "rouge": (152, 48, 72), "bleu": (48, 120, 168), "vert": (88, 120, 88), "violet": (144, 112, 176)}
GROUND_H, LEVEL_H, ROOF_D = 13, 8, 22


def building(w, levels, roof="ardoise", wall="pierre", ground=None, extra=None):
    """Immeuble vu de trois quarts : toit en haut, une rangée de fenêtres par étage réel, rez-de-chaussée en bas."""
    wh = GROUND_H + LEVEL_H * (levels - 1)
    h = ROOF_D + wh
    a = np.zeros((h, w, 3), np.uint8)
    yy, xx = np.mgrid[0:h, 0:w]
    rc = np.array(ROOFS[roof])
    r = yy < ROOF_D
    edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, ROOF_D - 1 - yy))
    a[r] = rc
    rows = (yy % 6 == 5) | (((xx + (yy // 6) * 4) % 8 == 0) & (yy % 6 > 2))
    a[r & rows] = (rc * 0.84).astype(int)
    a[r & (edge < 5)] = (rc * 0.8).astype(int)
    a[r & (edge == 5)] = (rc * 0.62).astype(int)
    a[r & (edge == 2)] = np.clip(rc * 1.3, 0, 255).astype(int)
    a[r & (yy == ROOF_D // 2) & (edge > 6)] = np.clip(rc * 1.35 + 10, 0, 255).astype(int)
    base, dark = WALLS[wall]
    f = ~r
    d = yy - ROOF_D
    a[f] = base
    if wall == "brique":
        a[f & ((d % 4 == 3) | ((xx + (d // 4) * 4) % 8 == 0))] = dark
    elif wall == "granit":
        a[f & ((d % 5 == 4) | ((xx + (d // 5) * 4) % 8 == 0))] = dark
    else:
        a[f & ((xx * 7 + d * 3) % 23 == 0)] = dark
    a[f & (d < 2)] = dark
    up = f & (d < wh - GROUND_H)
    ld = d % LEVEL_H
    wx = xx % 12
    off = (w % 12) // 2
    wx = (xx - off) % 12
    win = up & (ld >= 2) & (ld <= 6) & (wx >= 3) & (wx <= 8) & (xx > 1) & (xx < w - 2)
    a[win] = P["n"]
    a[win & ((xx + yy) % 5 == 0)] = P["N"]
    a[win & ((ld == 2) | (ld == 6) | (wx == 3) | (wx == 8))] = K
    a[up & (ld == 7) & (wx >= 2) & (wx <= 9)] = dark
    a[f & (d == wh - GROUND_H)] = dark                      # bandeau au-dessus du rez-de-chaussée
    im = arr(a)
    gy = ROOF_D + wh - GROUND_H + 1
    gr = ground or ["porte"] + ["fenetre"] * 9
    x = 2
    for kind in gr:
        piece = PIECES[kind]
        if x + piece.width > w - 1:
            break
        im.alpha_composite(piece, (x, gy + GROUND_H - 1 - piece.height))
        x += piece.width + 2
    dr = ImageDraw.Draw(im)
    dr.rectangle([0, 0, w - 1, h - 1], outline=K)
    dr.line([0, ROOF_D, w - 1, ROOF_D], fill=K)
    for e in extra or []:
        im.alpha_composite(e[0], e[1])
    return im


PIECES = {
    "porte": art(["kkkkkkkk", "kddddddk", "kdbddbdk", "kdbddbdk", "kddddydk", "kdbddbdk", "kdbddbdk", "kdbddbdk", "kddddddk", "kddddddk"]),
    "cochere": art(["...kkkkkk...", "..kddddddk..", ".kddkddkddk.", "kdddkddkdddk", "kdddkddkdddk", "kdddkddkdddk", "kdddkydkdddk", "kdddkddkdddk",
                    "kdddkddkdddk", "kdddkddkdddk"]),
    "fenetre": art(["kkkkkkkk", "knnNkknk", "knNnkknk", "knnnkkNk", "knnnkknk", "kkkkkkkk", "cccccccc"]),
    "vitrine": art(["kkkkkkkkkkkkkkkkkkkk", "krrwwrrwwrrwwrrwwrrk", "krrwwrrwwrrwwrrwwrrk", ".kkkkkkkkkkkkkkkkkk.", ".knnnNnnnnkknnnnNnk.", ".knnNnnnnnkknnnNnnk.",
                    ".knNnnnnnnkknnNnnnk.", ".knnnnnnnnkknnnnnnk.", ".kkkkkkkkkkkkkkkkkk.", ".kddddddddddddddddk."]),
    "resto": art(["kkkkkkkkkkkkkkkkkkkk", "keewweewweewweewweek", "keewweewweewweewweek", ".kkkkkkkkkkkkkkkkkk.", ".kyyyyyykddkyyyyyyk.", ".kyyNyyykddkyyyNyyk.",
                  ".kyyyyyykdykyyyyyyk.", ".kyyyyyykddkyyyyyyk.", ".kkkkkkkkddkkkkkkkk.", ".kddddddkddkddddddk."]),
    "garage": art(["kkkkkkkkkkkkkk", "kllllllllllllk", "kggggggggggggk", "kllllllllllllk", "kggggggggggggk", "kllllllllllllk", "kggggggggggggk", "kllllllllllllk",
                   "kggggggggggggk"]),
}
CHIMNEY = art(["kkkkkk", "kooook", "kommok", "kommok", "kkkkkk"])
SKYLIGHT = art(["kkkkkkk", "knnNnnk", "knNnnnk", "kkkkkkk"])
FLAG = art(["kuuwwrr", "kuuwwrr", "kuuwwrr", "kuuwwrr", "k......", "k......", "k......", "k......"])
FACECLOCK = art(["..kkkk..", ".kwwwwk.", "kwwkwwwk", "kwwkkwwk", "kwwwwwwk", ".kwwwwk.", "..kkkk.."])
CROSS = art(["..kkk..", "..kyk..", "kkkykkk", "kyyyyyk", "kkkykkk", "..kyk..", "..kyk..", "..kyk..", "..kkk.."])


def church():
    w, h = 44, 96
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    nave = building(44, 3, "ardoise", "pierre", ["fenetre"] * 0).crop((0, 0, 44, 22)).resize((44, 44), Image.NEAREST)
    im.alpha_composite(nave, (0, 20))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 64, 43, 95], fill=WALLS["pierre"][0], outline=K)       # façade
    for x in (6, 34):                                                      # vitraux en ogive
        d.rectangle([x, 72, x + 4, 84], fill=P["u"], outline=K); d.point([(x + 2, 71)], fill=K)
        d.point([(x + 1, 75), (x + 3, 79), (x + 2, 82)], fill=P["y"]); d.point([(x + 3, 74), (x + 1, 80)], fill=P["R"])
    d.ellipse([16, 66, 27, 77], fill=P["u"], outline=K)                    # rosace
    d.line([22, 67, 22, 76], fill=K); d.line([17, 72, 26, 72], fill=K); d.point([(19, 69), (24, 74)], fill=P["y"]); d.point([(24, 69), (19, 74)], fill=P["R"])
    d.rectangle([17, 82, 26, 95], fill=P["d"], outline=K); d.line([22, 83, 22, 95], fill=K)   # portail
    d.pieslice([17, 78, 26, 87], 180, 360, fill=P["d"], outline=K)
    d.rectangle([14, 20, 29, 64], fill=WALLS["pierre"][1], outline=K)      # clocher
    d.rectangle([15, 21, 28, 63], fill=WALLS["pierre"][0])
    for y in (30, 46):
        d.rectangle([19, y, 24, y + 9], fill=P["n"], outline=K)
    d.polygon([(13, 20), (30, 20), (22, 4), (21, 4)], fill=SLATE, outline=K)   # flèche
    d.line([(21, 6), (17, 19)], fill=SLATE_L)
    im.alpha_composite(CROSS.crop((0, 0, 7, 7)), (18, 0))
    return im


def townhall():
    im = building(76, 3, "ardoise", "pierre", ["fenetre", "fenetre", "fenetre", "cochere", "fenetre", "fenetre", "fenetre"])
    d = ImageDraw.Draw(im)
    for x in (27, 47):                                                     # colonnes autour de l'entrée
        d.rectangle([x, 23, x + 2, im.height - 2], fill=P["w"], outline=P["C"])
    d.polygon([(24, 22), (52, 22), (38, 10)], fill=WALLS["pierre"][0], outline=K)   # fronton
    im.alpha_composite(FACECLOCK, (34, 13))
    out = Image.new("RGBA", (76, im.height + 12), (0, 0, 0, 0))
    out.alpha_composite(im, (0, 8))
    out.alpha_composite(FLAG, (36, 0)); ImageDraw.Draw(out).line([36, 0, 36, 18], fill=K)
    dd = ImageDraw.Draw(out)                                               # marches
    dd.rectangle([22, out.height - 4, 54, out.height - 1], fill=P["l"], outline=K); dd.line([22, out.height - 2, 54, out.height - 2], fill=P["G"])
    return out


def station():
    im = building(96, 2, "zinc", "pierre", ["fenetre", "fenetre", "cochere", "cochere", "cochere", "fenetre", "fenetre"])
    d = ImageDraw.Draw(im)
    d.rectangle([28, 2, 67, 19], fill=(176, 208, 216), outline=K)            # verrière
    for x in range(32, 67, 5):
        d.line([x, 3, x, 18], fill=P["v"])
    d.line([29, 10, 66, 10], fill=P["v"])
    d.rectangle([34, 23, 61, 29], fill=P["u"], outline=K)                   # panneau
    for x in range(37, 60, 4):
        d.rectangle([x, 25, x + 1, 27], fill=P["w"])
    out = Image.new("RGBA", (96, im.height + 6), (0, 0, 0, 0)); out.alpha_composite(im, (0, 6)); out.alpha_composite(FACECLOCK, (44, 0))
    return out


def with_roof_items(im):
    im = im.copy(); im.alpha_composite(CHIMNEY, (8, 8)); im.alpha_composite(SKYLIGHT, (im.width - 20, 10)); return im


SECTIONS = [
    ("1. Sols (la carte indique le type de voie et souvent le revêtement)", [
        ("Herbe", ground(g_grass)), ("Jardin, parc", ground(g_garden)), ("Sol clair (défaut en ville)", ground(g_light)), ("Allée en terre", ground(g_dirt)),
        ("Gravier", ground(g_gravel)), ("Dalles (piéton)", ground(g_slab)), ("Pavés", ground(g_sett)), ("Bitume (voitures)", ground(g_asphalt)),
        ("Passage piéton", ground(g_zebra)), ("Bois (ponton)", ground(g_wood)), ("Eau", ground(g_water)), ("Quai", ground(g_quay)), ("Rails de tram", ground(g_rails))]),
    ("2. Végétation (chaque arbre est à sa vraie place)", [
        ("Grand arbre (parc)", big), ("Arbre de rue", small), ("Conifère", conifer), ("Buisson", bush), ("Haie", hedge), ("Massif de fleurs", fl)]),
    ("3. Mobilier urbain (posé là où la carte en signale un)", [
        ("Banc", BENCH), ("Lampadaire", LAMP), ("Potelet", BOLLARD), ("Poubelle", BIN), ("Arceaux vélo", BIKE), ("Fontaine", FOUNTAIN),
        ("Statue", STATUE), ("Stèle, mémorial", STELE), ("Table de pique-nique", PICNIC), ("Boîte aux lettres", POSTBOX), ("Horloge", CLOCK),
        ("Plan, information", INFO), ("Colonne d'affichage", ADS), ("Borne incendie", HYDRANT), ("Armoire technique", CABINET),
        ("Conteneur de tri", RECYCL), ("Feu tricolore", LIGHTS), ("Arrêt de tram", sign("e")), ("Arrêt de bus", sign("u")),
        ("Abri (toit vitré)", SHELTER), ("Terrasse de café", PARASOL), ("Clôture", FENCE), ("Mur", WALL), ("Portail", GATE)]),
    ("4. Immeubles : hauteur réelle, une rangée de fenêtres par étage", [
        ("1 niveau, tuile, brique", building(40, 1, "tuile", "brique", ["porte", "fenetre", "garage"])),
        ("3 niveaux, ardoise, pierre", with_roof_items(building(52, 3, "ardoise", "pierre", ["porte", "fenetre", "fenetre", "fenetre"]))),
        ("5 niveaux, commerces au rez-de-chaussée", with_roof_items(building(64, 5, "ardoise", "pierre", ["vitrine", "porte", "resto"]))),
        ("4 niveaux, zinc, granit", building(40, 4, "zinc", "granit", ["cochere", "fenetre", "fenetre"]))]),
    ("5. Pièces de façade et de toit", [
        ("Porte", PIECES["porte"]), ("Porte cochère", PIECES["cochere"]), ("Fenêtre", PIECES["fenetre"]), ("Vitrine (commerce)", PIECES["vitrine"]),
        ("Restaurant, café", PIECES["resto"]), ("Garage", PIECES["garage"]), ("Cheminée", CHIMNEY), ("Lucarne", SKYLIGHT)] +
        [("Toit " + n, arr(np.array(building(28, 1, n).crop((0, 0, 28, 22)).convert("RGB")))) for n in ROOFS]),
    ("6. Bâtiments repères (habillage posé sur l'emprise réelle)", [("Église", church()), ("Mairie", townhall()), ("Gare", station())]),
]

S, PAD, WIDTH = 4, 14, 1180
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 17)
fontb = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)


def wrap(text, maxw):
    words, lines, cur = text.split(), [], ""
    for wd in words:
        if font.getlength((cur + " " + wd).strip()) <= maxw:
            cur = (cur + " " + wd).strip()
        else:
            lines.append(cur); cur = wd
    return lines + [cur]


def layout(draw_to=None):
    y = PAD
    for title, items in SECTIONS:
        if draw_to:
            draw_to[1].text((PAD, y), title, font=fontb, fill=(40, 40, 56))
        y += 38
        x, rowh = PAD, 0
        for label, im in items:
            cw = max(im.width * S, 118)
            lines = wrap(label, cw)
            ch = im.height * S + 6 + 21 * len(lines)
            if x + cw > WIDTH - PAD:
                x, y, rowh = PAD, y + rowh + 16, 0
            if draw_to:
                big_ = im.resize((im.width * S, im.height * S), Image.NEAREST)
                draw_to[0].alpha_composite(big_, (x + (cw - big_.width) // 2, y))
                for i, ln in enumerate(lines):
                    draw_to[1].text((x + (cw - font.getlength(ln)) // 2, y + im.height * S + 6 + 21 * i), ln, font=font, fill=(40, 40, 56))
            x += cw + 18
            rowh = max(rowh, ch)
        y += rowh + 30
    return y


if __name__ == "__main__":
    hgt = layout()
    sheet = Image.new("RGBA", (WIDTH, hgt), (236, 232, 220, 255))
    layout((sheet, ImageDraw.Draw(sheet)))
    sheet.convert("RGB").save("planche_elements.png")
    print(sheet.size)
