# Real world map: sprites and known places

The real world (boat of the island, menu "Voyager") is drawn by the browser from raw OpenStreetMap
data: see `front/src/app/game/scenes/realWorld/` and the section "Real world map" of `CLAUDE.md`.
This folder only holds what is prepared beforehand.

## Sprites

`assets.py` and `assets2.py` draw the street furniture, the trees, the fountain... in the style of
the site (original drawings, written as pixel grids). `python3 export_sprites.py` writes them to
`front/src/app/game/scenes/realWorld/live/sprites.generated.ts`: run it after changing a sprite
(needs `numpy` and `Pillow`).

## Known places

`destinations.json` lists the places of the menu "Voyager" (id, city, name, latitude, longitude).
A place with `"hidden": true` is stored by the server without being listed in the menu: the example
coordinates of the menu point to the Grand-Place of Brussels, the visitor finds out where they lead.
`python3 export_destinations.py` writes from it:

- `front/src/assets/game/realworld/destinations.json`, read by the menu,
- `back/src/main/resources/map-places.json`: the server stores the raw map data of the blocks
  around these places (one per hour, see `MapBlockService`), so that their visitors do not depend
  on the public map services.

Rule of the map: nothing is drawn that the map data does not describe. Data: OpenStreetMap and its
contributors, ODbL licence (the credit stays visible in the scene and in the credits house).
