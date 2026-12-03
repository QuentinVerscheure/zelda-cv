"""Dessins ASCII des PNJ (v2, plus détaillés). Une lettre = une couleur de PAL.
Chaque frame est complétée à droite par du transparent jusqu'à la largeur du cadre."""

PAL = {
    "k": (0, 0, 0),
    # tissu / cuir noir (foncé -> clair)
    "K": (34, 30, 44), "D": (60, 54, 74), "L": (96, 88, 114), "l": (146, 138, 166),
    # jean
    "U": (28, 34, 62), "u": (48, 60, 102), "i": (86, 102, 150),
    # peau pâle (clair -> ombre)
    "a": (244, 212, 182), "s": (214, 170, 140), "S": (164, 116, 96), "q": (104, 66, 60),
    # blanc cassé / os
    "w": (240, 234, 226), "W": (190, 184, 186), "V": (128, 122, 136),
    # zombie
    "x": (184, 202, 148), "z": (136, 162, 108), "Z": (88, 114, 78), "Y": (54, 74, 54),
    # rouges
    "e": (248, 90, 66), "r": (198, 28, 38), "R": (112, 10, 24),
    # métal
    "h": (228, 230, 238), "g": (170, 172, 186), "G": (102, 104, 118),
    # bois
    "n": (172, 122, 78), "b": (124, 82, 50), "B": (72, 46, 32),
    # violet
    "v": (152, 102, 182), "p": (102, 54, 126), "P": (58, 28, 76),
    # lueurs
    "y": (255, 232, 142), "o": (255, 148, 46),
    # vert sombre (mousse, tissu)
    "m": (72, 98, 70), "M": (42, 60, 46),
    # rouille, cuivre
    "c": (140, 80, 48), "C": (86, 46, 30),
}

ART = {}

# =============================================================================
# musician1 : guitariste metal de trois-quarts (vers la droite), cheveux longs,
# veste en cuir, guitare en V. 23x19. Frame 2 : headbang + main qui gratte.
# =============================================================================
m1 = [
    ".....kkkkkk",
    "....kKDLLDKk",
    "...kKDLllLDKk",
    "...kKKDLLDKKKk",
    "..kKKKKkkaasKk",
    "..kKKKKaakaskk",
    "..kKKKKasaSsk",
    "..kKKKKkSssqk......kk",
    "..kKKKKKkqqkk.....kghk",
    ".kKKDKKKkkDDLk...kghk",
    "kKDLDDKDDLLDDLk.kbnk",
    "kKDLDDDDDLDDDLkasnk",
    "kKDDDDDDDDDDDkbnk",
    "kKDkkkkkkkkDkbnk",
    "ksakreeerrrrrnk",
    ".kkrrRrrkkrrRRk",
    "..krRrkuiukrRk",
    "...kRkkUkUkkRk",
    "....k.kkkkk.k",
]
m1b = [""] + m1[:7] + ["..kKKKKkSssqk......kk", ".kKKDKKKkqqkk.....kghk", ".kKKDKKKkkDDLk...kghk"][1:] + m1[10:]
m1b = m1b[:19]
m1b[13] = "kKDkkkkskkkDkbnk"
m1b[14] = "kkskreeasrrrrnk"
ART["musician1"] = [m1, m1b]

# =============================================================================
# musician2 : chanteur de trois-quarts (vers la gauche), crâne rasé tatoué,
# bouc, débardeur noir, micro à la bouche, autre bras le long du corps. 15x16
# =============================================================================
m2 = [
    ".....kkkk",
    "....kKDLKk",
    "...kkKKKKkk",
    "..kaasSqSSSk",
    ".kaakasSqSSk",
    ".kaaassSSSk",
    "kgkqqqSSSk",
    "kGkkqqqSk",
    ".ksakKqqkKk",
    ".kssKDDLDKk",
    "..kKDLDDDKSk",
    "..kKDDDDDKsk",
    "..kKKKKKKKqk",
    "..kuuUuuUkk",
    "..kuikUuik",
    "..kkk.kkkk",
]
m2b = list(m2)
m2b[1] = "...kKDLKk"
m2b[2] = "..kkKKKKKkk"
m2b[6] = "kgkqRRSSSk"
m2b[7] = "kGkkqRRSk"
ART["musician2"] = [m2, m2b]

# =============================================================================
# musician3 : bassiste grand et maigre, cheveux en pointes, basse tenue
# verticalement (manche au-dessus de l'épaule). 17x25. Frame 2 : tête qui bat.
# =============================================================================
m3 = [
    "..........kk",
    ".........kGgk",
    ".........kghk",
    "..........kbk",
    "..k.k.....kbk",
    ".kRkRk.k..knk",
    ".kRrRkRk..kbk",
    "..kRrrRrk.knk",
    ".kRrrrrRk.kbk",
    ".kRrkaasSk.knk",
    "..kRaakasSkbk",
    "..kRsaassSknk",
    "...kSsSqqkkbk",
    "....kqSqk.knk",
    "..kKDkkkDkkbk",
    ".kKDLDDDLDkask",
    "kKDDLDDDDDkbk",
    "kDDDDDDkrrrrk",
    "kDkDDDkrreerrRk",
    "kDkKKkkrrrgrrRk",
    "kskuuukRrrrrRk",
    ".kkuiukkRRRRk",
    "..kuuukuuk",
    "..kUUk.kUUk",
    "..kkkk.kkkk",
]
m3b = [m3[0], m3[1], m3[2], m3[3], "...........kbk"] + [
    ".k.k......knk",
    "kRkRk.k...kbk",
    "kRrRkRk...knk",
    ".kRrrRrk..kbk",
    "kRrrrrRk..knk",
    "kRrkaasSk.kbk",
    ".kRaakasSknk",
    ".kRsaassSkbk",
    "..kSsSqqkknk",
] + m3[14:]
m3b = m3b[:4] + m3b[5:]
ART["musician3"] = [m3, m3b[:25]]

# =============================================================================
# artist : chevalet (toile : lune de sang au-dessus d'une colline) + peintre
# en long manteau, de profil vers le chevalet, pinceau levé. 33x18 et 35x18
# =============================================================================
easel = [
    "....kkkkkkkkkkkk",
    "...kBnnnnnnnnnnBk",
    "...knRRRRRRRRRRnk",
    "...knRRRkkkRRRRnk",
    "...knRRkreekRRRnk",
    "...knRRkrrekRRRnk",
    "...knRRRkkkRRRRnk",
    "...knRRRRRRRRRRnk",
    "...knMMMRRRRRMMnk",
    "...knMMMMMMMMMMnk",
    "...kBnnnnnnnnnnBk",
    "....kkbkkkbkkkbk",
    "....kbk..kbk..kbk",
    "...kbk...kbk...kbk",
    "...kbk...kbk...kbk",
    "..kbk....kbk....kbk",
    "..kbk....kbk....kbk",
    ".kkk.....kkk.....kk",
]
painter = [  # tourné vers la gauche
    "....kkkkk",
    "...kKKKKKk",
    "..kKKKKKKKk",
    ".kkkkkkkkkkk",
    "..kaasSDDKk",
    ".kaakasSDDk",
    ".kaaassSDDk",
    "..kSsSqkDKk",
    "...kqqkDDKk",
    "..kKDDDLDDKk",
    ".kKDLDDDLDDKk",
    ".kKDLDDDDLDKk",
    ".kKDDDDDDDDKk",
    ".kKDDkDDDDDKk",
    ".kKDDkDDDDDKk",
    ".kKKKkKKKKKKk",
    "..kBBk.kBBBk",
    "..kkkk.kkkkk",
]
brush_a = {(-1, 9): "k", (0, 9): "s", (-1, 8): "b", (-2, 7): "b", (-3, 6): "b", (-4, 5): "r", (-4, 4): "k"}
brush_b = {(-1, 10): "k", (0, 10): "s", (-1, 9): "b", (-2, 9): "b", (-3, 8): "b", (-4, 8): "b", (-5, 7): "r", (-5, 6): "k"}

# =============================================================================
# farmer : fossoyeur bossu, chapeau à large bord, pelle plantée à côté.
# 23x16 et 22x16. Frame 2 : il soulève la pelle.
# =============================================================================
digger = [
    "....kkkkkkk",
    "...kBbbnbbBk",
    "..kBbbnnbbbBk",
    "kkBbbbbbbbbbBkk",
    "kBBBBBBBBBBBBBk",
    ".kkkkkkkkkkkkk",
    "...kzxzzZZYk",
    "..kxzkzzZZYk",
    "..kxzrzzZYk",
    "...kzzZZYk",
    "..kMMkkkMMk",
    ".kMmmMMMmmMk",
    ".kzMmMMMMmzk",
    ".kZkMmmMMkZk",
    "..kBBkkBBk",
    "..kkk..kkk",
]
shovel = [
    ".kk",
    "kbBk",
    ".kbk",
    ".kbk",
    ".kbk",
    ".kbk",
    ".kbk",
    ".kbk",
    "kGgGk",
    "kghgGk",
    "kghgGk",
    "kgggGk",
    ".kGGk",
    "..kk",
]

# =============================================================================
# old_woman : silhouette encapuchonnée, masque blanc, bougie (conservée, + détaillée)
# =============================================================================
hood = [
    ".....kkkkk",
    "...kkPpvvPkk",
    "..kPPpvvvpPPk",
    "..kPpppppppPk",
    ".kPpPkkkkkPpPk",
    ".kPpkwwwwWkpPk",
    ".kPpkwkwkWkpPk",
    ".kPpkwrwrVkpPk",
    ".kPpkwwkWVkpPk",
    ".kPPpkWVVkpPPk",
    "kPPPppkkkppPPPk",
    "kPpPPpppppPPpPk",
    "kPpPPPpppPPPpPk",
    "kPPpPPPPPPPpPPk",
    ".kPPPPPPPPPPPk",
    "..kkkkkkkkkkk",
]

# =============================================================================
# young_man : zombie (conservé, + détaillé) : tête de trois-quarts, chemise
# déchirée, bras le long du corps, un œil rouge. 12x16
# =============================================================================
zombie = [
    "..kkkkkk",
    ".kYZYZZYk",
    "kZxxzzZZYk",
    "kxxzzzzZZk",
    "kxkkzzrRZk",
    "kxzzzzZZZk",
    ".kzZkkZZYk",
    ".kZwkwkZk",
    "..kZZZZk",
    ".kumuumuk",
    "kzkuuiuukzk",
    "kzkuuuuUkZk",
    "kZkuUuuUkYk",
    ".kkUUkUUkk",
    "..kBBkBBk",
    "..kkk.kkk",
]
zombie_b = [
    "..kkkkkk",
    ".kYZYZZYk",
    "kZxxzzZZYk",
    "kxxzzzzZZk",
    "kxkkzzrRZk",
    "kxzzzzZZZk",
    ".kzZkkZZYk",
    ".kZkwkwZk",
    "..kZZZZk",
    ".kumuumuk",
    "kzkuuiuukzk",
    "kZkuuuuUkzk",
    "kYkuUuuUkZk",
    ".kkUUkUUkk",
    "..kBBkBBk",
    "..kkk.kkk",
]

# =============================================================================
# library_woman : bibliothécaire vampire de trois-quarts derrière son comptoir,
# chignon, col haut, bougie et livres. 16x28. anim2 : elle lit.
# =============================================================================
vamp_head = [
    "......kkk",
    ".....kKDKk",
    "....kKDLDKk",
    "...kkKKDKKkk",
    "..kKKKKKKKKKk",
    "..kKKwwwkKKKk",
    "..kKwkkwkkKKk",
    "..kKwrwwrWVKk",
    "..kKwwwwWWVKk",
    "..kKkwWWVVKKk",
    "...kKkRWVkKk",
    "..kRRkkkkkRRk",
    ".kRrRRrrrRRrRk",
    ".kRrRkRRRkRrRk",
    "kKRRRkrrrkRRRKk",
    "kKKRRRkrkRRRKKk",
]
vamp_read = vamp_head[:5] + [
    "..kKKwwwkKKKk",
    "..kKwwwwwWKKk",
    "..kKwkkwkkVKk",
    "..kKwwwwWWVKk",
    "..kKkwWWVVKKk",
    "...kKkkkkkKk",
] + vamp_head[11:]
counter = [
    "kkkkkkkkkkkkkkkk",
    "knnnnnnnnnnnnnnk",
    "kbbbbbbbbbbbbbbk",
    "kkkkkkkkkkkkkkkk",
    "kBkrRkkgkkGkBBBk",
    "kBkrRkGgkkGkbnbk",
    "kBkRRkGGkkkkBbBk",
    "kBkkkkkkkBBBBBBk",
    "kbbbbbbbbbbbbbbk",
    "kBkBBkBBBBBkBBBk",
    "kBBBBBBBBBBBBBBk",
    "kkkkkkkkkkkkkkkk",
]
candle_desk = {(12, 14): "y", (12, 15): "o", (12, 16): "w", (12, 17): "W", (11, 16): "k", (13, 16): "k",
               (11, 17): "k", (13, 17): "k"}
book = {(3, 14): "k", (4, 14): "k", (5, 14): "k", (6, 14): "k", (7, 14): "k", (8, 14): "k", (9, 14): "k", (10, 14): "k",
        (3, 15): "k", (4, 15): "w", (5, 15): "W", (6, 15): "w", (7, 15): "k", (8, 15): "w", (9, 15): "W", (10, 15): "k"}

# =============================================================================
# Link_House_npc : petit démon (conservé, + détaillé) 16x18 ; avec fumée 16x23
# =============================================================================
imp = [
    ".k............k",
    "kek..........kek",
    "kRek.kkkkkk.keRk",
    ".kRekrrrrrrkeRk",
    "..kRrreeerrrRk",
    ".krreeeerrrrRRk",
    ".kreekkrrrkkRRk",
    ".krekykrrrkykRk",
    ".krrkkkrrrkkkRk",
    ".kRrrrrrrrrrRRk",
    "..kRrkwkkkwkRk",
    "...kRRkkkkRRk",
    "..kKKkRRRRkKKk",
    ".kKDDKKKKKKDDKk",
    ".krkDLDDDDLDkrk",
    "..kkKDDkkDDKkk",
    "...kKKk..kKKk",
    "...kkk....kkk",
]
imp_blink = list(imp)
imp_blink[6] = ".kreerrrrrrrRRk"
imp_blink[7] = ".krekkkrrrkkkRk"
imp_blink[8] = ".krrrrrrrrrrRRk"
imp_angry = list(imp)
imp_angry[6] = ".krekkrrrrkkRRk"
imp_angry[7] = ".krrkyrrrrykRRk"
imp_angry[10] = "..kRrkkkkkkkRk"
smoke1 = [
    "....k......kk",
    "...kLk....kLlk",
    "....k....kLDDLk",
    ".kk......kDDDDk",
    "klDk......kDDk",
]
smoke2 = [
    "...kk......k",
    "..kLlk....kLk",
    ".kLDDLk....k",
    ".kDDDDk......kk",
    "..kDDk......klDk",
]

# =============================================================================
# fairy : crâne ailé entouré d'une flamme, ailes de chauve-souris. 24x24
# =============================================================================
skull = [
    "........kkkkkk",
    ".......kwwwwwWk",
    "......kwwwwwwWVk",
    "......kwkkwkkWVk",
    "......kwkrwkrkVk",
    "......kWkkWkkVVk",
    ".......kWWkWWVk",
    "........kwkwkk",
    "........kkkkk",
]
flame = [
    ".........k..k",
    "........kyk.kok",
    ".......kyoykoyk",
    "......kyoorooyk",
    ".....kyorrrrrok",
    ".....korRRRRrrok",
    ".....korR....Rrok",
    "......kR......Rk",
]
wing_up = [
    "k.k................k.k",
    "kpkk..............kkpk",
    "kpPpk............kpPpk",
    "kpPPpk..........kpPPpk",
    ".kpPPpkk......kkpPPpk",
    ".kvpPPPpk....kpPPPpvk",
    "..kvkpPPk....kPPpkvk",
    "..kk.kvpk....kpvk.kk",
    "......kk......kk",
]
wing_down = [
    "......kk......kk",
    ".....kpPk....kPpk",
    "...kkpPPk....kPPpkk",
    "..kvpPPPk....kPPPpvk",
    ".kvpPPkk......kkPPpvk",
    "kvpPkk..........kkPpvk",
    "kpkk..............kkpk",
    "kk..................kk",
]

# =============================================================================
# chick / chicken : corbeaux (conservés, + détaillés : plumes, bec bicolore)
# =============================================================================
crow_small = [
    "....kkkk",
    "...kDLDKk",
    "..kDLrDKKk",
    "kGkDDDKKKk",
    ".khkKDDKKKk",
    "..kKDLLDKKKk",
    "..kKDDLDKKKKk",
    "..kKKDDKKKkk",
    "...kKKKKKk",
    "....kkkkk",
    "....kG.kG",
    "...kGG.kGG",
]
crow_small_b = [
    ".....kkkk",
    "....kDLDKk",
    "...kDLrDKKk",
    "..kKDDDKKKKk",
    ".kGkKDDKKKKk",
    "khkKDLLDKKKk",
    "..kKDDLDKKKk",
    "..kKKDDKKkk",
    "...kKKKKKk",
    "....kkkkk",
    "....kG.kG",
    "...kGG.kGG",
]
crow = [
    ".....kkkk",
    "....kDLLDk",
    "...kDLrDDKk",
    ".kkkDDDDKKk",
    "kGhgkDDKKKk",
    ".kkkKDDKKKKk",
    "...kKDLLDKKKk",
    "...kKDLlLDKKKk",
    "...kKKDLDDKKKKk",
    "...kKKKDDKKKkkk",
    "....kKKKKKKKk",
    ".....kkkkkkk",
    "......kG.kG",
    ".....kGG.kGG",
    "......kk..kk",
]
crow_peck = [
    "",
    "",
    ".......kkkk",
    "......kDLLDk",
    ".....kDDDDKKk",
    "....kDDDLLDKKk",
    "..kkDDDDLlLDKKk",
    ".kDrDDKDDLDDKkk",
    "kGkDDKKKDDKKKk",
    "khkkKKKKKKKKk",
    ".kk.kKKKKKKk",
    ".....kkkkkkk",
    "......kG.kG",
    ".....kGG.kGG",
    "......kk..kk",
]

# =============================================================================
# dog : chien de l'enfer (conservé, + détaillé) 15x13 / 16x13
# =============================================================================
hound = [
    ".kk...kk",
    "kDKk.kDKk",
    "kKDKkKDKk",
    "kKKDDDKKKk",
    "kKrKKKrKKKk",
    "kKKKKKKKKKkkkk",
    "kwkwkKDDDDDDDKk",
    ".kkkKDLLDDDDDKk",
    "...kKDDDDDKKKk",
    "...kKkKKkkKkKk",
    "...kKkKk.kKkKk",
    "...kkkkk.kkkkk",
]


# =============================================================================
# Style Game Boy Color : noir + crème + UNE teinte par personnage (chiffres)
# =============================================================================
PAL.update({
    "1": (248, 208, 136),   # crème (peau, reflets) identique aux sprites du jeu
    "2": (136, 48, 176),    # violet
    "3": (216, 24, 48),     # rouge sang
    "4": (40, 152, 72),     # vert
    "5": (40, 96, 200),     # bleu
    "6": (232, 112, 24),    # orange
    "7": (240, 240, 240),   # blanc (dents, métal)
})

# guitariste : cheveux longs violets, veste noire, guitare en V crème, vers la droite
G_m1a = [
    "....kkkkk",
    "...k22222k",
    "..k2222222k",
    ".k222222222k",
    ".k22kkkkk22k",
    "k22k11111k22k",
    "k22k1k11k1k2k",
    "k22k1k11k1k2k.......kk",
    "k22k111111k2k......k17k",
    "k222k1kk1k22k.....k17k",
    "k2222kkkk222k....k1k",
    ".k22kk22kk22k...k1k",
    "k1kk2kkkk2kk...k1k",
    "k11k22kk22k1k.k1k",
    ".kkk1111kk111k1k",
    "..k11k111111k1k",
    ".k111kk1kk11kk",
    ".kkk.k22k.kk",
    ".....kkkk",
]
G_m1b = [""] + G_m1a[:6] + [
    "k22k1k11k1k2k......kk",
    "k22k111111k2k.....k17k",
    "k222k1kk1k22k....k17k",
    "k2222k33k222k...k1k",
    ".k22kkkkkk22k..k1k",
] + G_m1a[12:]
G_m1b = G_m1b[:12] + ["k1kk2kkkk2kk..k1k", "k11k22kk22k1kk1k", ".kkk1111kk111k1k".replace("k1k", "kk", 0)] + G_m1a[15:]

# chanteur : crête rouge, de trois-quarts vers la gauche, micro, bras le long du corps
G_m2a = [
    ".....k.k",
    "....k3k3k",
    "...k33333k",
    "..k3333333k",
    "..kkkkkk33k",
    ".k11k11k33k",
    ".k1kk1kk33k",
    ".k1kk1k133k",
    "k7k1111k3k",
    "kkk1kk1kkk",
    ".k1kkkkk1k",
    ".k1k333k1k",
    ".kkk333kkk",
    "..k33k33k",
    "..k33k33k",
    "..kkk.kkk",
]
G_m2b = list(G_m2a)
G_m2b[0] = "....k.k"
G_m2b[1] = "...k3k3k"
G_m2b[8] = "k7k11kkk3k"
G_m2b[9] = "kkk1k33kkk"

# bassiste : grand, cheveux verts en pointes, basse verticale à droite
G_m3a = [
    "..k.k.k.....kk",
    ".k4k4k4k...k77k",
    ".k44444k...k77k",
    "k4444444k...kk",
    "k44kkkk44k..k1k",
    "k4k1111k4k..k1k",
    "k4k1k1k14k..k1k",
    "k4k1k1k14k..k1k",
    "k4k11111kk..k1k",
    ".kk1kk11k...k1k",
    "..kk11kk....k1k",
    "..k4kkkk4k..k1k",
    ".k444kk444k.k1k",
    "k4k44444k4kkk1k",
    "k1kk444kk1k11kk",
    "k1k444444kk1k",
    "kkk444444k1kk",
    "..k44kkkk11k",
    ".kkkk1111111k",
    "k1111kk11k11k",
    "k1111k.k1k1k",
    ".kkkk..k111k",
    "..k44k.k44k",
    "..k44k.k44k",
    "..kkkk.kkkk",
]
G_m3b = list(G_m3a)
G_m3b[0] = "...k.k.k....kk"
G_m3b[1] = "..k4k4k4k..k77k"
G_m3b[2] = ".k444444k..k77k"
G_m3b[13] = "k4k44444k4k.k1k"
G_m3b[14] = "k1kk444kk1kkk1k"
G_m3b[15] = "k1k444444k11kk"

# --- guitariste v3 : tête / corps / manche séparés pour une animation propre
gm1_head = [
    "....kkkkk",
    "...k22222k",
    "..k2222222k",
    ".k222222222k",
    ".k22kkkkk22k",
    "k22k11111k22k",
    "k22k1k11k1k2k",
    "k22k1k11k1k2k",
    "k22k111111k2k",
    "k222k1kk1k22k",
    "k2222kkkk222k",
]
gm1_head_scream = list(gm1_head)
gm1_head_scream[9] = "k222k1331k22k"
gm1_head_scream[10] = "k2222kkkk222k"
gm1_body = [
    ".k22kkkkkk22k",
    "k1kk222222kk1k",
    "k1k2k2222k2k1k",
    "kkk11k22k111kk",
    ".k1111kk111111",
    "k1111111111kk",
    "k11kk2k2kk11k",
    "kkk.k2k2k.kk",
    "....kkkkk",
]
gm1_neck = {(20, 7): "k", (21, 7): "k", (19, 8): "k", (20, 8): "1", (21, 8): "7", (22, 8): "k",
            (18, 9): "k", (19, 9): "1", (20, 9): "7", (21, 9): "k"}
for i, (x, y) in enumerate([(18, 10), (17, 11), (16, 12), (15, 13), (14, 14)]):
    gm1_neck.update({(x - 1, y): "k", (x, y): "1", (x + 1, y): "k"})
gm1_neck.update({(15, 14): "k", (14, 15): "k", (13, 15): "k"})

# =============================================================================
# Musiciens v4 : style GBC avec détails placés à la main
# =============================================================================
D_m1 = [
    "....kkkkk",
    "...k22122k",
    "..k2221222k",
    ".k222k22k22k",
    ".k2kkkkkkk2k",
    "k2kk11111kk2k",
    "k2k1k11k11k2k",
    "k2k1k11k111kk......kk",
    "k22k111111k2k.....k17k",
    "k2k2k1kk1k2k2k...k17k",
    "k2kk2kkkk2kk2k..k1k",
    ".kk2k2kk2k2kk..k1k",
    "k1k2kk22kk2k1kk1k",
    "k1kk2k22k2kk1k1k",
    "kkk11kkkk111kk1k",
    ".k1kk11k11k1kk",
    "k11k1kk1kk11k",
    "kkk.k2kk2k.kk",
    "....kkkkkk",
]
D_m1b = [""] + D_m1[:7] + [
    "k22k1k33k11kk......kk",
    "k2k21k33k12k2k...k17k"[:0] + "k2k2k1kk1k2k2k....k17k"[:0] + "k2kk1kkkk1kk2k....k17k",
    "k2kk2kkkk2kk2k...k1k",
    ".kk2k2kk2k2kk..k1k",
] + D_m1[12:]
D_m1b = D_m1b[:19]

D_m2 = [
    ".....k.k",
    "....k3k3k",
    "...k31313k",
    "..k3333333k",
    "..kkkkkk3k3k",
    ".k11k11k3k3k",
    ".k1kk1kk33k",
    ".k11k1k1k3k",
    "k7k1111k3k",
    "kkk1kk1kkk",
    ".k1k3k3k1k",
    ".k1k3k3k1k",
    ".kkkk1kkkk",
    "..k3k3k3k",
    "..k3kkk3k",
    "..kkk.kkk",
]
D_m2b = list(D_m2)
D_m2b[0] = "....k.k"
D_m2b[1] = "...k3k3k"
D_m2b[8] = "k7k11k3k3k"
D_m2b[9] = "kkk1k33kkk"

D_m3 = [
    "..k.k.k.....kk",
    ".k4k4k4k...k77k",
    ".k41414k...k77k",
    "k44k4k44k...kk",
    "k4kkkkkk4k..k1k",
    "k4k1111k4k..k1k",
    "k4k1k1k14k..kkk",
    "k4k1k1k14k..k1k",
    "k4k11111kk..k1k",
    ".kk1kk11k...kkk",
    "..kk11kk....k1k",
    "..k4kkkk4k..k1k",
    ".k44k11k44k.k1k",
    "k4k4k1k4k4kkk1k",
    "k1kk4k4kk1k11kk",
    "k1k4kkk4kk1k",
    "kkk4k1k4k1kk",
    "..kkkkkkk11k",
    ".kkkk11k11k1k",
    "k11k1kk1k1k1k",
    "k1kk1k.kkkk",
    ".kkkk..k1k",
    "..k4kk.k44k",
    "..k4kk.k4kk",
    "..kkkk.kkkk",
]
D_m3b = list(D_m3)
D_m3b[0] = "...k.k.k....kk"
D_m3b[1] = "..k4k4k4k..k77k"
D_m3b[2] = ".k414144k..k77k"
D_m3b[13] = "k4k4k1k4k4k.k1k"
D_m3b[14] = "k1kk4k4kk1kkk1k"
D_m3b[15] = "k1k4kkk4k11kk"

# =============================================================================
# v5 : musiciens, crâne volant et zombie à la pelle refaits (style détaillé)
# =============================================================================

# --- Guitariste : trois-quarts vers la droite, cheveux longs, veste en cuir,
#     guitare en V rouge (micros, chevalet), manche en bois avec frettes.
g5_head = [
    "....kkkkk",
    "...kKDLLDk",
    "..kKDLllLDk",
    "..kKKDLLDKKk",
    ".kKKKKkaasKk",
    ".kKKKkaaasSk",
    ".kKKKkakaksk",
    ".kKKKkaasaSk",
    ".kKKKKkSsSqk",
    "kKKKKKKkqqk",
]
g5_head_bang = [
    "",
    "....kkkkk",
    "...kKDLLDk",
    "..kKDLllLDk",
    ".kKKKDLLDKKk",
    "kKKKKKkaasKk",
    "kKKKKkaaasSk",
    "kKKKKkakaksk",
    "kKKKKkaRRaSk",
    "kKKKKKkSsqk",
]
g5_body = [
    "kKKKKKKKkDk",
    "kKDDLDDDLDDk",
    "kDLDDDDDLLDDk",
    "kDLDDDDDDLDDk",
    "kDDkDDDDDDkDk",
    "kDDkDDDDDDkDk",
    ".kkkuuuuuukk",
    "...kuiuuiuk",
    "...kUUkkUUk",
    "...kkkk.kkk",
]
g5_guitar = {}
_g = [
    "...................kkk.",
    "..................kGhGk",
    "..................kGGk.",
    ".................kbnk..",
    "................kbnBk..",
    "...............kbnk....",
    "..............kbBnk....",
    ".....kkkk....kbnk......",
    "...kkreerkk.kbnk.......",
    ".kkerrrrrrrkknk........",
    "kerrrkkrrrrRRk.........",
    "kRRrkwkkrrRRk..........",
    ".kRRkkkRRRk............",
    "..kkk..kkk.............",
]
for _y, _r in enumerate(_g):
    for _x, _c in enumerate(_r):
        if _c != ".":
            g5_guitar[(_x, _y + 5)] = _c
g5_arms_a = {(11, 11): "D", (12, 11): "D", (13, 11): "k", (12, 12): "k", (13, 12): "k",
             (14, 11): "a", (15, 11): "s", (14, 12): "k", (15, 12): "k", (14, 10): "k", (15, 10): "k",
             (1, 13): "D", (2, 14): "k", (3, 14): "a", (4, 14): "s", (3, 15): "k", (4, 15): "k"}
g5_arms_b = dict(g5_arms_a)
g5_arms_b.update({(3, 14): "k", (4, 14): "k", (3, 15): "a", (4, 15): "s", (3, 16): "k", (4, 16): "k"})

# --- Chanteur : visage grimé (corpse paint) ombré, cheveux longs, trois-quarts
#     vers la gauche, micro tenu à la bouche, autre bras le long du corps.
c5 = [
    "....kkkkk",
    "...kKDLLDk",
    "..kKDLllDKk",
    "..kKkkkkKKKk",
    ".kKkwwwwkKKk",
    ".kKwkkwkkKKk",
    ".kkwkkwkkWKk",
    "kgkwwVwWWKKk",
    "kGkwkRRkWKKk",
    ".kaskwwWkKKk",
    ".kssKkkkKKKk",
    "..kKDLDDDKSk",
    "..kKDLDDDKsk",
    "..kKDDDDDKqk",
    "..kKKKKKKKk",
    "..kuiUkuiUk",
]
c5b = list(c5)
c5b[7] = "kgkwwVwWWKKk"
c5b[8] = "kGkwRRRRkKKk"
c5b[9] = ".kaskRRWkKKk"
c5b[3] = "..kKkkkkKKKk"
c5b[1] = "...kKDLLDkk"
c5b[2] = "..kKDLllDKKk"

# --- Bassiste : grand, crête rouge, basse en bandoulière en diagonale
#     (corps à la hanche gauche, manche au-dessus de l'épaule droite).
b5_head = [
    ".k..k..k",
    "kek.kek.k",
    "krk.krkkRk",
    "kreRkrRkRk",
    "kRrerreRRk",
    "kRrrrrrRk",
    "kRrrrrRRk",
    "kKkkkkkKk",
    "kKaaassSk",
    "kKakaksSk",
    "kKaaaasSk",
    ".kSasSSqk",
    "..kSqqqk",
    "...kqqk",
]
b5_body = [
    "..kKKDkkDKKk",
    ".kKDLDDDDLDKk",
    ".kDLDDDDDDLDk",
    "kDDLDDDDDDDDk",
    "kDDkDDDDDDkDk",
    "kDDkDDDDDDkDk",
    "kssk.kkkkkksk",
    ".kkuuuuuuuukk",
    "..kuiuuuuiuk",
    "..kuuukkuuuk",
    "..kUUk..kUUk",
    "..kkkk..kkkk",
]
b5_bass = {}
_b = [
    "..............kk.",
    ".............kGhk",
    ".............kGGk",
    "............kbnk.",
    "...........kbnk..",
    "..........kbBk...",
    ".........kbnk....",
    "........kbnk.....",
    "..kkkk.kbnk......",
    ".kRrrekkbk.......",
    "kRrerrrRrk.......",
    "kRrwkwkrRk.......",
    "kRrrrrrRRk.......",
    ".kRRRRRRk........",
    "..kkkkkk.........",
]
for _y, _r in enumerate(_b):
    for _x, _c in enumerate(_r):
        if _c != ".":
            b5_bass[(_x, _y + 7)] = _c
b5_hands_a = {(9, 15): "k", (10, 15): "a", (11, 15): "s", (12, 15): "k", (0, 19): "k", (1, 19): "a", (2, 19): "s"}
b5_hands_b = {(9, 14): "k", (10, 14): "a", (11, 14): "s", (12, 14): "k", (0, 20): "k", (1, 20): "a", (2, 20): "s"}

# --- Crâne volant : crâne ombré avec mâchoire et cornes, ailes de chauve-souris
#     à doigts osseux, traînée de flammes. 24x24
fs_skull = [
    "...kk.......kk",
    "..kVk.......kVk",
    "..kWVk.kkkk.kVWk",
    "...kWkwwwwwkkWk",
    "....kwwwwwwwWk",
    "...kwwwwwwwwWVk",
    "...kwkkkwkkkWVk",
    "...kwkrkwkrkWVk",
    "...kWkkkwkkkVVk",
    "....kWWkkkWVVk",
    "....kWwkwkWVk",
    ".....kwkwkVk",
    ".....kkkkkk",
]
fs_jaw_open = [
    ".....kWkWkVk",
    "......kkkkk",
]
fs_wing_up = [
    "k...................k",
    "kWk...............kWk",
    "kVWk.............kWVk",
    "kpVWk...........kWVpk",
    "kpPpWk.........kWpPpk",
    "kPpPpVkk.....kkVpPpPk",
    ".kPpPpPVk...kVPpPpPk",
    ".kPkpPkPk...kPkPpkPk",
    "..k.kPk.k...k.kPk.k",
    ".....k.........k",
]
fs_wing_down = [
    "",
    "",
    "",
    ".......kk.....kk",
    ".....kkVWk...kWVkk",
    "...kkPpPVk...kVPpPkk",
    "..kPpPpPk.....kPpPpPk",
    ".kPpkPpkk.....kkpPkpPk",
    "kPk.kPk.........kPk.kPk",
    "kk...k...........k...kk",
]
fs_flame = [
    "....k........",
    "...kok...k...",
    "...kyok.kok..",
    "..kyoorkyok..",
    ".kyooorroyk..",
    ".koorrRRrok..",
    "..krRR..Rk...",
]

# --- Zombie fossoyeur : chapeau cabossé, tête de trois-quarts, haillons,
#     tient sa pelle d'une main (frame 2 : il la soulève).
zd_head = [
    "....kkkkkk",
    "..kkBbnnbBkk",
    ".kBbbnnnbbbBk",
    "kkkkkkkkkkkkkk",
    "...kxxzzZYk",
    "...kxkrzZZk",
    "..kxxzzzZYk",
    "...kzZkkYk",
    "...kZwkwYk",
    "....kkkkk",
]
zd_body = [
    "..kMmmkMmk",
    ".kMmmMMmmMk",
    "kMmcMMMmcMMk",
    "kzkMmMMmMkzk",
    "kZkMMcMMMkZk",
    ".kkUuuUuuUkk",
    "..kuUkkuUk",
    "..kBBk.kBBk",
    "..kkkk.kkkk",
]
zd_shovel = [
    ".kk",
    "kbBk",
    ".kbk",
    ".kbk",
    ".kbk",
    ".kbk",
    ".kbk",
    "kGgGk",
    "kghgGk",
    "kghgGk",
    "kgggGk",
    ".kGGk",
    "..kk",
]
