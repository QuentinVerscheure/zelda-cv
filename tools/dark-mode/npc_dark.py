"""PNJ originaux version nuit / metal (v2), placés exactement dans les cases
(frames) des planches d'origine : même taille de PNG, mêmes rectangles de frame
-> aucun changement de code, animations et hitbox conservées.
Dessins dans npc_art.py.

Usage : python npc_dark.py <dossier assets/game d'origine> <dossier de sortie>
"""
import json
import os
import sys
from PIL import Image
from npc_art import *  # noqa

SRC = sys.argv[1] if len(sys.argv) > 1 else "assets/game"
OUT = sys.argv[2] if len(sys.argv) > 2 else "out"


def compose(w, h, layers):
    """Superpose des calques (ox, oy, art) ; art = liste de lignes ou dict {(x,y): c}."""
    rows = [["."] * w for _ in range(h)]
    for ox, oy, art in layers:
        if isinstance(art, dict):
            for (x, y), c in art.items():
                if 0 <= ox + x < w and 0 <= oy + y < h:
                    rows[oy + y][ox + x] = c
            continue
        for y, r in enumerate(art):
            for x, c in enumerate(r):
                if c != ".":
                    assert ox + x < w and oy + y < h, f"débordement ({ox + x},{oy + y}) dans {w}x{h}"
                    rows[oy + y][ox + x] = c
    return ["".join(r) for r in rows]


def fit(w, h, art):
    return compose(w, h, [(0, 0, art)])


S = {}
S["musician1"] = [
    compose(23, 19, [(1, 0, g5_head), (1, 9, g5_body), (0, 0, g5_guitar), (0, 0, g5_arms_a)]),
    compose(23, 19, [(1, 9, g5_body), (1, 0, g5_head_bang), (0, 0, g5_guitar), (0, 0, g5_arms_b)]),
]
S["musician2"] = [fit(15, 16, c5), fit(15, 16, c5b)]
S["musician3"] = [
    compose(17, 25, [(2, 0, b5_head), (1, 13, b5_body), (0, 0, b5_bass), (0, 0, b5_hands_a)]),
    compose(17, 25, [(2, 1, b5_head), (1, 13, b5_body), (0, 0, b5_bass), (0, 0, b5_hands_b)]),
]
S["artist"] = [
    compose(33, 18, [(0, 0, easel), (20, 0, painter), (20, 0, brush_a)]),
    compose(35, 18, [(0, 0, easel), (22, 0, painter), (22, 0, brush_b)]),
]
_zh = zd_head[:7] + zd_head[8:]
_zb = zd_body[:4] + zd_body[5:]
S["farmer"] = [
    compose(23, 16, [(4, 2, zd_shovel), (8, 8, _zb), (8, 0, _zh), (0, 0, {(7, 11): "k", (8, 11): "z", (7, 12): "k"})]),
    compose(22, 16, [(3, 0, zd_shovel), (7, 8, _zb), (7, 0, _zh), (0, 0, {(6, 9): "k", (7, 9): "z", (6, 10): "k"})]),
]
candle_a = {(14, 6): "y", (14, 7): "o", (13, 8): "k", (14, 8): "w", (15, 8): "k", (13, 9): "k", (14, 9): "W",
            (15, 9): "k", (13, 10): "k", (14, 10): "V", (15, 10): "k", (12, 10): "w", (12, 11): "k"}
candle_b = dict(candle_a); candle_b.update({(14, 6): ".", (13, 6): "y", (14, 7): "y", (13, 7): "o", (14, 5): "."})
S["old_woman"] = [compose(16, 16, [(0, 0, hood), (0, 0, candle_a)]),
                  compose(16, 16, [(0, 0, hood), (0, 0, candle_b)])]
S["young_man"] = [fit(12, 16, zombie), fit(12, 16, zombie_b)]
cdl = {(13, 11): "y", (13, 12): "o", (12, 13): "k", (13, 13): "w", (14, 13): "k", (12, 14): "k", (13, 14): "W",
       (14, 14): "k", (12, 15): "k", (13, 15): "V", (14, 15): "k"}
cdl2 = dict(cdl); cdl2.update({(13, 11): ".", (12, 11): "y", (13, 12): "y", (12, 12): "o"})
S["library_woman"] = {
    "a1": compose(16, 28, [(0, 0, vamp_head), (0, 16, counter), (0, 0, cdl)]),
    "a2": compose(16, 28, [(0, 0, vamp_head), (0, 16, counter), (0, 0, cdl2)]),
    "b1": compose(16, 28, [(0, 0, vamp_read), (0, 16, counter), (0, 0, cdl), (0, 0, book)]),
}
S["Link_House_npc"] = {
    "a1": fit(16, 18, imp), "a2": fit(16, 18, imp_blink),
    "b1": compose(16, 23, [(0, 0, smoke1), (0, 5, imp_angry)]),
    "b2": compose(16, 23, [(0, 0, smoke2), (0, 5, imp_angry)]),
}
S["fairy"] = [
    compose(24, 24, [(5, 15, fs_flame), (1, 3, fs_wing_up), (4, 4, fs_skull)]),
    compose(24, 24, [(5, 16, fs_flame), (0, 4, fs_wing_down), (4, 5, fs_skull), (4, 16, fs_jaw_open)]),
]
S["chick"] = [fit(13, 12, crow_small), fit(13, 12, crow_small_b)]
S["chicken"] = [fit(15, 15, crow), fit(15, 15, crow_peck)]
fl_a = {(13, 1): "k", (12, 2): "k", (13, 2): "y", (14, 2): "k", (12, 3): "k", (13, 3): "o", (14, 3): "k", (13, 4): "r"}
fl_b = {(14, 1): "k", (15, 2): "k", (14, 2): "y", (13, 2): "k", (13, 3): "k", (14, 3): "o", (15, 3): "k", (14, 4): "r"}
S["dog"] = [compose(15, 13, [(0, 1, hound), (0, 0, fl_a)]),
            compose(16, 13, [(1, 1, hound), (0, 0, fl_b)])]


def grid(rows, w, h, name):
    assert len(rows) == h and all(len(r) == w for r in rows), name
    return rows


# =============================================================================
# Placement dans les planches d'origine
# =============================================================================
def frames_of(name):
    d = json.load(open(os.path.join(SRC, name + ".json")))
    fr = d["textures"][0]["frames"]
    return [(f["filename"], f["frame"]) for f in fr]


# PNJ dehors, dans la nuit : couleurs assombries et bleuies, sauf ce qui brille
NIGHT = {"musician1": "yo", "musician2": "yo", "musician3": "yo", "artist": "yo",
         "farmer": "ryo", "old_woman": "ryo", "chick": "r", "chicken": "r", "dog": "ryo"}


def night(col, c, name):
    if name not in NIGHT or c in NIGHT[name] or col == (0, 0, 0):
        return col
    r, g, b = col
    return (int(r * 0.55 + 4), int(g * 0.57 + 5), int(b * 0.68 + 14))


def paint(img, rows, x0, y0, name):
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c == ".":
                continue
            img.putpixel((x0 + x, y0 + y), night(PAL[c], c, name) + (255,))


# --- Halo de lumière autour des flammes (PNJ dehors) : pixels semi-transparents
#     en paliers (pas de dégradé lisse), qui éclaircissent aussi le perso autour.
HALO = {"old_woman": 3.6}
FLAME = {PAL["y"], PAL["o"]}


def halo(img, f, radius):
    import math
    x0, y0, w, h = f["x"], f["y"], f["w"], f["h"]
    px = img.load()
    src = [(x, y) for y in range(h) for x in range(w) if px[x0 + x, y0 + y][:3] in FLAME]
    if not src:
        return
    warm = (255, 150, 60)
    for y in range(h):
        for x in range(w):
            d = min(math.hypot(x - a, y - b) for a, b in src)
            if d == 0 or d > radius:
                continue
            lvl = 2 if d <= radius * 0.5 else 1          # deux paliers seulement
            r, g, b, a = px[x0 + x, y0 + y]
            if a == 0:                                     # autour : lueur transparente
                px[x0 + x, y0 + y] = warm + ((70, 38)[2 - lvl],)
            else:                                          # sur le perso : léger éclaircissement
                k = (0.30, 0.16)[2 - lvl]
                px[x0 + x, y0 + y] = (int(r + (warm[0] - r) * k), int(g + (warm[1] - g) * k),
                                      int(b + (warm[2] - b) * k), a)


def build(name, pick):
    src = Image.open(os.path.join(SRC, name + ".png"))
    img = Image.new("RGBA", src.size, (0, 0, 0, 0))
    done = set()
    for fname, f in frames_of(name):
        key = (f["x"], f["y"])
        if key in done:
            continue
        done.add(key)
        art = pick(fname)
        grid(art, f["w"], f["h"], f"{name}/{fname}")
        paint(img, art, f["x"], f["y"], name)
        if name in HALO:
            halo(img, f, HALO[name])
    os.makedirs(OUT, exist_ok=True)
    img.save(os.path.join(OUT, name + ".png"))
    return img


def two(name):
    return lambda fn: S[name][0 if fn.endswith("0001") else 1]


for n in ["musician1", "musician2", "musician3", "artist", "farmer", "old_woman",
          "young_man", "fairy", "chick", "chicken", "dog"]:
    build(n, two(n))
build("library_woman", lambda fn: S["library_woman"][
    "b1" if fn.startswith("npcAnimation2") else ("a1" if fn.endswith("0001") else "a2")])
build("Link_House_npc", lambda fn: S["Link_House_npc"][
    ("a" if fn.startswith("npcAnimation1") else "b") + ("1" if fn.endswith("0001") else "2")])
print("ok")




