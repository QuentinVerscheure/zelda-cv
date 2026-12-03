"""Décors intérieurs version metal / sataniste, SANS assombrir.
Palette remplacée couleur par couleur selon la famille de teinte (valeur
conservée), puis pentagrammes au sol + bougies dans les pièces dégagées.
Usage : python make_interiors.py <dossier assets/game> <dossier de sortie>"""
import colorsys
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SRC = sys.argv[1] if len(sys.argv) > 1 else "assets/game"
OUT = sys.argv[2] if len(sys.argv) > 2 else "interieurs"

FILES = ["CV_house_background.png", "Guest_Book_House_1.png", "Guest_Book_House_2.png",
         "Guest_Book_House_3.png", "Link_House_Background.png", "Phone_House_Background.png",
         "Player_House_background.png", "credit_background.png", "port_folio_house_background.png",
         "port_folio_house_background2.png", "port_folio_house_background3.png", "various_house.png",
         "message.png"]


def remap(c, soft=False):
    """Nouvelle couleur selon la famille de teinte ; luminosité conservée.
    soft=True : pièces trop rouges -> brun-rouge poussiéreux, peu saturé."""
    r, g, b = [v / 255 for v in c]
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    hd = h * 360
    if s < 0.12:                          # gris, blancs, noirs : inchangés (panneaux de contenu)
        return c
    if soft:
        if 15 <= hd < 65:                 # orange / ocre -> brun poussiéreux
            h2, s2, v2 = 18, s * 0.38, v * 0.78
        elif hd >= 330 or hd < 15:        # rouges -> bordeaux éteint
            h2, s2, v2 = 350, s * 0.5, v * 0.72
        else:
            h2, s2, v2 = hd, s * 0.5, v * 0.85
        r2, g2, b2 = colorsys.hsv_to_rgb((h2 % 360) / 360, s2, v2)
        return (int(r2 * 255), int(g2 * 255), int(b2 * 255))
    if 65 <= hd < 175:                    # verts, olives -> bordeaux éteint
        h2, s2, v2 = 348, s * 0.62, v * 0.9
    elif 175 <= hd < 265:                 # bleus -> violet ardoise
        h2, s2, v2 = 268, s * 0.5, v * 0.92
    elif 40 <= hd < 65:                   # jaunes, ocres -> os / sépia
        h2, s2, v2 = 32, s * 0.35, v
    elif 15 <= hd < 40:
        if s > 0.6:                       # orange vif -> rouge sang profond
            h2, s2, v2 = 354, s * 0.55, v * 0.68
        else:                             # bois -> acajou
            h2, s2, v2 = 14, s * 0.9, v * 0.92
    elif 265 <= hd < 330:                 # violets, roses -> prune
        h2, s2, v2 = 295, s * 0.6, v * 0.9
    else:                                 # rouges : plus profonds
        h2, s2, v2 = 355, min(1, s * 1.05), v * 0.88
    r2, g2, b2 = colorsys.hsv_to_rgb((h2 % 360) / 360, s2, v2)
    return (int(r2 * 255), int(g2 * 255), int(b2 * 255))


SOFT = {"port_folio_house_background.png", "port_folio_house_background2.png"}


def recolor(img, soft=False):
    a = np.array(img.convert("RGBA"))
    out = a.copy()
    cols = {tuple(c) for c in a[..., :3].reshape(-1, 3)[a[..., 3].reshape(-1) > 0]}
    for c in cols:
        m = np.all(a[..., :3] == c, axis=2) & (a[..., 3] > 0)
        out[m, :3] = remap(c, soft)
    return a, out


def pentagram(out, src, cx, cy, r, col=(210, 18, 30), halo=(110, 10, 20)):
    """Pentagramme inversé tracé au sol, caché par les objets (zones à contour noir)."""
    H, W = out.shape[:2]
    lay = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(lay)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=255)
    ri = r - max(2, r // 8)
    d.ellipse((cx - ri, cy - ri, cx + ri, cy + ri), outline=255)
    pts = [(cx + (ri - 1) * math.cos(math.pi / 2 + k * 2 * math.pi / 5),
            cy + (ri - 1) * math.sin(math.pi / 2 + k * 2 * math.pi / 5)) for k in range(5)]
    d.line([pts[i] for i in (0, 2, 4, 1, 3, 0)], fill=255)
    m = np.array(lay) > 0
    g = ndimage.binary_dilation(m) & ~m
    black = np.all(src[..., :3] == 0, axis=2)
    y0, y1, x0, x1 = max(cy - r - 6, 0), min(cy + r + 7, H), max(cx - r - 6, 0), min(cx + r + 7, W)
    obj = np.zeros_like(black)
    loc = ndimage.binary_closing(black[y0:y1, x0:x1])
    obj[y0:y1, x0:x1] = ndimage.binary_fill_holes(loc) | black[y0:y1, x0:x1]
    m &= ~obj; g &= ~obj
    out[g, :3] = (out[g, :3] * 0.55 + np.array(halo) * 0.45).astype(np.uint8)
    out[m, :3] = col
    return pts, ri


def candle(out, x, y):
    for (dx, dy, c) in ((0, 0, (220, 210, 190)), (1, 0, (170, 160, 140)), (0, 1, (220, 210, 190)),
                        (1, 1, (170, 160, 140)), (0, 2, (200, 190, 170)), (1, 2, (150, 140, 120)),
                        (0, -1, (255, 170, 40)), (1, -1, (255, 100, 20)), (0, -2, (255, 230, 130))):
        if 0 <= y + dy < out.shape[0] and 0 <= x + dx < out.shape[1]:
            out[y + dy, x + dx, :3] = c
            out[y + dy, x + dx, 3] = 255


# pentagrammes par décor : (cx, cy, rayon, bougies ?)
DECOR = {
    "Phone_House_Background.png": [(95, 90, 38, True)],   # centré sur l'icône contact (95, 90)
    "Link_House_Background.png": [(48, 44, 15, False)],
}


# =============================================================================
# Horreur : sang, traînées, empreintes, toiles d'araignée, ossements
# =============================================================================
BLOOD = [(96, 0, 12), (150, 10, 24), (190, 20, 32), (230, 50, 50)]   # sombre -> clair


def ok(out, x, y, white=False):
    H, W = out.shape[:2]
    if not (0 <= x < W and 0 <= y < H) or out[y, x, 3] == 0:
        return False
    r, g, b = [int(v) for v in out[y, x, :3]]
    if r == g == b == 0:
        return False                                   # contours noirs conservés
    if not white and max(r, g, b) > 205 and max(r, g, b) - min(r, g, b) < 30:
        return False                                   # panneaux blancs de contenu
    return True


def put(out, x, y, col, a=1.0, white=False):
    x, y = int(round(x)), int(round(y))
    if ok(out, x, y, white):
        out[y, x, :3] = (out[y, x, :3] * (1 - a) + np.array(col) * a).astype(np.uint8)


def splat(out, cx, cy, r, seed, white=False):
    rng = np.random.default_rng(seed)
    ph = rng.uniform(0, 6.28, 3)
    for y in range(-r * 3, r * 3 + 1):
        for x in range(-r * 3, r * 3 + 1):
            a = math.atan2(y, x)
            rr = r * (0.8 + 0.18 * math.sin(3 * a + ph[0]) + 0.12 * math.sin(5 * a + ph[1]))
            d = math.hypot(x, y * 1.25)
            if d <= rr:
                c = BLOOD[2] if d < rr * 0.55 else BLOOD[1]
                if d > rr - 1:
                    c = BLOOD[0]
                put(out, cx + x, cy + y, c, white=white)
    put(out, cx - r // 3, cy - r // 3, BLOOD[3], white=white)             # reflet
    for _ in range(int(6 + r * 1.5)):                                    # gouttelettes
        a = rng.uniform(0, 6.28); d = rng.uniform(r + 1.5, r * 2.6)
        put(out, cx + d * math.cos(a), cy + d * math.sin(a) * 0.8, BLOOD[1], white=white)
    for _ in range(3):                                                   # projections allongées
        a = rng.uniform(0, 6.28)
        for k in range(int(r * 1.2), int(r * 2.4)):
            if rng.random() < 0.7:
                put(out, cx + k * math.cos(a), cy + k * math.sin(a) * 0.8, BLOOD[1], white=white)


def trail(out, pts, w, seed, white=False):
    """Traînée de corps traîné : bande irrégulière, s'estompe, avec trous."""
    rng = np.random.default_rng(seed)
    L = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
    t = 0
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        n = max(1, int(math.dist(pts[i], pts[i + 1])))
        nx, ny = -(y1 - y0) / n, (x1 - x0) / n
        for k in range(n):
            t += 1
            fade = 1 - 0.6 * t / L
            x, y = x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n
            ww = w * (0.6 + 0.4 * math.sin(t * 0.35 + seed)) * fade
            for o in np.arange(-ww, ww + 0.1, 0.5):
                if rng.random() < 0.85 * fade + 0.1:
                    put(out, x + nx * o, y + ny * o, BLOOD[1] if abs(o) < ww * 0.6 else BLOOD[0],
                        a=0.9 * fade + 0.1, white=white)
            if rng.random() < 0.08:                                      # traces de doigts
                put(out, x + nx * (ww + 1.5), y + ny * (ww + 1.5), BLOOD[0], white=white)


def footprints(out, p0, p1, step=7, white=False):
    (x0, y0), (x1, y1) = p0, p1
    L = math.dist(p0, p1); n = int(L // step)
    ux, uy = (x1 - x0) / L, (y1 - y0) / L
    for i in range(n + 1):
        side = 1.6 if i % 2 else -1.6
        x = x0 + ux * step * i - uy * side; y = y0 + uy * step * i + ux * side
        a = 0.95 - 0.55 * i / max(n, 1)
        for (dx, dy) in ((0, 0), (0, 1), (0, 2), (1, 0), (1, 1), (1, 2), (0, 3)):   # pied
            put(out, x + dx, y + dy, BLOOD[2], a, white)
        put(out, x, y - 2, BLOOD[1], a * 0.9, white)                     # orteils
        put(out, x + 1, y - 2, BLOOD[0], a * 0.9, white)


def handprint(out, x, y, white=False):
    hand = ["k.k.k", "k.k.kk", "kkkkk", "kkkkk", ".kkk."]
    for j, r in enumerate(hand):
        for i, c in enumerate(r):
            if c == "k":
                put(out, x + i, y + j, BLOOD[2] if j > 1 else BLOOD[1], 0.9, white)
    for k in range(1, 4):                                                # coulure
        put(out, x + 2, y + 4 + k, BLOOD[1], 0.8 - 0.2 * k, white)


def cobweb(out, x, y, size, corner="tl"):
    sx = 1 if corner in ("tl", "bl") else -1
    sy = 1 if corner in ("tl", "tr") else -1
    col = (205, 205, 220)
    lay = Image.new("L", (out.shape[1], out.shape[0]), 0)
    d = ImageDraw.Draw(lay)
    angs = [0, 22, 45, 68, 90]
    for a in angs:                                                       # fils rayonnants
        r = math.radians(a)
        d.line([(x, y), (x + sx * size * math.cos(r), y + sy * size * math.sin(r))], fill=255)
    for k in (0.35, 0.65, 0.95):                                         # fils en arcs
        pts = []
        for a in angs:
            r = math.radians(a); rr = size * k * (0.9 if a in (22, 68) else 1.0)
            pts.append((x + sx * rr * math.cos(r), y + sy * rr * math.sin(r)))
        d.line(pts, fill=255)
    m = np.array(lay) > 0
    for yy, xx in zip(*np.nonzero(m)):
        put(out, xx, yy, col, 0.55)


def bones(out, x, y):
    skull = ["..www..", ".wwwww.", "wkwwkww", "wwwkwww", ".wwwww.", "..wkw.."]
    pal = {"w": (226, 218, 196), "k": (30, 20, 20)}
    for j, r in enumerate(skull):
        for i, c in enumerate(r):
            if c != ".":
                out[y + j, x + i, :3] = pal[c]
    for k in range(6):                                                   # os en croix à côté
        put(out, x + 8 + k, y + 2 + k // 2, (226, 218, 196))
        put(out, x + 8 + k, y + 5 - k // 2, (200, 190, 168))
    for (dx, dy) in ((7, 1), (7, 3), (14, 4), (14, 6), (7, 5), (14, 1)):
        put(out, x + dx, y + dy, (226, 218, 196))


# --- Accessoires en pixel art (masque d'os, contour noir calculé automatiquement)
BONE = {"w": (232, 224, 202), "W": (178, 166, 146), "k": (36, 26, 26), "y": (255, 228, 130),
        "o": (255, 140, 40), "c": (214, 204, 184), "C": (150, 140, 122)}

SKULL = [
    ".wwww.",
    "wwwwwW",
    "wkkwkk",
    "wkkwkk",
    "wwwkwW",
    ".wkwk.",
]
SKELETON = [            # couché, tête à gauche
    "......................",
    ".www......w.w.w.......",
    "wwwwW....w.w.w........",
    "wkwkw..wwwwwwwwwwwww..",
    "wwwWwwW..w.w.w...wWww.",
    ".wkw..w...w.w.w..w..ww..w",
    "......w..........w...wwwww",
    ".....ww..........ww.......",
]
BONE_X = [               # deux os croisés
    "w...w",
    ".w.w.",
    "..w..",
    ".w.w.",
    "w...w",
]
BONE_H = ["w....w", "wwwwww", "w....w"]
CANDLES = [
    "y.....",
    "o..y..",
    "c..o.y",
    "c..c.o",
    "C..c.c",
    "c..C.c",
    "CcccCC",
]


PUMPKIN = [
    ".....kk.......",
    ".....kgk......",
    "...kkkgkkkk...",
    "..kOoyOoyoOk..",
    ".kOoyyOoyyoOk.",
    "kOooooOoooooOk",
    "kOokkoOookkoOk",
    "kOokYkOookYkOk",
    "kOoooooOoooOOk",
    "kOkYkYkYkYkOOk",
    ".kOkkkkkkkkOk.",
    "..kOOoooOOOk..",
    "...kkkkkkkk...",
]
BONE.update({"O": (170, 70, 14), "g": (76, 104, 44), "Y": (255, 222, 96)})
# tables de la bibliothèque (salle CV) : surface de 24x9 px à (x, y)
CV_TABLES = [(x, y) for x in (189, 413, 877, 1101) for y in (199, 247, 295, 343, 455, 503, 551, 599)]


def warm_halo(out, fx, fy):
    """Petit halo autour d'une flamme : 2 paliers d'éclaircissement chaud."""
    H, W = out.shape[:2]
    for y in range(fy - 5, fy + 6):
        for x in range(fx - 5, fx + 6):
            if not (0 <= x < W and 0 <= y < H) or out[y, x, 3] == 0:
                continue
            d = math.hypot(x - fx, y - fy)
            if d < 1 or d > 4.6 or tuple(out[y, x, :3]) == (0, 0, 0):
                continue
            k = 0.28 if d <= 2.6 else 0.13
            out[y, x, :3] = (out[y, x, :3] * (1 - k) + np.array((255, 170, 70)) * k).astype(np.uint8)


def table_candle(out, x, y):
    """Bougie posée sur une table (y = base), flamme + halo."""
    warm_halo(out, x, y - 4)
    for dy, c in ((0, "C"), (-1, "c"), (-2, "c")):
        out[y + dy, x, :3] = BONE[c]
    out[y - 3, x, :3] = BONE["o"]
    out[y - 4, x, :3] = BONE["y"]
    out[y, x + 1, :3] = (0, 0, 0)


def table_candles(out, n, seed, skip=()):
    rng = np.random.default_rng(seed)
    free = [t for t in CV_TABLES if t not in skip]
    for i in rng.choice(len(free), n, replace=False):
        tx, ty = free[i]
        for _ in range(rng.integers(1, 4)):
            table_candle(out, int(tx + rng.integers(2, 22)), ty + 7)


def pumpkin_over(out, x, y, w=14, h=14):
    """Efface la pendule (recopie le mur 16 px à gauche) puis pose une citrouille."""
    out[y:y + h, x:x + w] = out[y:y + h, x - 16:x - 16 + w]
    sprite(out, x, y, PUMPKIN, outline=False)


def sprite(out, x, y, art, outline=True):
    H, W = out.shape[:2]
    h, w = len(art), max(len(r) for r in art)
    m = np.zeros((h + 2, w + 2), bool)
    for j, r in enumerate(art):
        for i, c in enumerate(r):
            if c not in ". ":
                m[j + 1, i + 1] = True
    if outline:
        ring = ndimage.binary_dilation(m, structure=np.ones((3, 3))) & ~m
        for j, i in zip(*np.nonzero(ring)):
            yy, xx = y + j - 1, x + i - 1
            if 0 <= yy < H and 0 <= xx < W and out[yy, xx, 3] > 0:
                out[yy, xx, :3] = (0, 0, 0)
    for j, r in enumerate(art):
        for i, c in enumerate(r):
            if c not in ". " and 0 <= y + j < H and 0 <= x + i < W and out[y + j, x + i, 3] > 0:
                out[y + j, x + i, :3] = BONE[c]


def skull_pile(out, x, y, n=6):
    pos = [(0, 10), (6, 10), (12, 10), (3, 5), (9, 5), (6, 0)][:n]
    if n <= 3:                                          # simple rangée : posée à y
        pos = [(dx, 0) for dx, _ in pos]
    for dx, dy in sorted(pos, key=lambda p: p[1]):      # du haut vers le bas : les crânes de devant recouvrent
        sprite(out, x + dx, y + dy, SKULL)


def bones_scatter(out, x, y):
    sprite(out, x, y, BONE_X)
    sprite(out, x + 8, y + 3, BONE_H)
    sprite(out, x + 2, y + 8, BONE_H)


# ce qui est posé dans chaque pièce (coordonnées dans l'image)
HORROR = {
    # pièces avec du sang
    "Phone_House_Background.png": [
        ("footprints", (96, 214), (95, 134)),
        ("splat", 42, 150, 4, 1), ("trail", [(42, 150), (36, 175), (44, 200)], 2.2, 2),
        ("cobweb", 33, 17, 14, "tl"), ("cobweb", 158, 17, 14, "tr"),
        ("bones", 140, 128), ("splat", 150, 60, 3, 3), ("handprint", 20, 72),
    ],
    "Link_House_Background.png": [
        ("splat", 26, 96, 3, 4), ("trail", [(26, 96), (40, 104), (47, 118)], 1.8, 5),
        ("cobweb", 80, 16, 10, "tr"), ("splat", 70, 30, 2, 6),
    ],
    "Player_House_background.png": [
        ("splat", 104, 36, 4, 9, True),
        ("trail", [(100, 50), (100, 90), (40, 100), (40, 150), (90, 172)], 2.2, 10),
        ("splat", 250, 56, 3, 11), ("handprint", 205, 20),
        ("footprints", (208, 228), (150, 184)),
        ("cobweb", 16, 16, 12, "tl"), ("cobweb", 288, 16, 12, "tr"),
        ("bones", 270, 200),
    ],
    # pièces sans sang : crânes, squelettes, os, bougies, toiles
    "CV_house_background.png": [
        ("skulls", 413, 592),                       # pyramide de crânes sur une table
        ("skulls", 192, 600, 3),                    # rangée de 3 crânes posée sur la table voisine
        ("skeleton", 860, 606), ("scatter", 1110, 616),
        ("table_candles", 11, 7, ((413, 599), (189, 599))),
        ("cobweb", 152, 136, 18, "tl"), ("cobweb", 1155, 136, 18, "tr"),
    ],
    "credit_background.png": [
        ("cobweb", 16, 16, 16, "tl"), ("cobweb", 304, 16, 16, "tr"),
        ("skulls", 52, 22), ("skulls", 250, 22), ("skeleton", 40, 120),
        ("scatter", 270, 120), ("candles", 76, 30), ("candles", 238, 30),
    ],
    "port_folio_house_background.png": [
        ("skeleton", 220, 470), ("skulls", 216, 96), ("skulls", 264, 96, 3),
        ("scatter", 250, 760), ("candles", 228, 330), ("candles", 258, 600),
        ("cobweb", 16, 80, 14, "tl"), ("cobweb", 478, 80, 14, "tr"),
    ],
    "port_folio_house_background2.png": [
        ("cobweb", 16, 16, 12, "tl"), ("cobweb", 160, 16, 12, "tr"),
        ("skulls", 20, 96), ("scatter", 140, 100),
    ],
    "Guest_Book_House_1.png": [
        ("cobweb", 32, 16, 12, "tl"), ("cobweb", 144, 16, 12, "tr"),
        ("skulls", 40, 92), ("scatter", 120, 98), ("candles", 140, 30),
    ],
    "Guest_Book_House_2.png": [
        ("cobweb", 30, 17, 10, "tl"), ("cobweb", 178, 17, 10, "tr"),
        ("skulls_flip", 30, 17, 3),
    ],
    "various_house.png": [
        ("cobweb", 16, 16, 14, "tl"), ("cobweb", 384, 16, 14, "tr"),
        ("skulls", 70, 236), ("skeleton", 282, 240), ("candles", 196, 236),
        ("pumpkin", 67, 0), ("pumpkin", 195, 0), ("pumpkin", 323, 0),
    ],
}


def horror(out, f):
    for item in HORROR.get(f, []):
        k, *a = item
        if k == "splat":
            a[2] = int(round(a[2] * 1.5))
            splat(out, *a)
        elif k == "trail":
            trail(out, a[0], a[1] * 1.3, a[2])
        elif k == "footprints":
            footprints(out, a[0], a[1])
        elif k == "cobweb":
            cobweb(out, *a)
        elif k == "bones":
            bones(out, *a)
        elif k == "handprint":
            handprint(out, *a)
        elif k == "skulls":
            skull_pile(out, *a)
        elif k == "skeleton":
            sprite(out, a[0], a[1], SKELETON)
        elif k == "scatter":
            bones_scatter(out, *a)
        elif k == "candles":
            sprite(out, a[0], a[1], CANDLES)
        elif k == "skulls_flip":                     # mur vu « à l'envers » : crânes retournés
            for i in range(a[2]):
                sprite(out, a[0] + 6 * i, a[1], SKULL[::-1])
        elif k == "table_candles":
            table_candles(out, a[0], a[1], a[2])
        elif k == "pumpkin":
            pumpkin_over(out, *a)


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in FILES:
        src, out = recolor(Image.open(os.path.join(SRC, f)), f in SOFT)
        for cx, cy, r, cand in DECOR.get(f, []):
            pts, ri = pentagram(out, src, cx, cy, r)
            if cand:
                for px, py in pts:
                    candle(out, int(cx + (px - cx) * (r + 4) / ri), int(cy + (py - cy) * (r + 4) / ri))
        horror(out, f)
        Image.fromarray(out, "RGBA").save(os.path.join(OUT, f))
    print("ok")


main()
