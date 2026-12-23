"""Generates every district of destinations.json that is not generated yet (or the ids given).

    python3 tools/real-world/generate.py            # the missing ones
    python3 tools/real-world/generate.py paris lyon # these ones, again
    python3 tools/real-world/generate.py all        # every district, again

For each district: downloads the OpenStreetMap data of its area once (main OpenStreetMap API, public
Overpass servers as a fallback; kept in data/), runs render.py, then rewrites the list read by the game
(front/src/assets/game/realworld/destinations.json).
"""
import gzip
import json
import math
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.normpath(os.path.join(HERE, "..", "..", "front", "src", "assets", "game", "realworld"))
SIZE_M = 450                                              # side of a district, in metres
OSM_API = "https://api.openstreetmap.org/api/0.6/map"
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]
USER_AGENT = "zelda-cv real-world generator (https://github.com/QuentinVerscheure/zelda-cv)"


def bbox_of(dest):
    if "bbox" in dest:
        return dest["bbox"]
    dlat = SIZE_M / 2 / 110540
    dlon = SIZE_M / 2 / (111320 * math.cos(math.radians(dest["lat"])))
    return [round(dest["lat"] - dlat, 6), round(dest["lon"] - dlon, 6), round(dest["lat"] + dlat, 6), round(dest["lon"] + dlon, 6)]


def fetch(url, data=None):
    request = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=180) as response:
        return response.read()


def osm_api(s, w, n, e, depth=0):
    """Main OpenStreetMap API: one area per request, at most 50 000 nodes (a too dense area is cut in four)."""
    try:
        return [fetch(f"{OSM_API}?bbox={w},{s},{e},{n}")]
    except urllib.error.HTTPError as error:
        if error.code != 400 or depth >= 2:
            raise
    time.sleep(2)
    mlat, mlon = (s + n) / 2, (w + e) / 2
    parts = []
    for qs, qw, qn, qe in ((s, w, mlat, mlon), (s, mlon, mlat, e), (mlat, w, n, mlon), (mlat, mlon, n, e)):
        parts += osm_api(qs, qw, qn, qe, depth + 1)
        time.sleep(2)
    return parts


def merge(parts, bbox):
    """Several extracts -> one document, every node, way and relation once."""
    s, w, n, e = bbox
    root = ET.Element("osm", version="0.6", generator="zelda-cv")
    ET.SubElement(root, "bounds", minlat=str(s), minlon=str(w), maxlat=str(n), maxlon=str(e))
    seen = set()
    for kind in ("node", "way", "relation"):
        for part in parts:
            for element in ET.fromstring(part).iter(kind):
                if (kind, element.get("id")) not in seen:
                    seen.add((kind, element.get("id")))
                    root.append(element)
    return ET.tostring(root, encoding="utf-8")


def download(dest, path):
    bbox = bbox_of(dest)
    s, w, n, e = bbox
    query = f"[out:xml][timeout:120][bbox:{s},{w},{n},{e}];(node;way;relation[type=multipolygon];);(._;>;);out body;"
    sources = [lambda: merge(osm_api(s, w, n, e), bbox)]
    sources += [lambda url=url: fetch(url, urllib.parse.urlencode({"data": query}).encode()) for url in OVERPASS]
    data, errors = None, []
    for source in sources:
        for attempt in range(2):
            try:
                data = source()
                if b"<node" in data:
                    break
                errors.append(f"empty answer {data[:120]!r}")
                data = None
            except Exception as error:                     # network or server error: wait, then next try
                errors.append(repr(error))
            time.sleep(10 * (attempt + 1))
        if data:
            break
    if not data:
        raise RuntimeError(f"{dest['id']}: no data received: {errors}")
    with gzip.open(path, "wb", 9) as out:
        out.write(data)
    time.sleep(5)                                         # stay gentle with the public servers


def main():
    destinations = json.load(open(os.path.join(HERE, "destinations.json"), encoding="utf-8"))
    wanted = set(sys.argv[1:])
    if wanted == {"all"}:
        wanted = {d["id"] for d in destinations}
    failed = []
    for dest in destinations:
        out = os.path.join(ASSETS, dest["id"])
        if (wanted and dest["id"] not in wanted) or (not wanted and os.path.exists(os.path.join(out, "map.json"))):
            continue
        data = os.path.join(HERE, dest.get("data", f"data/{dest['id']}.osm.gz"))
        if not os.path.exists(data):
            print("download", dest["id"], flush=True)
            try:
                download(dest, data)
            except RuntimeError as error:                  # this district will be tried again next time
                print("FAILED", error, flush=True)
                failed.append(dest["id"])
                continue
        spawn = dest.get("spawn") or ([dest["lat"], dest["lon"]] if "lat" in dest else None)
        if dest.get("expect"):                              # the coordinates are approximate: is the famous place really inside?
            found = dest["expect"].lower() in gzip.open(data).read().decode("utf-8", "replace").lower()
            print("check", dest["id"], "OK" if found else f"MISSING: no '{dest['expect']}' in the data", flush=True)
        command = [sys.executable, os.path.join(HERE, "render.py"), data, out, "--name", f"{dest['city']}, {dest['name']}", "--bbox", ",".join(str(v) for v in bbox_of(dest))]
        if spawn:
            command += ["--spawn", f"{spawn[0]},{spawn[1]}"]
        print("render", dest["id"], flush=True)
        if subprocess.run(command).returncode != 0:      # keep going: the other districts are still drawn
            print("FAILED render", dest["id"], flush=True)
            failed.append(dest["id"])
            continue
        preview = out + "_apercu.png"
        if os.path.exists(preview):
            os.remove(preview)
    listing = [{"id": d["id"], "city": d["city"], "name": d["name"], "bbox": bbox_of(d), "available": os.path.exists(os.path.join(ASSETS, d["id"], "map.json"))}
               for d in destinations]
    with open(os.path.join(ASSETS, "destinations.json"), "w", encoding="utf-8") as out:
        json.dump(listing, out, ensure_ascii=False, indent=1)
        out.write("\n")
    print("available:", [d["id"] for d in listing if d["available"]], "| failed:", failed)
    if failed:
        sys.exit(f"districts not generated: {failed}")


if __name__ == "__main__":
    main()
