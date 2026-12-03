"""Version nuit / metal de world.png : palette remplacée couleur par couleur,
puis éléments pixel art ajoutés (pentagrammes, lune, croix, bougies, étoiles,
tags 666, fenêtres allumées avec halo au sol)."""
import math
import random
import numpy as np
from scipy import ndimage
from PIL import Image, ImageDraw

random.seed(666)
src = np.array(Image.open("src.png").convert("RGBA"))
H, W = src.shape[:2]
HORIZON = 478  # au-dessus : ciel ; en dessous : mer + île

# --- 1. Palette de nuit (35 couleurs d'origine) ---------------------------
PAL = {
    (64, 104, 144): (12, 14, 30),      # mer
    (96, 152, 184): (14, 10, 24),      # ciel (l'eau de l'île est traitée à part)
    (200, 200, 184): (62, 56, 66),     # chemins clairs / pierre
    (144, 152, 104): (30, 38, 32),     # herbe
    (176, 128, 96): (62, 36, 34),      # terre / falaises
    (0, 0, 0): (0, 0, 0),
    (120, 80, 80): (40, 22, 28),       # falaises sombres
    (200, 208, 208): (44, 46, 72),     # reflets (vagues, nuages)
    (160, 160, 176): (50, 48, 62),     # pierre grise
    (40, 88, 72): (10, 22, 20),        # arbres sombres
    (88, 120, 88): (20, 32, 26),
    (96, 160, 128): (28, 48, 38),      # arbres clairs
    (64, 72, 96): (22, 22, 34),
    (196, 147, 106): (68, 40, 32),     # bois du bateau
    (148, 99, 82): (46, 26, 26),
    (152, 48, 72): (150, 8, 22),       # rouge (toit CV, tapis) -> rouge sang
    (48, 120, 168): (24, 28, 58),      # toits bleus
    (248, 248, 184): (255, 110, 30),   # points lumineux -> fenêtres / flammes
    (144, 112, 176): (52, 26, 66),     # toit violet
    (0, 40, 88): (4, 6, 20),
    (160, 104, 152): (70, 24, 56),
    (200, 200, 192): (64, 60, 70),
    (80, 32, 48): (60, 0, 10),
    (64, 64, 120): (22, 18, 44),
    (184, 144, 80): (100, 46, 14),
    (56, 64, 80): (18, 18, 28),
    (128, 144, 168): (42, 44, 60),
    (184, 160, 128): (64, 50, 46),
    (195, 195, 195): (70, 68, 76),
    (248, 88, 224): (220, 16, 30),     # fleurs / taches de l'œuf -> rouge vif
    (192, 192, 176): (60, 56, 62),
    (176, 152, 112): (60, 46, 38),
    (168, 232, 152): (200, 30, 20),
    (216, 200, 216): (78, 70, 84),
    (184, 112, 88): (96, 26, 22),
}
out = np.zeros_like(src)
out[..., 3] = 255
rgb = src[..., :3]
for old, new in PAL.items():
    m = np.all(rgb == old, axis=2)
    out[m, :3] = new

# --- 2. Eau de l'île (rivière, cascades) -> sang -------------------------
river = np.all(rgb == (96, 152, 184), axis=2)
river[:HORIZON] = False
out[river, :3] = (112, 6, 16)
# reflets clairs proches de la rivière -> rouge clair
hl = np.all(rgb == (200, 208, 208), axis=2)
near = np.zeros_like(river)
ys, xs = np.nonzero(river)
for dy in range(-3, 4):
    for dx in range(-3, 4):
        yy = np.clip(ys + dy, 0, H - 1); xx = np.clip(xs + dx, 0, W - 1)
        near[yy, xx] = True
out[hl & near, :3] = (190, 30, 36)
sea_light = np.all(rgb == (48, 120, 168), axis=2) & near
out[sea_light, :3] = (150, 14, 24)

# --- 3. Ciel : dégradé de nuit + étoiles ----------------------------------
sky = np.all(rgb == (96, 152, 184), axis=2)
sky[HORIZON:] = False
for y in range(HORIZON):
    t = y / HORIZON
    band = int(t * 6) / 6  # dégradé par paliers (style pixel art)
    c = (int(6 + 22 * band), int(4 + 4 * band), int(14 + 14 * band))
    out[y][sky[y]] = (*c, 255)
for _ in range(420):
    x, y = random.randrange(W), random.randrange(HORIZON - 40)
    if sky[y, x]:
        out[y, x, :3] = random.choice([(150, 150, 170), (90, 90, 110), (200, 190, 210)])
        if random.random() < 0.08:  # quelques étoiles en croix
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if sky[y + dy, x + dx]:
                    out[y + dy, x + dx, :3] = (70, 70, 90)
# nuages -> montagnes lointaines sombres
clouds = np.all(rgb == (200, 208, 208), axis=2); clouds[HORIZON:] = False
out[clouds, :3] = (30, 18, 34)

# bateau et ponton : les reflets ne sont pas des lumières
hl2 = np.all(rgb == (248, 248, 184), axis=2)
box = np.zeros_like(hl2); box[820:1095, 1190:1315] = True
out[hl2 & box, :3] = (104, 60, 36)

img = Image.fromarray(out, "RGBA")
d = ImageDraw.Draw(img)


# --- 4. Outils pixel art ---------------------------------------------------
def glow_mask(mask_img, radius):
    m = np.array(mask_img) > 0
    g = np.zeros_like(m)
    ys, xs = np.nonzero(m)
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx * dx + dy * dy <= radius * radius:
                g[np.clip(ys + dy, 0, H - 1), np.clip(xs + dx, 0, W - 1)] = True
    return m, g & ~m


BLACK = np.all(rgb == (0, 0, 0), axis=2)
JOINT = np.all(rgb == (64, 72, 96), axis=2)   # joints des pavés


def objects_near(cx, cy, r):
    """Masque des objets (statues, arbres, rochers...) autour du point :
    tout ce qui est enfermé par un contour noir dans la zone."""
    pad = r + 6
    y0, y1 = max(cy - pad, 0), min(cy + pad, H)
    x0, x1 = max(cx - pad, 0), min(cx + pad, W)
    local = ndimage.binary_closing(BLACK[y0:y1, x0:x1], iterations=1)
    filled = ndimage.binary_fill_holes(local)
    full = np.zeros((H, W), bool)
    full[y0:y1, x0:x1] = filled | BLACK[y0:y1, x0:x1]
    return full


def pentagram(cx, cy, r, col=(220, 16, 26), halo=(70, 0, 8), width=1,
              candles=False, inverted=True, ground=True):
    layer = Image.new("L", (W, H), 0)
    ld = ImageDraw.Draw(layer)
    ld.ellipse((cx - r, cy - r, cx + r, cy + r), outline=255, width=width)
    ri = r - max(3, r // 8)
    if r >= 24:
        ld.ellipse((cx - ri, cy - ri, cx + ri, cy + ri), outline=255, width=1)
    rs = ri - 1 if r >= 24 else r
    a0 = math.pi / 2 if inverted else -math.pi / 2  # pointe en bas = inversé
    pts = [(cx + rs * math.cos(a0 + k * 2 * math.pi / 5),
            cy + rs * math.sin(a0 + k * 2 * math.pi / 5)) for k in range(5)]
    order = [0, 2, 4, 1, 3, 0]
    ld.line([pts[i] for i in order], fill=255, width=width)
    m, g = glow_mask(layer, 2 if r >= 30 else 1)
    arr = np.array(img)
    if ground:  # tracé au sol : masqué par les objets, joints visibles
        obj = objects_near(cx, cy, r)
        m &= ~obj; g &= ~obj
        dark = tuple(int(v * 0.55) for v in col)
        arr[g, :3] = (arr[g, :3] * 0.4 + np.array(halo) * 0.6).astype(np.uint8)
        arr[m & ~JOINT, :3] = col
        arr[m & JOINT, :3] = dark
    else:
        arr[g, :3] = (arr[g, :3] * 0.4 + np.array(halo) * 0.6).astype(np.uint8)
        arr[m, :3] = col
    img.paste(Image.fromarray(arr, "RGBA"))
    if candles:
        for (px, py) in pts:
            ox = cx + (px - cx) * (r + 6) / rs
            oy = cy + (py - cy) * (r + 6) / rs
            candle(int(ox), int(oy))


def candle(x, y):
    dd = ImageDraw.Draw(img)
    dd.rectangle((x, y, x + 1, y + 3), fill=(200, 190, 170))   # cire
    dd.point((x, y - 1), fill=(255, 170, 40))                  # flamme
    dd.point((x + 1, y - 1), fill=(255, 90, 20))
    dd.point((x, y - 2), fill=(255, 220, 120))


def inverted_cross(x, y, h=9, col=(170, 12, 24)):
    dd = ImageDraw.Draw(img)
    dd.rectangle((x, y, x + 1, y + h), fill=col)
    dd.rectangle((x - 2, y + h - 3, x + 3, y + h - 2), fill=col)


# --- 5. Lune de sang avec pentagramme -------------------------------------
mx, my, mr = 290, 170, 64
d.ellipse((mx - mr - 6, my - mr - 6, mx + mr + 6, my + mr + 6), fill=(46, 6, 14))
d.ellipse((mx - mr - 3, my - mr - 3, mx + mr + 3, my + mr + 3), fill=(80, 8, 18))
d.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=(150, 20, 28))
for _ in range(30):  # cratères
    a, rr = random.uniform(0, 2 * math.pi), random.uniform(0, mr - 10)
    cx_, cy_ = int(mx + rr * math.cos(a)), int(my + rr * math.sin(a))
    s = random.choice([2, 3, 4])
    d.ellipse((cx_ - s, cy_ - s, cx_ + s, cy_ + s), fill=(122, 14, 22))
pentagram(mx, my, mr - 8, col=(30, 0, 6), halo=(110, 10, 20), width=2, ground=False)

# --- 6. Pentagrammes sur l'île et la mer ----------------------------------
pentagram(960, 790, 38, candles=True)          # place à la statue
pentagram(960, 1036, 34, candles=True)         # place au tapis rouge
pentagram(1055, 482, 15, col=(255, 30, 40), ground=False)    # sur l'œuf du sommet
pentagram(720, 1132, 11)                       # plage
pentagram(1040, 1132, 11)
pentagram(870, 545, 18)                        # plateau rocheux

# --- 7. Croix inversées (falaises) ----------------------------------------
for x, y in [(745, 610), (1180, 690), (1150, 1120)]:
    inverted_cross(x, y)

# --- 8. Tags 666 sur les murs ---------------------------------------------
GLYPH_BIG = ["..###.", ".##...", "##....", "####..", "##.##.", "##..##", ".##.##", "..###."]
GLYPH_SMALL = ["111", "100", "111", "101", "111"]


def tag(x, y, text, big=False, col=(205, 18, 30), shadow=(64, 0, 10), drips=()):
    """Tag à la bombe : lettres penchées, ombre portée, coulures."""
    g = GLYPH_BIG if big else [r.replace("1", "#").replace("0", ".") for r in GLYPH_SMALL]
    gw, gh = len(g[0]), len(g)
    px = set()
    for i, _ in enumerate(text):
        for r, row in enumerate(g):
            sl = (gh - 1 - r) // 3 if big else (1 if r < 2 else 0)   # inclinaison
            for c, ch in enumerate(row):
                if ch == "#":
                    px.add((x + i * (gw + 1) + c + sl, y + r))
    arr = np.array(img)
    for (a, b) in px:
        if (a + 1, b + 1) not in px:
            arr[b + 1, a + 1, :3] = shadow
    for (a, b) in px:
        arr[b, a, :3] = col
    for (dx, ln) in drips:   # coulures sous la dernière ligne
        bx = x + dx; by = max(b for a, b in px if a == bx) + 1 if any(a == bx for a, b in px) else y + gh
        for k in range(ln):
            arr[by + k, bx, :3] = col if k < ln - 1 else shadow
    img.paste(Image.fromarray(arr, "RGBA"))


tag(818, 1006, "666", big=True, drips=((3, 3), (9, 2), (17, 4)))   # mur du Livre d'or
tag(779, 1022, "666", drips=((1, 2),))                            # pilier du Livre d'or
# sous une fenêtre de quelques maisons (le crépi sous l'appui)
for wx, wy in ((1101, 801), (973, 929), (1133, 1041)):
    tag(wx - 3, wy + 4, "666", col=(190, 16, 28), drips=((4, 1),))


# --- 9. Fenêtres allumées + halo de lumière projeté au sol -----------------
def find_windows():
    """Vitres = bloc noir 6x4 encadré (montants non noirs, appui non noir)."""
    from numpy.lib.stride_tricks import sliding_window_view
    blk = sliding_window_view(BLACK, (4, 6)).all((2, 3))
    found = []
    for y, x in zip(*np.nonzero(blk)):
        if y < 1 or x < 1 or y + 5 >= H or x + 7 >= W:
            continue
        if BLACK[y:y + 4, x - 1].any() or BLACK[y:y + 4, x + 6].any():
            continue
        if BLACK[y + 4, x:x + 6].any() or not BLACK[y - 1, x:x + 6].all():
            continue
        found.append((int(x), int(y)))
    return found


WARM = np.array((255, 140, 50))
BAY = np.array([[0, 2], [3, 1]]) / 4 - 0.375


def light_window(x, y, length=14):
    arr = np.array(img).astype(float)
    # vitre : haut plus sombre, foyer clair en bas au centre, croisillon
    arr[y:y + 4, x:x + 6, :3] = (255, 160, 60)
    arr[y, x:x + 6, :3] = (196, 84, 28)
    arr[y + 2:y + 4, x + 1:x + 5, :3] = (255, 214, 120)
    arr[y:y + 4, x + 2, :3] = (110, 40, 16)
    arr[y + 1, x:x + 6, :3] = (110, 40, 16)
    arr[y + 4, x:x + 6, :3] = (170, 92, 48)           # appui éclairé
    # sol : première ligne entièrement noire sous la fenêtre = pied du mur
    yy = y + 5
    while yy < H - 1 and not BLACK[yy, x - 2:x + 8].all():
        yy += 1
    g0 = yy + 1
    cx = x + 2.5
    for d in range(length):
        row = g0 + d
        half = 4 + d * 0.45
        for xx in range(int(cx - half - 1), int(cx + half + 2)):
            f = (1 - d / length) ** 1.2 * max(0, 1 - (abs(xx + 0.5 - cx) / half) ** 2)
            lvl = int(np.clip(math.floor(f * 3 + 0.5 + BAY[row % 2, xx % 2]), 0, 3))
            if lvl == 0 or BLACK[row, xx]:
                continue
            a = (0, 0.2, 0.34, 0.5)[lvl]
            arr[row, xx, :3] = arr[row, xx, :3] * (1 - a) + WARM * a
    img.paste(Image.fromarray(arr.astype(np.uint8), "RGBA"))


for wx, wy in find_windows():
    light_window(wx, wy)

img.save("world_dark.png")
print("ok", img.size)
