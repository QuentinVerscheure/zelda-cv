# Real world map (boat of the island)

Generates the images of the "real world" scene (`front/src/app/game/scenes/realWorld/`) from
OpenStreetMap data: real streets, buildings (with their number of floors), shops and their names,
trees, benches, tram rails... Rule of the project: **nothing is placed that the map does not
describe**. Every drawing is made by the code of this folder (no imported image, no AI at runtime).

- `render.py` — reads an OSM extract and writes the game layers (1 tile of 16px = 2 m)
- `assets.py`, `assets2.py` — the pixel-art elements (grounds, trees, street furniture, facades,
  roofs, pixel font). Run them directly to get the review sheets (`planche_*.png`).
- `generate.py`, `destinations.json` — the list of districts and the script that generates them
- `data/` — the OpenStreetMap extracts (only the first one, Nantes, is kept in the repository)

## Districts

`destinations.json` lists the districts: an id, a city (the menu groups the districts by city), the
name of the famous place, an optional `expect` (a word that must appear in the downloaded data: the
coordinates are approximate, the log says `check <id> OK` or `MISSING`), and either a centre (`lat`, `lon`: a square
of 450 m is taken around it) or an explicit `bbox`. `generate.py` downloads the OpenStreetMap data
of each missing district (one request to the public Overpass API, kept in `data/`), runs
`render.py`, and rewrites `front/src/assets/game/realworld/destinations.json`, the list read by
the menu "Voyager" (a district without images is shown as "bientôt").

```
pip install numpy pillow scipy
python3 tools/real-world/generate.py              # the districts that have no images yet
python3 tools/real-world/generate.py paris lyon   # these ones, again
```

On GitHub: run the workflow **Generate real world districts** (Actions tab). It pushes the new
images on a branch `real-world/districts-<run>`; open a pull request from it.

To add a district: add a line to `destinations.json`, then generate.

Output (in the folder given as second argument):
- `ground_X_Y.png` — ground, objects and the part of the buildings standing on their own footprint
  (drawn under the player)
- `over_N.png` + `over_N.json` — atlas of what the buildings hide behind them (drawn in front of
  the player, faded by the scene when the player walks behind)
- `top_X_Y.png` — foliage and glass shelters (always above the player)
- `map.json` — sizes, arrival point, collision grid, list of the images
- next to the folder, `<folder>_apercu.png`: a preview of the whole map (not used by the game)

## Licence of the data

Map data © OpenStreetMap contributors, Open Database Licence (ODbL): the credit must stay visible
in the scene (`map.json` → `attribution`, displayed at the bottom left).

## Drawing in the browser (trial)

`front/src/app/game/scenes/realWorld/live/district-renderer.ts` is `render.py` ported to TypeScript: the
browser draws a district itself from the raw OpenStreetMap JSON (`{ "elements": [...] }`, the format
of the OpenStreetMap API and of Overpass), in a Web Worker. Trial address:
`game/realworld?district=nantes&live=1` (a 250 m zone on a phone, the whole district on a computer;
the drawing time is written next to the OpenStreetMap credit).

- `python3 export_sprites.py` rewrites `sprites.generated.ts` from the drawings of `assets.py` /
  `assets2.py` (benches, trees, fountain...): run it after changing a sprite.
- A change of `render.py` must be made in `district-renderer.ts` too (and the other way round) as
  long as both exist. Compared on the Place du Commerce: same collisions at 99.6 %, same arrival
  point, the differences are one-pixel shifts on outlines and roof shading.
