"""Planche 2 : éléments refaits après les retours (toujours 100 % dessinés par le code)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

import assets as A
from assets import P, K, art, arr, on, ground, SLATE, SLATE_D, SLATE_L, WALLS, ROOFS, PIECES

STONE, STONE_D, STONE_L = (208, 200, 184), (160, 152, 136), (232, 226, 210)


def hsh(x, y, s=0):
    return ((x * 73856093) ^ (y * 19349663) ^ (s * 83492791)) & 0x7FFFFFFF


# ---------------------------------------------------------------- sols
def g_light(a, x, y):                                      # sol clair : sable stabilisé
    a[:] = (214, 204, 176)
    h = hsh(x, y, 1)
    a[h % 23 == 0] = (196, 184, 154); a[h % 31 == 1] = (230, 222, 198); a[(hsh(x // 2, y, 2) % 19 == 0) & (x % 2 == 0)] = (202, 190, 160)
    c = hsh(x // 8, y // 8, 3)
    px_, py_ = (c >> 3) % 6 + 1, (c >> 7) % 6 + 1
    peb = (c % 4 == 0) & (x % 8 >= px_) & (x % 8 <= px_ + 1) & (y % 8 == py_)
    a[peb] = (236, 230, 212); a[np.roll(peb, 1, axis=0)] = (170, 158, 132)


def g_dirt(a, x, y):                                       # allée en terre battue
    a[:] = (178, 134, 98)
    h = hsh(x, y, 4)
    a[h % 13 == 0] = (160, 116, 84); a[h % 29 == 1] = (198, 156, 118)
    a[(hsh(x // 3, y, 5) % 17 == 0)] = (166, 122, 88)        # petites traces horizontales
    c = hsh(x // 8, y // 8, 6)
    px_, py_ = (c >> 3) % 5 + 1, (c >> 7) % 5 + 1
    st = (c % 3 == 0) & (x % 8 >= px_) & (x % 8 <= px_ + 1) & (y % 8 >= py_) & (y % 8 <= py_ + 1)
    a[st] = (206, 190, 164); a[st & (y % 8 == py_ + 1)] = (128, 96, 76)


def g_gravel(a, x, y):                                     # gravier : petits cailloux serrés
    h = hsh(x // 2, y // 2, 7) % 9
    tones = np.array([(206, 198, 180), (190, 182, 164), (220, 214, 198), (176, 168, 150), (206, 198, 180), (198, 190, 172), (214, 206, 188), (190, 182, 164), (232, 226, 212)])
    a[:] = tones[h]
    a[(x % 2 == 1) & (y % 2 == 1) & (hsh(x // 2, y // 2, 8) % 3 == 0)] = (150, 142, 126)   # ombre sous le caillou


def g_garden(a, x, y):                                     # jardin, parc : pelouse dense
    a[:] = (112, 152, 92)
    a[(hsh(x // 4, y // 4, 9) % 3 == 0)] = (120, 160, 98)
    c = hsh(x // 4, y // 4, 10)
    bx, by = (c >> 3) % 3, (c >> 6) % 2
    blade = (x % 4 == bx) & (y % 4 >= by) & (y % 4 <= by + 1)
    a[blade & (c % 3 == 0)] = (148, 186, 112); a[blade & (c % 3 == 1)] = (84, 124, 78)
    f = hsh(x // 16, y // 16, 11)
    fx, fy = (f >> 3) % 12 + 2, (f >> 8) % 12 + 2
    fl = (f % 2 == 0) & (np.abs(x % 16 - fx) + np.abs(y % 16 - fy) == 1)
    a[fl] = (240, 240, 232); a[(f % 2 == 0) & (x % 16 == fx) & (y % 16 == fy)] = (248, 200, 72)


# ---------------------------------------------------------------- arbres
def canopy(size, circles, tones, seed=0):
    """Feuillage en volume : chaque touffe est éclairée en haut à gauche, sombre en bas à droite."""
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w]
    score = np.full((h, w), -9.0)
    m = np.zeros((h, w), bool)
    for cx, cy, r in circles:
        ins = (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
        local = ((cx - xx) + (cy - yy) * 1.3) / (2.3 * r)
        score = np.where(ins, np.maximum(score, local), score)
        m |= ins
    score = score * 0.75 + ((w / 2 - xx) + (h / 2 - yy) * 1.4) / (w + h) * 1.1
    score += ((hsh(xx, yy, seed) % 7) - 3) * 0.035
    out = np.zeros((h, w, 4), np.uint8)
    for thr, col in zip((-9, -0.22, 0.08, 0.36), tones):
        out[m & (score > thr)] = col + (255,)
    out[m & ~ndimage.binary_erosion(m)] = K + (255,)
    return Image.fromarray(out, "RGBA")


def tree(size, circles, tones, trunk_h=9, trunk_w=4, seed=0, bark=((148, 99, 82), (104, 68, 60))):
    w, h = size
    im = Image.new("RGBA", (w, h + trunk_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx = w // 2
    d.ellipse([cx - w // 3, h + trunk_h - 5, cx + w // 3, h + trunk_h - 1], fill=(40, 60, 48, 110))          # ombre au sol
    d.rectangle([cx - trunk_w // 2 - 1, h - 6, cx + trunk_w // 2, h + trunk_h - 3], fill=K)
    d.rectangle([cx - trunk_w // 2, h - 6, cx + trunk_w // 2 - 1, h + trunk_h - 4], fill=bark[0])
    d.line([cx + trunk_w // 2 - 1, h - 6, cx + trunk_w // 2 - 1, h + trunk_h - 4], fill=bark[1])
    d.point([(cx - trunk_w // 2 - 2, h + trunk_h - 3), (cx + trunk_w // 2 + 1, h + trunk_h - 3)], fill=K)     # racines
    im.alpha_composite(canopy(size, circles, tones, seed), (0, 0))
    return im


GREEN = ((32, 76, 64), (52, 108, 80), (84, 148, 100), (136, 188, 124))
LIME = ((60, 96, 56), (88, 132, 68), (128, 172, 84), (180, 208, 116))
DARKG = ((24, 60, 60), (36, 84, 72), (56, 112, 88), (96, 148, 112))
PINK = ((120, 64, 96), (176, 96, 128), (224, 144, 168), (248, 204, 212))
T_OAK = tree((34, 28), [(17, 14, 12), (8, 16, 7), (26, 16, 7), (11, 8, 7), (23, 8, 7), (17, 21, 6), (17, 6, 6)], GREEN, 10, 6, 1)
T_STREET = tree((20, 20), [(10, 10, 8), (5, 12, 5), (15, 12, 5), (10, 5, 5)], GREEN, 9, 4, 2)
T_PLANE = tree((30, 22), [(8, 12, 7), (15, 9, 8), (22, 12, 7), (15, 15, 6), (4, 14, 4), (26, 14, 4)], LIME, 12, 4, 3, ((176, 168, 140), (128, 120, 100)))
T_POPLAR = tree((14, 34), [(7, 6, 4), (7, 12, 5), (7, 19, 6), (7, 26, 6)], DARKG, 6, 4, 4)
T_BLOSSOM = tree((22, 18), [(11, 9, 7), (5, 11, 5), (17, 11, 5), (11, 5, 5)], PINK, 9, 4, 5)
cm = np.zeros((30, 20), bool)
for top, half in ((0, 5), (7, 7), (14, 9)):
    for j in range(12):
        wdt = max(1, int(half * (j + 1) / 12))
        cm[min(top + j, 29), 10 - wdt:10 + wdt] = True
cy_, cx_ = np.mgrid[0:30, 0:20]
sc = (10 - cx_) / 14 + ((cy_ % 7) - 3) * -0.09 + ((hsh(cx_, cy_, 6) % 5) - 2) * 0.04
ca = np.zeros((30, 20, 4), np.uint8)
for thr, col in zip((-9, -0.2, 0.1, 0.35), DARKG):
    ca[cm & (sc > thr)] = col + (255,)
ca[cm & ~ndimage.binary_erosion(cm)] = K + (255,)
T_CONIFER = Image.new("RGBA", (20, 36), (0, 0, 0, 0))
dc = ImageDraw.Draw(T_CONIFER)
dc.ellipse([4, 31, 15, 35], fill=(40, 60, 48, 110)); dc.rectangle([7, 26, 12, 33], fill=K); dc.rectangle([8, 26, 11, 32], fill=(148, 99, 82)); dc.line([11, 26, 11, 32], fill=(104, 68, 60))
T_CONIFER.alpha_composite(Image.fromarray(ca, "RGBA"), (0, 0))

# ---------------------------------------------------------------- mobilier refait
def fountain():
    im = Image.new("RGBA", (40, 40), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([1, 22, 38, 39], fill=A.P["G"], outline=K)                    # paroi du bassin (face avant)
    for x in range(5, 36, 6):
        d.line([x, 31, x, 37], fill=(104, 108, 136))
    d.ellipse([1, 15, 38, 33], fill=A.P["l"], outline=K)                    # margelle
    d.ellipse([4, 17, 35, 31], fill=A.P["s"], outline=K)                    # eau
    for x, y in ((9, 22), (27, 21), (13, 27), (24, 28), (30, 25)):
        d.line([x, y, x + 3, y], fill=A.P["S"])
    d.rectangle([17, 10, 22, 26], fill=K); d.rectangle([18, 10, 20, 25], fill=A.P["l"]); d.line([21, 10, 21, 25], fill=A.P["G"])   # colonne
    d.ellipse([15, 24, 24, 28], outline=A.P["h"])                           # remous au pied
    d.ellipse([10, 6, 29, 13], fill=A.P["g"], outline=K)                    # vasque
    d.ellipse([12, 7, 27, 11], fill=A.P["S"])
    d.rectangle([19, 2, 20, 7], fill=A.P["h"]); d.point([(18, 3), (21, 3), (17, 5), (22, 5)], fill=A.P["h"])   # jet
    for sx in (-1, 1):                                                      # eau qui retombe de la vasque
        x0 = 19.5 + sx * 9
        for k in range(10):
            d.point([(int(x0 + sx * k * 0.25), 12 + k)], fill=A.P["h"] if k % 3 else A.P["S"])
    return im


STATUE = art(["......kkkk......", ".....kqttTk.....", ".....kqttTk.....", ".....kttTTk.....", "......kTTk......", "....kkkttkkk....", "...kqtttttTTk...",
              "..kqttttttTTTk..", "..kttkttttkTTk..", "..ktkkqttTkkTk..", "..ktk.kttTk.kTk.", "..kk..kttTk..kk.", "......kttTk.....", ".....kqttTTk....",
              ".....kqtkTTk....", ".....kttkTTk....", ".....kttkTTk....", ".....kttkTTk....", "....kkttkkTkk...", "...kllllllllGk..", "...kkkkkkkkkkk..",
              "....klggggGGk...", "....klgyyyGGk...", "....klggggGGk...", "....klggggGGk...", "...kkkkkkkkkkk..", "..klllllllllGGk.", "..kggggggggGGGk.",
              "..kkkkkkkkkkkkk."], dict(P, q=(136, 188, 168), t=(88, 140, 128), T=(48, 92, 88)))
BIN = art(["..kkkkkk..", ".kffffffk.", "kkkkkkkkkk", ".kfeeeeEk.", ".kfeeeeEk.", ".kkkkkkkk.", ".kfeeeeEk.", ".kfeeeeEk.", ".kfeeeeEk.", ".kfeeeeEk.", ".kkkkkkkk.",
           "..kEEEEk..", "..kkkkkk.."])


def terrace():
    im = Image.new("RGBA", (30, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([5, 27, 24, 31], fill=(60, 60, 60, 90))                       # ombre
    for x0, flip in ((1, 1), (28, -1)):                                     # deux chaises
        d.rectangle([x0 - (0 if flip > 0 else 1), 17, x0 + (1 if flip > 0 else 0), 28], fill=K)
        d.rectangle([min(x0, x0 + flip * 6), 23, max(x0, x0 + flip * 6), 24], fill=A.P["d"], outline=K)
        d.line([x0 + flip * 6, 24, x0 + flip * 6, 28], fill=K)
    d.ellipse([8, 20, 21, 25], fill=A.P["B"], outline=K)                    # table ronde
    d.rectangle([14, 25, 15, 29], fill=K); d.line([11, 29, 18, 29], fill=K)
    d.point([(11, 22), (17, 23)], fill=A.P["w"])                            # tasses
    d.rectangle([14, 8, 15, 21], fill=A.P["v"])                             # mât
    dome = Image.new("RGBA", (30, 32), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dome)
    dd.pieslice([1, 0, 28, 22], 180, 360, fill=A.P["r"], outline=K)
    da = np.array(dome)
    yy, xx = np.mgrid[0:32, 0:30]
    red = (da[..., 0] == A.P["r"][0]) & (da[..., 3] > 0)
    stripe = ((np.abs(xx - 14.5) / np.maximum(1.0, np.sqrt(np.maximum(0.0, 1 - ((yy - 11) / 11.5) ** 2)))) // 3.6) % 2 == 1
    da[red & stripe] = A.P["w"] + (255,)
    da[red & ~stripe & (xx > 16)] = (120, 36, 56, 255)
    im.alpha_composite(Image.fromarray(da, "RGBA"))
    d = ImageDraw.Draw(im)
    for x in range(1, 28, 4):                                               # bord festonné
        d.pieslice([x, 9, x + 4, 13], 0, 180, fill=A.P["r"] if (x // 4) % 2 == 0 else A.P["w"], outline=K)
    d.rectangle([14, 0, 15, 1], fill=A.P["y"], outline=K)
    return im


# ---------------------------------------------------------------- lettres (noms réels sur les enseignes)
GL = {"A": "010101111101101", "B": "110101110101110", "C": "011100100100011", "D": "110101101101110", "E": "111100110100111", "F": "111100110100100",
      "G": "011100101101011", "H": "101101111101101", "I": "111010010010111", "J": "001001001101010", "K": "101101110101101", "L": "100100100100111",
      "M": "101111111101101", "N": "110101101101101", "O": "010101101101010", "P": "110101110100100", "Q": "010101101111011", "R": "110101110101101",
      "S": "011100010001110", "T": "111010010010010", "U": "101101101101111", "V": "101101101101010", "W": "101101111111101", "X": "101101010101101",
      "Y": "101101010010010", "Z": "111001010100111", "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110",
      "4": "101101111001001", "5": "111100110001110", "6": "011100110101010", "7": "111001010010010", "8": "111101111101111", "9": "111101111001110",
      "'": "010010000000000", "-": "000000111000000", " ": "000000000000000"}
PLAIN = str.maketrans("ÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ", "AAAEEEEIIOOUUUC")


def text(s, col=(240, 240, 232)):
    s = "".join(c for c in s.upper().translate(PLAIN) if c in GL)
    im = Image.new("RGBA", (max(1, len(s) * 4 - 1), 5), (0, 0, 0, 0))
    for i, c in enumerate(s):
        for j, bit in enumerate(GL[c]):
            if bit == "1":
                im.putpixel((i * 4 + j % 3, j // 3), col + (255,))
    return im


def signboard(name, width, bg=(56, 64, 80)):
    t = text(name)
    width = t.width + 6
    im = Image.new("RGBA", (width, 9), bg + (255,))
    ImageDraw.Draw(im).rectangle([0, 0, width - 1, 8], outline=K)
    im.alpha_composite(t, ((width - t.width) // 2, 2))
    return im


# ---------------------------------------------------------------- toits à pans
def hip_roof(w, h, rc, rows=True):
    """Toit à quatre pans : chaque pan est éclairé selon son orientation (lumière en haut à gauche)."""
    rc = np.array(rc, float)
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.stack([xx, yy, w - 1 - xx, h - 1 - yy])        # ouest, nord, est, sud
    face = dist.argmin(0)
    dmin = dist.min(0)
    a = (rc[None, None] * np.array([1.18, 1.0, 0.7, 0.86])[face][..., None])
    if rows:
        along = np.where(face % 2 == 1, yy, xx)
        across = np.where(face % 2 == 1, xx, yy)
        tl = (along % 4 == 3) | (((across + (along // 4) * 3) % 6 == 0) & (along % 4 != 0))
        a[tl] *= 0.88
    srt = np.sort(dist, 0)
    a[(srt[1] - srt[0]) <= 0] = rc * 0.55                    # arêtiers
    ridge = (dmin == dmin.max())
    a[ridge] = np.clip(rc * 1.45 + 12, 0, 255)
    a[dmin == 0] = 0
    a[dmin == 1] = np.clip(rc * 1.3 + 10, 0, 255)
    return arr(np.clip(a, 0, 255))


def building2(w, levels, roof="ardoise", wall="pierre", ground=None, names=None, roofd=26):
    base = A.building(w, levels, roof, wall, ground)
    wh = base.height - A.ROOF_D
    im = Image.new("RGBA", (w, roofd + wh), (0, 0, 0, 0))
    im.alpha_composite(hip_roof(w, roofd, ROOFS[roof]), (0, 0))
    im.alpha_composite(base.crop((0, A.ROOF_D, w, base.height)), (0, roofd))
    gy = roofd + wh - A.GROUND_H - 8
    x = 2
    for kind, name in zip(ground or [], names or []):
        pw = PIECES[kind].width
        if name:
            sb = signboard(name, pw)
            im.alpha_composite(sb, (max(1, min(w - sb.width - 1, x + (pw - sb.width) // 2)), gy))
        x += pw + 2
    return im


def lancet(d, x, y, h):                                      # vitrail en ogive
    d.rectangle([x, y + 2, x + 4, y + h], fill=A.P["u"], outline=K)
    d.polygon([(x, y + 2), (x + 2, y), (x + 4, y + 2)], fill=A.P["u"], outline=K)
    d.point([(x + 1, y + 4), (x + 3, y + 8), (x + 2, y + h - 3)], fill=A.P["y"]); d.point([(x + 3, y + 5), (x + 1, y + 9)], fill=A.P["R"])
    d.line([x + 2, y + 3, x + 2, y + h - 1], fill=K)


def church():
    w, h = 60, 124
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for y in range(40, 88, 12):                              # contreforts
        for x in (2, 53):
            d.rectangle([x, y, x + 4, y + 7], fill=STONE, outline=K); d.line([x + 1, y + 1, x + 3, y + 1], fill=STONE_L)
    nave = Image.new("RGBA", (48, 60), (0, 0, 0, 0))         # nef : toit à deux pans, faîtage dans l'axe
    na = np.zeros((60, 48, 3), float); yy, xx = np.mgrid[0:60, 0:48]
    na[:] = np.array(SLATE) * np.where(xx < 24, 1.2, 0.74)[..., None]
    tl = (xx % 4 == 3) | (((yy + (xx // 4) * 3) % 6 == 0) & (xx % 4 != 0))
    na[tl] *= 0.88
    na[(xx == 23) | (xx == 24)] = np.clip(np.array(SLATE) * 1.5 + 12, 0, 255)
    im.alpha_composite(arr(np.clip(na, 0, 255)), (6, 30))
    d.rectangle([6, 30, 53, 89], outline=K)
    d.pieslice([6, 18, 53, 44], 180, 360, fill=SLATE_D, outline=K)           # chevet arrondi
    d.pieslice([10, 22, 49, 42], 180, 270, fill=SLATE_L)
    d.line([29, 19, 29, 31], fill=SLATE_L)
    d.polygon([(6, 123), (6, 96), (29, 80), (30, 80), (53, 96), (53, 123)], fill=STONE, outline=K)      # façade à pignon
    for y in range(100, 122, 6):
        for x in range(8 + (y % 12), 52, 12):
            d.line([x, y, x + 3, y], fill=STONE_D)
    lancet(d, 10, 102, 13); lancet(d, 45, 102, 13)
    d.rectangle([20, 34, 39, 100], fill=K)                   # clocher
    d.rectangle([21, 35, 33, 99], fill=STONE); d.rectangle([34, 35, 38, 99], fill=STONE_D)
    for y in (50, 70, 88):
        d.line([20, y, 39, y], fill=K); d.line([21, y + 1, 38, y + 1], fill=STONE_L)
    for x in (23, 31):                                       # abat-sons
        d.rectangle([x, 38, x + 4, 48], fill=A.P["n"], outline=K); d.polygon([(x, 38), (x + 2, 36), (x + 4, 38)], fill=A.P["n"], outline=K)
        for y in (41, 44, 47):
            d.line([x + 1, y, x + 3, y], fill=A.P["v"])
    d.ellipse([24, 55, 35, 66], fill=A.P["w"], outline=K); d.line([29, 57, 29, 61], fill=K); d.line([29, 61, 32, 62], fill=K)   # horloge
    d.ellipse([23, 73, 36, 86], fill=A.P["u"], outline=K)    # rosace
    d.line([29, 74, 29, 85], fill=K); d.line([24, 79, 35, 79], fill=K); d.line([25, 75, 34, 84], fill=K); d.line([34, 75, 25, 84], fill=K)
    d.point([(27, 76), (32, 82), (26, 81)], fill=A.P["y"]); d.point([(32, 76), (27, 83), (33, 80)], fill=A.P["R"])
    d.polygon([(18, 34), (41, 34), (30, 4), (29, 4)], fill=SLATE_D, outline=K)                        # flèche
    d.polygon([(19, 33), (29, 33), (29, 6)], fill=SLATE_L)
    for y in range(10, 33, 5):
        d.line([29 - (y - 4) * 10 // 29, y, 29 + (y - 4) * 10 // 29, y], fill=SLATE)
    d.line([29, 0, 29, 6], fill=A.P["y"]); d.line([27, 2, 31, 2], fill=A.P["y"])                        # croix
    d.rectangle([22, 104, 37, 123], fill=STONE_D, outline=K)                                          # portail
    d.pieslice([22, 96, 37, 112], 180, 360, fill=STONE_D, outline=K)
    d.rectangle([24, 106, 35, 123], fill=A.P["d"], outline=K); d.pieslice([24, 99, 35, 113], 180, 360, fill=A.P["d"], outline=K)
    d.line([29, 100, 29, 123], fill=K); d.point([(28, 114), (31, 114)], fill=A.P["y"])
    d.rectangle([18, 121, 41, 123], fill=A.P["l"], outline=K)                                         # marches
    return im


def townhall():
    w, roofd = 100, 30
    wall_h = 44
    im = Image.new("RGBA", (w, roofd + wall_h + 12), (0, 0, 0, 0))
    oy = 8
    im.alpha_composite(hip_roof(w, roofd, SLATE), (0, oy))
    d = ImageDraw.Draw(im)
    fy = oy + roofd
    d.rectangle([0, fy, w - 1, fy + wall_h], fill=STONE, outline=K)
    d.rectangle([1, fy + 1, w - 2, fy + 2], fill=STONE_D)                  # corniche
    d.line([1, fy + 21, w - 2, fy + 21], fill=STONE_D); d.line([1, fy + 22, w - 2, fy + 22], fill=STONE_L)
    for x in (4, 16, 28, 66, 78, 90):                       # travées : fenêtre haute à l'étage, fenêtre cintrée en bas
        d.rectangle([x, fy + 6, x + 6, fy + 17], fill=A.P["n"], outline=K); d.line([x + 3, fy + 7, x + 3, fy + 16], fill=K); d.line([x + 1, fy + 11, x + 5, fy + 11], fill=K)
        d.point([(x + 1, fy + 8), (x + 5, fy + 14)], fill=A.P["N"]); d.line([x - 1, fy + 18, x + 7, fy + 18], fill=STONE_L)
        d.rectangle([x, fy + 29, x + 6, fy + 40], fill=A.P["n"], outline=K); d.pieslice([x, fy + 25, x + 6, fy + 33], 180, 360, fill=A.P["n"], outline=K)
        d.line([x + 3, fy + 27, x + 3, fy + 39], fill=K); d.point([(x + 1, fy + 31), (x + 5, fy + 36)], fill=A.P["N"])
    for x in (3, 13) + (25,) + (62,) + (74, 87):            # dormants entre travées (chaînes de pierre)
        pass
    ax0, ax1 = 38, 61                                       # avant-corps central
    d.rectangle([ax0, fy - 12, ax1, fy + wall_h], fill=STONE_L, outline=K)
    d.pieslice([ax0, fy - 22, ax1, fy - 2], 180, 360, fill=STONE_L, outline=K)   # fronton cintré avec l'horloge
    d.line([ax0 + 1, fy - 12, ax1 - 1, fy - 12], fill=STONE_D)
    d.ellipse([45, fy - 20, 54, fy - 11], fill=A.P["w"], outline=K); d.line([49, fy - 18, 49, fy - 15], fill=K); d.line([49, fy - 15, 52, fy - 14], fill=K)
    for x in (ax0 + 2, ax1 - 4):                            # pilastres
        d.rectangle([x, fy - 8, x + 2, fy + wall_h - 1], fill=A.P["w"], outline=STONE_D)
    im.alpha_composite(signboard("MAIRIE", 18, (72, 76, 96)), (35, fy - 9))
    d.rectangle([44, fy + 3, 55, fy + 17], fill=A.P["n"], outline=K); d.line([49, fy + 4, 49, fy + 16], fill=K)   # porte-fenêtre du balcon
    d.rectangle([41, fy + 16, 58, fy + 20], fill=A.P["v"], outline=K)       # balcon
    for x in range(43, 58, 2):
        d.line([x, fy + 17, x, fy + 19], fill=K)
    for sx, x0 in ((-1, 43), (1, 56)):                      # deux drapeaux tricolores
        d.line([x0, fy + 16, x0 + sx * 5, fy + 5], fill=K)
        for i, c in enumerate((A.P["u"], A.P["w"], A.P["R"]) if sx > 0 else (A.P["R"], A.P["w"], A.P["u"])):
            xx0 = x0 + sx * 5 + (i * 2 if sx > 0 else -(5 - i * 2))
            d.rectangle([xx0, fy + 5, xx0 + 1, fy + 9], fill=c)
    d.rectangle([44, fy + 28, 55, fy + wall_h], fill=A.P["d"], outline=K); d.pieslice([44, fy + 23, 55, fy + 33], 180, 360, fill=A.P["d"], outline=K)   # porte
    d.line([49, fy + 24, 49, fy + wall_h], fill=K); d.point([(48, fy + 36), (51, fy + 36)], fill=A.P["y"])
    for k in range(3):                                      # perron
        d.rectangle([36 - k * 2, fy + wall_h + 1 + k * 3, 63 + k * 2, fy + wall_h + 3 + k * 3], fill=A.P["l"], outline=K)
        d.line([37 - k * 2, fy + wall_h + 3 + k * 3 - 1, 62 + k * 2, fy + wall_h + 3 + k * 3 - 1], fill=A.P["G"])
    for x in (14, 80):                                      # lucarnes sur le pan sud du toit
        d.rectangle([x, fy - 10, x + 7, fy - 3], fill=STONE, outline=K); d.rectangle([x + 2, fy - 8, x + 5, fy - 4], fill=A.P["n"])
        d.polygon([(x - 1, fy - 10), (x + 8, fy - 10), (x + 4, fy - 14), (x + 3, fy - 14)], fill=SLATE_D, outline=K)
    return im


if __name__ == "__main__":
    b_names = building2(92, 4, "ardoise", "pierre", ["fenetre", "resto", "porte", "fenetre", "vitrine", "fenetre"], [None, "LA PERLE", None, None, "LIBRAIRIE", None])
    b_brick = building2(56, 2, "tuile", "brique", ["porte", "fenetre", "vitrine"], [None, None, "FLEURS"])
    roofs = [("Toit " + n + " à pans", hip_roof(44, 26, ROOFS[n])) for n in ("ardoise", "tuile", "zinc")]

    A.SECTIONS = [
        ("1. Sols refaits", [("Sol clair (sable stabilisé)", ground(g_light, 48, 48)), ("Allée en terre", ground(g_dirt, 48, 48)), ("Gravier", ground(g_gravel, 48, 48)),
                             ("Jardin, parc (pelouse)", ground(g_garden, 48, 48))]),
        ("2. Arbres : essais (le choix se ferait selon l'espèce indiquée)", [("Grand feuillu", T_OAK), ("Arbre de rue", T_STREET), ("Platane", T_PLANE), ("Peuplier", T_POPLAR),
                                                                            ("Conifère", T_CONIFER), ("Arbre en fleurs", T_BLOSSOM)]),
        ("3. Mobilier refait", [("Fontaine (vue de trois quarts)", fountain()), ("Statue", STATUE), ("Poubelle", BIN), ("Terrasse : parasol, table, chaises", terrace())]),
        ("4. Toits à pans, noms réels sur les enseignes", roofs + [("4 niveaux, café et commerce nommés", b_names), ("2 niveaux, brique", b_brick)]),
        ("5. Bâtiments repères refaits", [("Église", church()), ("Mairie", townhall())]),
    ]
    hgt = A.layout()
    sheet = Image.new("RGBA", (A.WIDTH, hgt), (236, 232, 220, 255))
    A.layout((sheet, ImageDraw.Draw(sheet)))
    sheet.convert("RGB").save("planche_v2.png")
    print(sheet.size)
