# Dark mode — assets « nuit / metal / horreur » de Zelda CV

Toutes les images du dark mode sont des **variantes** des fichiers existants de
`front/src/assets/game/`, nommées `<nom d'origine>_dark.png` (suffixe `_dark`,
même convention que `_left_wall`, `_extention`, `_npc`…).

## Règles de compatibilité (aucune autre modification d'asset nécessaire)

- Chaque `*_dark.png` a **exactement la même taille** que son original.
- Les **PNJ** (atlas Phaser) gardent les **mêmes rectangles de frame** : on réutilise
  le **même fichier `.json`** que l'original, seul le PNG change.
  Ex. : `load.atlas('musician1', 'assets/game/musician1_dark.png', 'assets/game/musician1.json')`.
- Les **collisions** (`*_collision_background.json`, `world_collision_background.json`, …)
  sont inchangées et valables pour les deux modes.
- Les hitbox ne changent pas (mêmes dimensions de frame).
- Fond transparent (canal alpha) conservé partout.
- Le personnage principal (`Links_Default_dark.png`) est le **négatif** de `Links_Default.png`
  (palette inversée par `negative.py`, transparence conservée).

## Correspondance des fichiers

| Original | Dark mode | Taille | Type |
|---|---|---|---|
| `CV_house_background.png` | `CV_house_background_dark.png` | 1308x781 | décor intérieur |
| `Guest_Book_House_1.png` | `Guest_Book_House_1_dark.png` | 176x128 | décor intérieur |
| `Guest_Book_House_2.png` | `Guest_Book_House_2_dark.png` | 208x112 | décor intérieur |
| `Guest_Book_House_3.png` | `Guest_Book_House_3_dark.png` | 16x16 | décor intérieur |
| `Link_House_Background.png` | `Link_House_Background_dark.png` | 96x128 | décor intérieur |
| `Link_House_npc.png` | `Link_House_npc_dark.png` | 37x50 | PNJ (atlas) |
| `Phone_House_Background.png` | `Phone_House_Background_dark.png` | 192x256 | décor intérieur |
| `Player_House_background.png` | `Player_House_background_dark.png` | 304x261 | décor intérieur |
| `artist.png` | `artist_dark.png` | 73x18 | PNJ (atlas) |
| `chick.png` | `chick_dark.png` | 30x12 | PNJ (atlas) |
| `chicken.png` | `chicken_dark.png` | 34x15 | PNJ (atlas) |
| `credit_background.png` | `credit_background_dark.png` | 320x256 | décor intérieur |
| `dog.png` | `dog_dark.png` | 35x13 | PNJ (atlas) |
| `fairy.png` | `fairy_dark.png` | 48x24 | PNJ (atlas) |
| `farmer.png` | `farmer_dark.png` | 49x16 | PNJ (atlas) |
| `library_woman.png` | `library_woman_dark.png` | 52x28 | PNJ (atlas) |
| `message.png` | `message_dark.png` | 16x17 | icône (formulaire contact) |
| `musician1.png` | `musician1_dark.png` | 50x19 | PNJ (atlas) |
| `musician2.png` | `musician2_dark.png` | 33x16 | PNJ (atlas) |
| `musician3.png` | `musician3_dark.png` | 37x25 | PNJ (atlas) |
| `old_woman.png` | `old_woman_dark.png` | 34x16 | PNJ (atlas) |
| `port_folio_house_background2.png` | `port_folio_house_background2_dark.png` | 176x128 | décor intérieur |
| `port_folio_house_background3.png` | `port_folio_house_background3_dark.png` | 16x16 | décor intérieur |
| `port_folio_house_background.png` | `port_folio_house_background_dark.png` | 494x944 | décor intérieur |
| `various_house.png` | `various_house_dark.png` | 400x272 | décor intérieur |
| `world.png` | `world_dark.png` | 1769x1492 | carte |
| `young_man.png` | `young_man_dark.png` | 30x16 | PNJ (atlas) |
| `Links_Default.png` | `Links_Default_dark.png` | 242x199 | joueur (atlas), négatif |

## Intégration dans le site

- `front/src/app/services/theme.service.ts` : signal `theme` (`light` par défaut, choix gardé
  dans `localStorage`), pose `data-theme` sur `<html>` pour le CSS (couleurs du menu dans
  `styles.scss`).
- Interrupteur pixel art (soleil / lune) en haut du menu : `components/theme-toggle/`.
- Dans les scènes, une image qui a une variante se charge avec
  `this.load.image(this.theme.textureKey('cle'), this.theme.assetUrl('assets/game/x.png'))`
  et s'affiche avec `this.theme.textureKey('cle')`. En mode sombre la clé devient `cle_dark` :
  les deux versions cohabitent dans le cache Phaser, rien à supprimer.
- Au changement de thème, `CoreComponent` relance la scène en cours
  (`ChangeSceneService.restartActiveScenes`) en replaçant le joueur au même endroit.
- Pour ajouter une variante : déposer le PNG à côté de l'original, puis entourer sa clé et son URL
  avec `textureKey()` / `assetUrl()` partout où il est chargé et utilisé.
- Link : les animations de marche sont créées par texture (`linkDefault:walkingLeft`,
  `linkDefault_dark:walkingLeft`…, voir `MovementService.walkAnimationKey`), pour que chaque
  version s'anime avec ses propres images.
- `port_folio_house_background3_dark.png` existe mais n'est pas utilisé (l'original non plus).

## Régénération

Les scripts Python ayant produit ces images sont dans ce dossier (`tools/dark-mode/`, hors build)
(Python 3 + Pillow + numpy + scipy) :

- `make_dark.py` puis `monster.py` : carte (`src.png` = copie de `world.png` en entrée ;
  `monster.py` produit `world_dark_monstre.png`, renommé ici en `world_dark.png`).
- `npc_dark.py <assets/game> <sortie>` (+ `npc_art.py`) : PNJ.
- `make_interiors.py <assets/game> <sortie>` : décors intérieurs et icône contact.
- `negative.py <Links_Default.png> <Links_Default_dark.png>` : négatif du joueur (Python seul,
  sans dépendance).

Les scripts écrivent avec les noms d'origine : ajouter le suffixe `_dark` à la copie.
