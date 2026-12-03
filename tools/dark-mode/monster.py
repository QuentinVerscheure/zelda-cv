"""Serpent de mer en pixel art (version organique), collé dans world_dark.png.
Volume calculé par normales (lumière de la lune, en haut), palette en paliers
avec tramage 2x2, écailles, ventre annelé, nageoires membraneuses, liseré rouge
de la lune de sang. Aucun lissage : chaque pixel a une couleur de palette."""
import math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

# Zone de travail (coordonnées carte)
X0, Y0, X1, Y1 = 100, 790, 530, 1095
w, h = X1 - X0, Y1 - Y0
YY, XX = np.mgrid[0:h, 0:w].astype(float)
BAYER = (np.array([[0, 2], [3, 1]]) / 4 - 0.375)[YY.astype(int) % 2, XX.astype(int) % 2]

SKIN = [(8, 10, 18), (16, 20, 34), (26, 34, 52), (40, 54, 72), (62, 84, 98), (98, 122, 124)]
BELLY = [(26, 14, 18), (52, 30, 30), (84, 54, 44), (120, 88, 64), (156, 124, 90)]
BONE = [(36, 30, 28), (78, 68, 58), (132, 120, 100), (188, 178, 156), (228, 220, 200)]
FIN = [(26, 2, 8), (58, 4, 14), (96, 8, 20), (150, 16, 28), (205, 44, 38)]
RIM, OUT = (168, 22, 30), (0, 0, 0)
MOUTH, GUM, TONGUE = (6, 4, 10), (90, 10, 22), (96, 14, 26)
LIGHT = np.array([-0.25, -0.8, 0.55]); LIGHT /= np.linalg.norm(LIGHT)

canvas = np.zeros((h, w, 4), np.uint8)


def put(mask, color):
    canvas[mask, :3] = color
    canvas[mask, 3] = 255


def M(x, y):
    """coordonnées carte -> canevas"""
    return x - X0, y - Y0


def bezier(pts, step=1.0):
    p = np.array([M(*q) for q in pts], float)
    n = 400
    t = np.linspace(0, 1, n)[:, None]
    c = ((1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1]
         + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3])
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    k = np.interp(np.arange(0, L[-1], step), L, np.arange(n))
    return np.stack([np.interp(k, np.arange(n), c[:, 0]),
                     np.interp(k, np.arange(n), c[:, 1])], 1)


def chain(pts, radii, LX=XX, LY=YY):
    """Union de disques le long d'un chemin : masque, normale, abscisse s, côté v."""
    pts = np.asarray(pts, float); radii = np.asarray(radii, float)
    best = np.full(LX.shape, np.inf); idx = np.zeros(LX.shape, int)
    for a in range(0, len(pts), 40):
        P = pts[a:a + 40]; R = radii[a:a + 40]
        d = np.hypot(LX[..., None] - P[:, 0], LY[..., None] - P[:, 1]) - R
        i = d.argmin(-1); dm = np.take_along_axis(d, i[..., None], -1)[..., 0]
        up = dm < best; best[up] = dm[up]; idx[up] = i[up] + a
    c = pts[idx]; r = radii[idx]
    nx, ny = (LX - c[..., 0]) / r, (LY - c[..., 1]) / r
    t = np.gradient(pts, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    tx, ty = t[idx, 0], t[idx, 1]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))][idx]
    return dict(m=best < 0, nx=nx, ny=ny, v=tx * ny - ty * nx, s=s, r=r)


def tone(f, n, ambient=0.18, dith=0.3, bias=0.0):
    nx, ny = f["nx"], f["ny"]
    nz = np.sqrt(np.clip(1 - nx ** 2 - ny ** 2, 0, 1))
    lum = np.clip(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0, 1)
    val = ambient + (1 - ambient) * lum + bias
    return np.clip(np.floor(val * (n - 1) + 0.5 + BAYER * dith), 0, n - 1).astype(int)


def outline(m):
    return m & ~ndimage.binary_erosion(m)


def draw_mask(fn):
    im = Image.new("L", (w, h), 0); fn(ImageDraw.Draw(im)); return np.array(im) > 0


# --- Eau : rides derrière, écume devant, reflets ------------------------------
def ripple_back(x, y, rx):
    x, y = M(x, y)
    m = draw_mask(lambda d: d.arc((x - rx - 5, y - 4, x + rx + 5, y + 4), 180, 360, fill=255))
    put(m & (BAYER < 0.3), (30, 34, 58))


def ripple_front(x, y, rx):
    x, y = M(x, y)
    for k, col in ((0, (88, 96, 126)), (5, (40, 44, 72)), (11, (26, 30, 52))):
        m = draw_mask(lambda d: d.arc((x - rx - k, y - 2 - k // 3, x + rx + k, y + 3 + k // 3),
                                      0, 180, fill=255))
        put(m & ((XX + k) % (3 + k // 4) != 0), col)
    # écume blanche irrégulière au contact
    rng = np.random.default_rng(int(x * 7 + y))
    for _ in range(rx // 2 + 3):
        px = int(x + rng.integers(-rx - 2, rx + 3)); py = int(y + rng.integers(-1, 2))
        put((XX == px) & (YY == py), (120, 128, 156))


def reflect(m, wl):
    """Reflet sous la ligne d'eau : silhouette inversée, une ligne sur deux."""
    wl = int(wl)
    for y in range(wl + 1, min(wl + 22, h)):
        src = 2 * wl - y
        if src < 0 or y % 2:
            continue
        row = m[src] & (BAYER[y] < 0.4 - (y - wl) / 30) & (canvas[y, :, 3] == 0)
        canvas[y, row, :3] = (6, 6, 14); canvas[y, row, 3] = 255


# --- Nageoire dorsale membraneuse --------------------------------------------
def fin(pts, radii, s0, s1, hmax, period, sweep=0.5, side=-1, seed=1, wl=None):
    var = np.random.default_rng(seed).uniform(0.65, 1.25, 64)
    pts = np.asarray(pts); t = np.gradient(pts, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    nd = np.stack([t[:, 1], -t[:, 0]], 1) * (-side)          # normale dorsale
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    sel = np.nonzero((L >= s0) & (L <= s1))[0]
    edge, base, rays = [], [], []
    for i in sel:
        u = (L[i] - s0) / (s1 - s0)
        env = math.sin(math.pi * min(1, u * 1.15)) ** 0.7     # enveloppe
        fr = ((L[i] - s0) % period) / period
        j = int((L[i] - s0) // period)
        vj = var[j] + (var[j + 1] - var[j]) * fr ** 3
        hh = hmax * env * vj * (1 - 0.55 * math.sin(math.pi * fr) ** 0.7)
        b = pts[i] + nd[i] * radii[i] * 0.6
        e = pts[i] + nd[i] * (radii[i] + hh) - t[i] * hh * sweep
        base.append(tuple(b)); edge.append(tuple(e))
        if fr < 1.0 / period * 1.01 and env > 0.15:
            rays.append((tuple(pts[i] + nd[i] * radii[i] * 0.7), tuple(e)))
    m = draw_mask(lambda d: d.polygon(edge + base[::-1], fill=255))
    if wl is not None:
        m[int(wl - Y0):] = False
    # membrane : plus sombre près du corps, plus claire vers le bord
    dist = ndimage.distance_transform_edt(m)
    k = np.clip(np.floor(2 - dist / 3 + BAYER), 0, 2).astype(int)
    col = np.array(FIN)[[2, 1, 1]][k]
    canvas[m, :3] = col[m]; canvas[m, 3] = 255
    rm = draw_mask(lambda d: [d.line([a, b], fill=255) for a, b in rays])
    put(rm & m, FIN[3])
    tips = draw_mask(lambda d: [d.point(b, fill=255) for a, b in rays])
    put(tips & m, FIN[4])
    put(outline(m), OUT)


# --- Corps en tube -----------------------------------------------------------
def body(pts, r0, r1, wl=None, scales=6, belly=True, taper_pow=1.0):
    pts = np.asarray(pts)
    u = np.linspace(0, 1, len(pts)) ** taper_pow
    radii = r0 + (r1 - r0) * u if np.isscalar(r0) else np.asarray(r0)
    f = chain(pts, radii)
    m = f["m"].copy()
    wl_c = None if wl is None else int(wl - Y0)
    if wl_c is not None:
        m[wl_c:] = False
    k = tone(f, len(SKIN))
    col = np.array(SKIN)[k]
    # écailles en chevrons (rangées décalées), seulement côté dos/flanc
    rr = f["r"]; fv = (f["v"] + 1) / 2
    row = np.floor(fv * rr / 2.5)
    q = f["s"] / scales + 0.5 * (row % 2) - 0.8 * ((fv * rr / 2.5) % 1 - 0.5) ** 2
    line = (q % 1) < 1.3 / scales
    sc = m & line & (k >= 2) & (f["v"] < 0.35)
    col[sc] = np.array(SKIN)[np.maximum(k[sc] - 1, 0)]
    glint = m & ((q % 1) > 1.3 / scales) & ((q % 1) < 2.3 / scales) & (k >= 3) & (f["v"] < 0.0)
    col[glint] = np.array(SKIN)[np.minimum(k[glint] + 1, len(SKIN) - 1)]
    if belly:   # ventre annelé (plaques) sur le côté ventral
        bm = m & (f["v"] > 0.42)
        kb = np.clip(tone(f, len(BELLY), ambient=0.3), 0, len(BELLY) - 1)
        plates = (f["s"] % 4) < 1
        kb = np.where(plates, np.maximum(kb - 1, 0), kb)
        col[bm] = np.array(BELLY)[kb[bm]]
        seam = m & (np.abs(f["v"] - 0.42) < 0.09)
        col[seam] = SKIN[1]
    # liseré rouge de la lune sur les arêtes supérieures
    rim = m & (np.hypot(f["nx"], f["ny"]) > 0.78) & (f["ny"] < -0.5)
    col[rim] = RIM
    canvas[m, :3] = col[m]; canvas[m, 3] = 255
    put(outline(m) & ~(np.roll(outline(m), -1, 0) & False), OUT)
    if wl_c is not None:   # partie immergée devinée sous la surface
        sub = f["m"] & (YY >= wl_c) & (YY < wl_c + 7) & (BAYER < 0.3 - (YY - wl_c) / 14)
        put(sub & (YY % 2 == 0), (18, 22, 40))
    return pts, radii, m


# --- Tête (repère local : x vers l'avant, y vers le bas) ---------------------
def head(hx, hy, ang, sc=1.0):
    hx, hy = M(hx, hy)
    ca, sa = math.cos(ang), math.sin(ang)
    LX = ((XX - hx) * ca + (YY - hy) * sa) / sc
    LY = (-(XX - hx) * sa + (YY - hy) * ca) / sc

    def W(x, y):  # local -> canevas
        return (hx + sc * (x * ca - y * sa), hy + sc * (x * sa + y * ca))

    def world_n(f):
        nx, ny = f["nx"] * ca - f["ny"] * sa, f["nx"] * sa + f["ny"] * ca
        return dict(f, nx=nx, ny=ny)

    def frill(ox, oy, a0, a1, n, L0, var, dark):
        """Collerette épineuse en éventail, posée PAR-DESSUS l'arrière du crâne."""
        rays = []
        for i, a in enumerate(np.linspace(math.radians(a0), math.radians(a1), n)):
            L = L0 + var * math.sin(i * 2.1 + 0.5)
            rays.append((W(ox, oy), W(ox + L * math.cos(a), oy + L * math.sin(a))))
        edge = [r[1] for r in rays]
        m = draw_mask(lambda d: d.polygon([W(ox + 10, oy - 15)] + edge + [W(ox + 6, oy + 12)], fill=255))
        cx, cy = W(ox, oy)
        for (_, b0), (_, b1) in zip(rays, rays[1:]):   # bord festonné entre les rayons
            mid = ((b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2)
            inner = (cx + (mid[0] - cx) * 0.7, cy + (mid[1] - cy) * 0.7)
            m &= ~draw_mask(lambda d: d.polygon([b0, inner, b1, (mid[0] * 2 - inner[0], mid[1] * 2 - inner[1])], fill=255))
        m &= (LX < ox + 10)
        dist = ndimage.distance_transform_edt(m)
        k = np.clip(np.floor(dist / 4 + BAYER), 0, 2).astype(int)
        ramp = np.array(FIN)[[1, 0, 0]] if dark else np.array(FIN)[[2, 1, 1]]
        canvas[m, :3] = ramp[k][m]; canvas[m, 3] = 255
        put(draw_mask(lambda d: [d.line([a, b], fill=255) for a, b in rays]) & m, FIN[2] if dark else FIN[3])
        put(draw_mask(lambda d: [d.point(b, fill=255) for a, b in rays]) & m, FIN[3] if dark else FIN[4])
        put(outline(m), OUT)

    def horn(root, ctrl, r0, bias):
        """Corne annelée plantée sur le crâne (root = point d'attache)."""
        p = np.array([root] + ctrl, float)
        n = 70; t = np.linspace(0, 1, n)[:, None]
        c = ((1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3])
        f = world_n(chain(c, np.linspace(r0, 0.6, n) ** 1.0, LX, LY))
        hm = f["m"]
        kk = tone(f, len(BONE), ambient=0.25, bias=bias)
        kk = np.where((f["s"] % 4.5) < 1, np.maximum(kk - 1, 0), kk)   # anneaux
        canvas[hm, :3] = np.array(BONE)[kk][hm]; canvas[hm, 3] = 255
        put(outline(hm), OUT)

    # corne lointaine (avant le crâne : sa base est cachée par la tête)
    horn((16, -9), [(12, -22), (-2, -30), (-16, -26)], 3.8, -0.35)

    # mâchoire inférieure (ouverte de ~24°)
    ja = math.radians(32); hxj, hyj = 2, 5
    JX = (LX - hxj) * math.cos(ja) + (LY - hyj) * math.sin(ja)
    JY = -(LX - hxj) * math.sin(ja) + (LY - hyj) * math.cos(ja)
    jp = np.array([(-4, 3), (10, 4), (26, 4.5), (40, 4.5), (47, 4)], float)
    jr = np.array([8, 6.5, 5, 4, 3.2])
    jf = chain(np.c_[np.interp(np.linspace(0, 4, 80), range(5), jp[:, 0]),
                     np.interp(np.linspace(0, 4, 80), range(5), jp[:, 1])],
               np.interp(np.linspace(0, 4, 80), range(5), jr), JX, JY)
    jm = jf["m"] & (JY > 1.5)
    # cavité buccale : entre la mâchoire sup. (y local = 6) et le haut de la mâchoire inf.
    # gueule fermée à l'avant : triangle charnière / pointe du museau / pointe de la mâchoire
    tipx = hxj + 46 * math.cos(ja) - 1.5 * math.sin(ja)
    tipy = hyj + 46 * math.sin(ja) + 1.5 * math.cos(ja)
    cav = draw_mask(lambda d: d.polygon([W(1, 4), W(50, 4), W(tipx, tipy)], fill=255))
    # fond de la gueule transparent : on voit l'eau à travers
    canvas[cav, 3] = 0
    tongue = draw_mask(lambda d: d.line([W(8, 10), W(26, 15), W(38, 13), W(44, 17)], fill=255, width=2))
    fork = draw_mask(lambda d: d.line([W(38, 13), W(46, 11)], fill=255))
    put((tongue | fork) & cav, TONGUE)
    jw = world_n(jf)
    kk = tone(jw, len(BELLY), ambient=0.3)
    plates = (jf["s"] % 4) < 1
    kk = np.where(plates & (jf["v"] > 0.2), np.maximum(kk - 1, 0), kk)
    canvas[jm, :3] = np.array(BELLY)[kk][jm]; canvas[jm, 3] = 255
    # dents du bas (pointent vers le haut dans le repère de la mâchoire)
    for i, x in enumerate(range(10, 46, 5)):
        L = 3 + (i % 2) + (3 if i == len(range(10, 46, 5)) - 2 else 0)
        tooth = (JX >= x) & (JX <= x + 1.6) & (JY <= 2) & (JY > 2 - L + (JX - x) * 0.6)
        put(tooth, BONE[3]); put(tooth & (JX > x + 0.9), BONE[2])
    put(outline(jm), OUT)

    # crâne + museau (mâchoire supérieure) coupé par la ligne de la gueule
    sp = np.array([(-6, -1), (6, -2), (18, -1), (32, 1), (44, 2.5), (53, 3)], float)
    sr = np.array([12, 11.5, 9.5, 7.5, 6, 4.5])
    tt = np.linspace(0, 5, 120)
    sf = chain(np.c_[np.interp(tt, range(6), sp[:, 0]), np.interp(tt, range(6), sp[:, 1])],
               np.interp(tt, range(6), sr), LX, LY)
    brow = chain([(12, -8), (20, -8.5)], [5.5, 4.5], LX, LY)
    um = (sf["m"] & (LY < 6 - 0.04 * LX)) | (brow["m"] & ~sf["m"])
    sw = world_n(sf); bw = world_n(brow)
    k1 = tone(sw, len(SKIN)); k2 = tone(bw, len(SKIN), bias=0.1)
    kk = np.where(brow["m"] & ~sf["m"], k2, k1)
    col = np.array(SKIN)[kk]
    # écailles du crâne : petites plaques
    pl = (((LX + 2 * (np.floor(LY / 4) % 2)) % 5) < 1) | ((LY % 4) < 0.8)
    col[pl & (kk >= 2) & (LY < 0)] = np.array(SKIN)[np.maximum(kk - 1, 0)][pl & (kk >= 2) & (LY < 0)]
    # lèvre supérieure claire
    lip = um & (LY > 3 - 0.04 * LX) & (LX > 4)
    col[lip] = BELLY[2]
    nx_, ny_ = sw["nx"], sw["ny"]
    rim = um & (np.hypot(nx_, ny_) > 0.8) & (ny_ < -0.5)
    col[rim] = RIM
    canvas[um, :3] = col[um]; canvas[um, 3] = 255
    # crocs du haut, deux grands à l'avant
    for i, x in enumerate(range(9, 52, 5)):
        big = x in (39, 44)
        L = 9 if big else 3 + (i % 2)
        tooth = (LX >= x) & (LX <= x + (2.2 if big else 1.6)) & (LY >= 5) & (LY < 5 + L - (LX - x) * (1.6 if big else 1.2))
        tooth &= ~um
        put(tooth, BONE[4] if big else BONE[3]); put(tooth & (LX > x + 1.2), BONE[2])
        put(outline(tooth) & big & (LX > x + 1.5), OUT)
    put(outline(um), OUT)
    # naseau
    put((np.abs(LX - 48) < 1.5) & (np.abs(LY + 0.5) < 0.8), OUT)
    put((np.abs(LX - 48.5) < 0.6) & (np.abs(LY + 1.6) < 0.6), RIM)
    # collerette en deux couches, par-dessus l'arrière de la tête et la jonction du cou
    frill(0, 1, 105, 250, 8, 25, 3, dark=True)
    frill(4, 2, 125, 230, 6, 15, 2, dark=False)
    # corne proche, plantée sur le crâne, balayée vers l'arrière puis relevée
    horn((9, -10), [(4, -24), (-12, -32), (-27, -27)], 4.6, 0.0)

    # œil : orbite noire, iris braise, pupille fendue, lueur
    ex, ey = 17, -3
    sock = ((LX - ex) / 5.2) ** 2 + ((LY - ey) / 3.2) ** 2 < 1
    halo = (((LX - ex) / 7.5) ** 2 + ((LY - ey) / 4.8) ** 2 < 1) & ~sock & um & (BAYER < 0.2)
    put(halo, (110, 12, 22))
    put(sock, OUT)
    iris = ((LX - ex) / 4) ** 2 + ((LY - ey) / 2.2) ** 2 < 1
    put(iris, (230, 40, 28))
    put(iris & (LY < ey - 0.3), (255, 150, 60))
    put(iris & (np.abs(LX - ex - 0.5) < 0.6), (40, 0, 4))
    put((np.abs(LX - ex + 2) < 0.6) & (np.abs(LY - ey + 1) < 0.6), (255, 230, 160))
    return W


# =============================================================================
#  Composition (coordonnées carte) — du plus lointain au plus proche
# =============================================================================
WL_TAIL, WL_COIL, WL_NECK = 1004, 1014, 1026

# bout de queue qui jaillit et s'enroule
tail = bezier([(176, 1012), (168, 975), (140, 955), (146, 935)])
curl = bezier([(146, 935), (150, 920), (170, 922), (166, 934)])
tail_all = np.vstack([tail, curl])
ripple_back(176, WL_TAIL, 9)
p, r = tail_all, np.linspace(6.5, 1.2, len(tail_all))
fin(p, r, 6, len(p) * 0.85, 7, 6, sweep=0.6, wl=WL_TAIL)
body(p, 6.5, 1.2, wl=WL_TAIL, scales=4)
ripple_front(176, WL_TAIL, 9)

# anneau du milieu : asymétrique, plus épais au sommet
coil = bezier([(210, 1022), (196, 948), (262, 908), (298, 1022)])
ripple_back(210, WL_COIL, 12); ripple_back(298, WL_COIL, 12)
u = np.linspace(0, 1, len(coil))
radii = 9.5 + 3.5 * np.sin(math.pi * u) ** 1.5 - 1.0 * u
fin(coil, radii, 12, len(coil) - 12, 14, 10, sweep=0.5, seed=3, wl=WL_COIL)
body(coil, radii, None, wl=WL_COIL, scales=5)
ripple_front(210, WL_COIL, 12); ripple_front(298, WL_COIL, 12)

# cou en S qui monte vers la tête (tournée vers l'île)
neck = bezier([(338, 1042), (296, 975), (402, 968), (366, 902)])
neck = np.vstack([neck, bezier([(366, 902), (356, 884), (362, 872), (374, 866)])[1:]])
ripple_back(338, WL_NECK, 18)
u = np.linspace(0, 1, len(neck))
nr = 17.5 - 6.5 * u + 1.5 * np.sin(math.pi * u)
fin(neck, nr, 10, len(neck) - 16, 18, 11, sweep=0.55, seed=7, wl=WL_NECK)
body(neck, nr, None, wl=WL_NECK, scales=6)
ripple_front(338, WL_NECK, 18)

W = head(378, 866, math.radians(16), sc=1.35)

# gouttes qui tombent de la gueule et du cou
for (x, y) in ((440, 916), (441, 925), (443, 940), (318, 992), (306, 1004)):
    put((XX == x - X0) & (YY == y - Y0), (88, 96, 126))

# --- Collage dans la carte ---------------------------------------------------
base = Image.open("world_dark.png").convert("RGBA")
layer = Image.fromarray(canvas, "RGBA")
base.alpha_composite(layer, (X0, Y0))
base.save("world_dark_monstre.png")
layer.save("monstre_seul.png")
print("ok")
