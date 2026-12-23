"""Generates every district of destinations.json that is not generated yet (or the ids given).

    python3 tools/real-world/generate.py            # the missing ones
    python3 tools/real-world/generate.py paris lyon # these ones, again

For each district: downloads the OpenStreetMap data of its area once (one request to the public
Overpass API, kept in data/), runs render.py, then rewrites the list read by the game
(front/src/assets/game/realworld/destinations.json).
"""
import gzip
import json
import math
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.normpath(os.path.join(HERE, "..", "..", "front", "src", "assets", "game", "realworld"))
SIZE_M = 450                                              # side of a district, in metres
OVERPASS = "https://overpass-api.de/api/interpreter"
USER_AGENT = "zelda-cv real-world generator (https://github.com/QuentinVerscheure/zelda-cv)"


def bbox_of(dest):
    if "bbox" in dest:
        return dest["bbox"]
    dlat = SIZE_M / 2 / 110540
    dlon = SIZE_M / 2 / (111320 * math.cos(math.radians(dest["lat"])))
    return [round(dest["lat"] - dlat, 6), round(dest["lon"] - dlon, 6), round(dest["lat"] + dlat, 6), round(dest["lon"] + dlon, 6)]


def download(dest, path):
    s, w, n, e = bbox_of(dest)
    query = f"[out:xml][timeout:120][bbox:{s},{w},{n},{e}];(node;way;relation[type=multipolygon];);(._;>;);out body;"
    request = urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=180) as response:
        data = response.read()
    if b"<node" not in data:
        raise RuntimeError(f"{dest['id']}: no data received ({data[:200]!r})")
    with gzip.open(path, "wb", 9) as out:
        out.write(data)
    time.sleep(5)                                         # stay gentle with the public server


def main():
    destinations = json.load(open(os.path.join(HERE, "destinations.json"), encoding="utf-8"))
    wanted = set(sys.argv[1:])
    for dest in destinations:
        out = os.path.join(ASSETS, dest["id"])
        if (wanted and dest["id"] not in wanted) or (not wanted and os.path.exists(os.path.join(out, "map.json"))):
            continue
        data = os.path.join(HERE, dest.get("data", f"data/{dest['id']}.osm.gz"))
        if not os.path.exists(data):
            print("download", dest["id"], flush=True)
            download(dest, data)
        spawn = dest.get("spawn") or ([dest["lat"], dest["lon"]] if "lat" in dest else None)
        command = [sys.executable, os.path.join(HERE, "render.py"), data, out, "--name", dest["name"], "--bbox", ",".join(str(v) for v in bbox_of(dest))]
        if spawn:
            command += ["--spawn", f"{spawn[0]},{spawn[1]}"]
        print("render", dest["id"], flush=True)
        subprocess.run(command, check=True)
        preview = out + "_apercu.png"
        if os.path.exists(preview):
            os.remove(preview)
    listing = [{"id": d["id"], "name": d["name"], "bbox": bbox_of(d), "available": os.path.exists(os.path.join(ASSETS, d["id"], "map.json"))}
               for d in destinations]
    with open(os.path.join(ASSETS, "destinations.json"), "w", encoding="utf-8") as out:
        json.dump(listing, out, ensure_ascii=False, indent=1)
        out.write("\n")
    print("available:", [d["id"] for d in listing if d["available"]])


if __name__ == "__main__":
    main()
