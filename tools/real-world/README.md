# Real world map (boat of the island)

Generates the images of the "real world" scene (`front/src/app/game/scenes/realWorld/`) from
OpenStreetMap data: real streets, buildings (with their number of floors), shops and their names,
trees, benches, tram rails... Rule of the project: **nothing is placed that the map does not
describe**. Every drawing is made by the code of this folder (no imported image, no AI at runtime).

- `render.py` — reads an OSM extract and writes the game layers (1 tile of 16px = 2 m)
- `assets.py`, `assets2.py` — the pixel-art elements (grounds, trees, street furniture, facades,
  roofs, pixel font). Run them directly to get the review sheets (`planche_*.png`).
- `data/nantes_commerce.osm.gz` — the extract used for the first district (Nantes, place du
  Commerce), downloaded from `https://api.openstreetmap.org/api/0.6/map?bbox=-1.5610,47.2112,-1.5550,47.2152`

## Regenerate

```
pip install numpy pillow scipy
python3 tools/real-world/render.py tools/real-world/data/nantes_commerce.osm.gz front/src/assets/game/realworld/nantes
```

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
