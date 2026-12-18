"""Send only the public discovery artifact to the fixed production import endpoint."""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import time
import urllib.parse
import urllib.request
from urllib.error import HTTPError

ENDPOINT = "https://uncommon-shark-690.ap-southeast-2.convex.site/internal/review-discovery"
BBOX = {"sydney": "-34.2,150.6,-33.5,151.4", "melbourne": "-38.3,144.4,-37.4,145.6"}
HEADERS = {"User-Agent": "WheresGood/1.0 (https://wheresgood.food)", "Accept": "application/json"}


def normalize(entry):
    extraction = entry.get("extraction") or entry
    row = {key: entry.get(key, "") for key in ("url", "city", "author", "note", "content", "publishedAt")}
    row["disclosure_signal"] = bool(entry.get("disclosure_signal") or extraction.get("disclosureSignal"))
    row["candidates"] = entry.get("candidates", [])
    for key in ("venueHints", "dishes", "recommendedDishes"):
        row[key] = extraction.get(key, [])
    for key in ("section", "parentUrl", "aiLabel", "evidence"):
        if entry.get(key):
            row[key] = entry[key]
    return row


def names_to_check(rows):
    by_city = defaultdict(set)
    for row in rows:
        if row["candidates"] or row["disclosure_signal"] or len(row["venueHints"]) != 1:
            continue
        try:
            age = datetime.now(timezone.utc) - datetime.fromisoformat(row["publishedAt"].replace("Z", "+00:00"))
        except (TypeError, ValueError):
            continue
        name = row["venueHints"][0]
        if (row["city"] in BBOX and 0 <= age.days and
                re.fullmatch(r"[\w &'’.-]{6,70}", name) and name in row["note"]):
            by_city[row["city"]].add(name)
    return by_city


def lookup(city, names):
    # One bounded request per city. No captions, usernames or private data.
    selectors = "".join(
        f'nwr["amenity"~"^(restaurant|cafe|fast_food)$"]["name"={json.dumps(n, ensure_ascii=False)}]({BBOX[city]});'
        for n in sorted(names)[:30])
    query = f"[out:json][timeout:20];({selectors});out center 101;"
    url = "https://overpass-api.de/api/interpreter?" + urllib.parse.urlencode({"data": query})
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=12) as response:
        result = json.loads(response.read(2_000_000))
    items = result["elements"]
    if result.get("remark") or len(items) > 100:
        return {}
    grouped = defaultdict(list)
    for item in items:
        grouped[item["tags"]["name"]].append(item)
    return {name: group[0] for name, group in grouped.items() if len(group) == 1}


def evidence(item):
    tags = item["tags"]
    coords = item.get("center", item)
    required = ["name", "addr:housenumber", "addr:street", "addr:suburb", "cuisine"]
    if not all(tags.get(k) for k in required) or tags.get("disused") == "yes":
        return None
    return dict(name=tags["name"], neighborhood=tags["addr:suburb"],
                address=tags["addr:housenumber"] + " " + tags["addr:street"],
                lat=coords["lat"], lng=coords["lon"], cuisine=tags["cuisine"].replace("_", " "),
                osm=f'{item["type"]}/{item["id"]}')


def photon(city, name):
    """Require an exact named Australian food POI, then check its current OSM tags."""
    south, west, north, east = BBOX[city].split(",")
    params = urllib.parse.urlencode({"q": name, "limit": 10, "bbox": ",".join([west, south, east, north])})
    req = urllib.request.Request("https://photon.komoot.io/api/?" + params, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=8) as response:
        results = json.load(response)["features"]
    matches = [f for f in results if f["properties"].get("name") == name and
               f["properties"].get("countrycode") == "AU" and f["properties"].get("osm_key") == "amenity"
               and f["properties"].get("osm_value") in {"cafe", "restaurant", "fast_food"}]
    if len(matches) != 1 or len(results) >= 10:
        return None
    feature = matches[0]
    props = feature["properties"]
    kind = {"N": "node", "W": "way", "R": "relation"}[props["osm_type"]]
    identifier = int(props["osm_id"])
    req = urllib.request.Request(f"https://api.openstreetmap.org/api/0.6/{kind}/{identifier}.json", headers=HEADERS)
    with urllib.request.urlopen(req, timeout=8) as response:
        current = json.load(response)["elements"][0]
    tags = current["tags"]
    if (tags.get("name") != name or tags.get("amenity") != props["osm_value"] or
            current["id"] != identifier or current["type"] != kind):
        return None
    if kind != "node":
        lng, lat = feature["geometry"]["coordinates"]
        current["center"] = {"lat": lat, "lon": lng}
    return current


def enrich(rows):
    for city, names in names_to_check(rows).items():
        try:
            matches = lookup(city, names)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            print("Overpass unavailable for", city, type(exc).__name__, "checking Photon")
            matches = {}
            for name in sorted(names)[:5]:
                try:
                    time.sleep(1.1)
                    item = photon(city, name)
                    if item:
                        matches[name] = item
                except (ValueError, KeyError, IndexError, TypeError, OSError) as error:
                    print("Map fallback stopped for", city, type(error).__name__)
                    break
        for row in rows:
            if row["city"] == city and len(row["venueHints"]) == 1:
                item = matches.get(row["venueHints"][0])
                try:
                    if item and (place := evidence(item)):
                        row["place"] = place
                except (KeyError, TypeError):
                    continue


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def post(body):
    token = os.environ["REVIEW_DISCOVERY_TOKEN"]
    payload = json.dumps(body, ensure_ascii=False).encode()
    request = urllib.request.Request(ENDPOINT, data=payload, headers={
        "Authorization": "Bearer " + token, "Content-Type": "application/json"})
    for attempt in range(3):
        try:
            with urllib.request.build_opener(NoRedirect).open(request, timeout=45) as response:
                return json.load(response)
        except OSError as exc:
            if attempt == 2 or (isinstance(exc, HTTPError) and exc.code < 500 and exc.code != 429):
                raise
            time.sleep(2 ** attempt)


def send(rows, preview, recheck=False):
    return post(dict(rows=rows, preview=preview, recheck=recheck))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifact", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    rows = [normalize(entry) for entry in json.loads(args.artifact.read_text(encoding="utf8"))]
    enrich(rows)
    totals = Counter()
    for i in range(0, len(rows), 10):
        totals.update(send(rows[i:i+10], not args.apply))
    print("Applied" if args.apply else "Preview", dict(totals))


if __name__ == "__main__":
    main()
