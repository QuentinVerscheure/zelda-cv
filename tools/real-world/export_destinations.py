"""Writes the two lists made from destinations.json (the known places of the real world map):
- front/src/assets/game/realworld/destinations.json: what the menu "Voyager" lists,
- back/src/main/resources/map-places.json: the places around which the server stores the map data.
Usage: python3 export_destinations.py   (after changing destinations.json)
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
places = []
for p in json.load(open(os.path.join(HERE, "destinations.json"), encoding="utf-8")):
    if "spawn" in p:
        lat, lon = p["spawn"]
    elif "lat" in p:
        lat, lon = p["lat"], p["lon"]
    else:
        s, w, n, e = p["bbox"]
        lat, lon = round((s + n) / 2, 5), round((w + e) / 2, 5)
    places.append({"id": p["id"], "city": p["city"], "name": p["name"], "lat": lat, "lon": lon, "hidden": p.get("hidden", False)})


def write(path, rows):
    with open(os.path.join(ROOT, path), "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n")


# a hidden place is stored by the server but not listed in the menu (the example coordinates of the
# menu point to one: the visitor finds out where they lead)
write("front/src/assets/game/realworld/destinations.json", [{k: v for k, v in p.items() if k != "hidden"} for p in places if not p["hidden"]])
write("back/src/main/resources/map-places.json", [{"id": p["id"], "lat": p["lat"], "lon": p["lon"]} for p in places])
print(len(places), "places")
