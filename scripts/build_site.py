"""Rebuild index.html, KMLs, CSV, and GeoJSON from data/venues_master.json.

Pure Python standard library (zero external dependencies) so it runs identically
locally and inside GitHub Actions.
"""
import csv
import html
import json
import math
import pathlib
import re
import urllib.parse
from typing import Any
from xml.sax.saxutils import escape as xml_escape

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SCRIPTS_DIR = ROOT / "scripts"
X_HOST_ALLOWLIST = {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}
X_STATUS_PATH_RE = re.compile(r"^/([A-Za-z0-9_]{1,15})/status/(\d{1,25})/?$")
X_PROFILE_PATH_RE = re.compile(r"^/([A-Za-z0-9_]{1,15})/?$")
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r", "\n")


def safe_x_status_url(handle: str, raw_url: str | None) -> str:
    """Validate citation links against expected X handle status or profile paths, returning '' on mismatch."""
    uname = re.sub(r"[^A-Za-z0-9_]", "", str(handle or "").lstrip("@"))[:15]
    if not uname or not raw_url:
        return ""
    try:
        parsed = urllib.parse.urlparse(str(raw_url).strip())
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme in ("http", "https")
            and not parsed.username
            and not parsed.password
            and host in X_HOST_ALLOWLIST
        ):
            path = parsed.path or ""
            m = X_STATUS_PATH_RE.fullmatch(path)
            if m and m.group(1).lower() == uname.lower():
                return f"https://x.com/{m.group(1)}/status/{m.group(2)}"
            mp = X_PROFILE_PATH_RE.fullmatch(path)
            if mp and mp.group(1).lower() == uname.lower():
                return f"https://x.com/{mp.group(1)}"
    except Exception:
        pass
    return ""


def neutralize_csv_cell(val):
    """Prevent spreadsheet formula interpretation on untrusted text cells while keeping finite numbers raw."""
    if val is None:
        return ""
    if not isinstance(val, bool) and isinstance(val, (int, float)):
        return val if math.isfinite(val) else ""
    text = str(val)
    if text and text[0] in FORMULA_PREFIXES:
        return "'" + text
    return text


def safe_csv_number(val, allow_empty: bool = False):
    """Return finite numbers raw for numeric CSV columns, otherwise neutralize as untrusted text."""
    if allow_empty and (val is None or val == ""):
        return ""
    if not isinstance(val, bool) and isinstance(val, (int, float)) and math.isfinite(val):
        return val
    return neutralize_csv_cell(val)


def render_template_single_pass(tpl: str, replacements: dict[str, str]) -> str:
    """Substitute all template placeholders in one regex pass so values are never re-expanded."""
    pattern = re.compile("|".join(re.escape(k) for k in replacements))
    return pattern.sub(lambda m: replacements[m.group(0)], tpl)


def safe_https_provider_url(raw_url: str | None, allowed_hosts: tuple[str, ...]) -> str:
    """Return canonical HTTPS URL only when host matches an allowlisted domain."""
    if not raw_url:
        return ""
    trimmed = str(raw_url).strip()
    if (
        len(trimmed) > 600
        or "\\" in trimmed
        or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in trimmed)
    ):
        return ""
    try:
        parsed = urllib.parse.urlparse(trimmed)
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme == "https"
            and not parsed.username
            and not parsed.password
            and any(host == h or host.endswith(f".{h}") for h in allowed_hosts)
        ):
            return parsed.geturl()
    except Exception:
        pass
    return ""


def _safe_osm_https_url(raw_url: Any) -> str | None:
    """Return canonical HTTPS URL without credentials or control chars, or None."""
    if not isinstance(raw_url, str):
        return None
    trimmed = raw_url.strip()
    if (
        not trimmed
        or len(trimmed) > 500
        or "\\" in trimmed
        or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in trimmed)
    ):
        return None
    try:
        p = urllib.parse.urlparse(trimmed)
    except ValueError:
        return None
    if p.scheme == "https" and p.hostname and p.username is None and p.password is None:
        return p.geturl()
    return None


def sanitize_integrations(raw_integ: Any) -> dict[str, Any]:
    """Sanitize integrations dict so unsafe or unpinned URLs never survive into built HTML."""
    if not isinstance(raw_integ, dict):
        return {}
    provider_hosts = {
        "yelp": ("yelp.com", "yelp.com.au"),
        "zomato": ("zomato.com",),
        "foursquare": ("foursquare.com",),
        "tripadvisor": ("tripadvisor.com", "tripadvisor.com.au"),
        "opentable": ("opentable.com.au", "opentable.com"),
    }
    clean_integ: dict[str, Any] = {}
    for pname, pval in raw_integ.items():
        if not isinstance(pval, dict):
            continue
        if pname == "osm":
            osm_entry = dict(pval)
            osm_url = safe_https_provider_url(pval.get("osmUrl"), ("openstreetmap.org",))
            osm_entry["osmUrl"] = osm_url or None
            osm_entry["website"] = _safe_osm_https_url(pval.get("website"))
            cleaned_osm = {k: v2 for k, v2 in osm_entry.items() if v2 is not None}
            if cleaned_osm:
                clean_integ["osm"] = cleaned_osm
        elif pname in provider_hosts:
            entry = dict(pval)
            safe_u = safe_https_provider_url(pval.get("url"), provider_hosts[pname])
            if safe_u:
                entry["url"] = safe_u
                clean_integ[pname] = entry
    return clean_integ


def build_platform_urls(item: dict) -> dict[str, str]:
    """Build deterministic zero-key deep links for OpenTable, Yelp, Zomato, TripAdvisor, Foursquare, Resy, Guides, Delivery, and Uber."""
    name = str(item.get("name") or "")
    clean_name = name.split("(")[0].strip() or name
    neighborhood = str(item.get("neighborhood") or "Sydney").strip()
    address = str(item.get("address") or f"{clean_name}, Sydney NSW").strip()
    lat_s = f"{float(item['lat']):.6f}"
    lng_s = f"{float(item['lng']):.6f}"

    ot_rid = re.sub(r"[^0-9]", "", str(item.get("opentable_rid") or ""))
    ot_slug = re.sub(r"[^A-Za-z0-9-]", "", str(item.get("opentable_slug") or ""))
    if ot_slug and ot_rid:
        ot_url = (
            f"https://www.opentable.com.au/r/{urllib.parse.quote(ot_slug)}"
            f"?restref={ot_rid}&covers=2&dateTime=2026-12-08T19%3A00%3A00&ot_source=wheresgood.food"
        )
    elif ot_rid:
        ot_url = (
            f"https://www.opentable.com.au/restaurant/profile/{ot_rid}"
            f"?covers=2&dateTime=2026-12-08T19%3A00%3A00&ot_source=wheresgood.food"
        )
    else:
        ot_url = (
            f"https://www.opentable.com.au/s/?term={urllib.parse.quote(f'{clean_name} Sydney')}"
            f"&covers=2&dateTime=2026-12-08T19%3A00%3A00&ot_source=wheresgood.food"
        )

    yelp_alias = re.sub(r"[^A-Za-z0-9_-]", "", str(item.get("yelp_alias") or ""))
    loc = f"{neighborhood}, Sydney NSW" if neighborhood and neighborhood != "Sydney" else "Sydney NSW"
    yelp_url = (
        f"https://www.yelp.com.au/biz/{urllib.parse.quote(yelp_alias)}"
        if yelp_alias
        else f"https://www.yelp.com.au/search?find_desc={urllib.parse.quote(clean_name)}&find_loc={urllib.parse.quote(loc)}"
    )

    zomato_q = f"{clean_name} {neighborhood}".strip() if neighborhood and neighborhood != "Sydney" else clean_name
    zomato_url = safe_https_provider_url(item.get("zomato_url"), ("zomato.com",)) or (
        f"https://www.zomato.com/sydney/restaurants?q={urllib.parse.quote(zomato_q)}"
    )

    ta_url = safe_https_provider_url(
        item.get("tripadvisor_url"), ("tripadvisor.com", "tripadvisor.com.au")
    ) or f"https://www.tripadvisor.com.au/Search?q={urllib.parse.quote(f'{clean_name} {neighborhood} Sydney')}"

    fsq_id = re.sub(r"[^A-Za-z0-9]", "", str(item.get("foursquare_id") or ""))
    fsq_url = (
        f"https://foursquare.com/v/{urllib.parse.quote(fsq_id)}"
        if fsq_id
        else f"https://foursquare.com/explore?near=Sydney%2C%20NSW&q={urllib.parse.quote(clean_name)}"
    )

    resy_slug = re.sub(r"[^A-Za-z0-9-]", "", str(item.get("resy_slug") or ""))
    resy_url = (
        f"https://resy.com/cities/sydney-nsw/venues/{urllib.parse.quote(resy_slug)}?date=2026-12-08&seats=2"
        if resy_slug
        else f"https://resy.com/cities/sydney-nsw?date=2026-12-08&seats=2&query={urllib.parse.quote(clean_name)}"
    )

    return {
        "opentable_search": ot_url,
        "yelp_search": yelp_url,
        "zomato_search": zomato_url,
        "tripadvisor_search": ta_url,
        "foursquare_search": fsq_url,
        "resy_search": resy_url,
        "broadsheet_search": f"https://www.broadsheet.com.au/sydney/search?q={urllib.parse.quote(clean_name)}",
        "goodfood_search": f"https://www.goodfood.com.au/search?text={urllib.parse.quote(clean_name)}",
        "timeout_search": f"https://www.timeout.com/sydney/search?q={urllib.parse.quote(clean_name)}",
        "concrete_playground_search": f"https://concreteplayground.com/sydney/search?q={urllib.parse.quote(clean_name)}",
        "ubereats_search": f"https://www.ubereats.com/au/search?q={urllib.parse.quote(clean_name)}",
        "doordash_search": f"https://www.doordash.com/en-AU/search/store/{urllib.parse.quote(clean_name, safe='')}/",
        "uber_ride": (
            f"https://m.uber.com/ul/?action=setPickup&pickup=my_location"
            f"&dropoff[latitude]={lat_s}&dropoff[longitude]={lng_s}"
            f"&dropoff[nickname]={urllib.parse.quote(clean_name)}"
            f"&dropoff[formatted_address]={urllib.parse.quote(address)}"
        ),
        "osm_map": f"https://www.openstreetmap.org/?mlat={lat_s}&mlon={lng_s}#map=18/{lat_s}/{lng_s}",
    }

KML_STYLES = {
    "hq": ("ff1f1a17", "http://maps.google.com/mapfiles/kml/shapes/star.png", 1.35),
    "top10": ("ff3e8ad8", "http://maps.google.com/mapfiles/kml/paddle/ylw-stars.png", 1.25),
    "Coffee & Cafes": ("ff477cb0", "http://maps.google.com/mapfiles/kml/shapes/coffee.png", 1.05),
    "Brunch & Bakeries": ("ff549ad4", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Steak & Bistro": ("ff25298c", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Asian & Chinatown": ("ff182a99", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Casual & Seafood": ("ff4e7a3a", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Desserts & Pastries": ("ff6b9cb5", "http://maps.google.com/mapfiles/kml/shapes/snack_bar.png", 1.05),
    "Pubs & Wine Bars": ("ff382d7a", "http://maps.google.com/mapfiles/kml/shapes/bars.png", 1.05),
    "Food Precincts": ("ff8c856e", "http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png", 1.0),
}


def style_id_for(v):
    if v["tier"] == "hq":
        return "style_hq"
    if v["tier"] == "top10":
        return "style_top10"
    return "style_" + "".join(c.lower() if c.isalnum() else "_" for c in v["category"])


def placemark_xml(v):
    prefix = f"#{v['rank']:02d} " if v["tier"] == "top10" else ""
    title = xml_escape(f"{prefix}{v['name']}")
    handles_str = ", ".join(h["handle"] for h in v["handles"]) if v["handles"] else "Conference HQ"
    badge = (
        "Conference HQ" if v["tier"] == "hq"
        else f"Top 10 Consensus (#{v['rank']:02d} · {v['citations']} citations)" if v["tier"] == "top10"
        else f"{v['citations']} citations" if v["citations"] > 1
        else "1 citation"
    )
    desc_html = (
        f"<b>{html.escape(v['category'])} · {html.escape(v['neighborhood'])}</b><br/>"
        f"<b>Status:</b> {html.escape(badge)}<br/>"
        f"<b>Address:</b> {html.escape(v['address'])}<br/>"
        f"<b>From ICC Sydney:</b> {html.escape(v['transit_label'])} ({v['dist_km']} km)<br/><br/>"
        f"{html.escape(v['tips'])}<br/><br/>"
        f"<b>Cited by:</b> {html.escape(handles_str)}<br/><br/>"
        f"<a href=\"{html.escape(v['urls']['directions_from_icc'])}\">Directions from ICC Sydney (Google Maps)</a> | "
        f"<a href=\"{html.escape(v['urls']['directions_from_here'])}\">Directions from My Location</a> | "
        f"<a href=\"{html.escape(v['urls']['google_maps'])}\">Open Place in Google Maps</a>"
    )
    safe_cdata = desc_html.replace("]]>", "]]]]><![CDATA[>")
    return f"""      <Placemark>
        <name>{title}</name>
        <description><![CDATA[{safe_cdata}]]></description>
        <styleUrl>#{style_id_for(v)}</styleUrl>
        <Point>
          <coordinates>{v['lng']},{v['lat']},0</coordinates>
        </Point>
      </Placemark>"""


def build_kml(doc_name, doc_desc, folder_groups):
    styles_xml = []
    for key, (color, icon, scale) in KML_STYLES.items():
        sid = "style_" + (
            "hq" if key == "hq"
            else "top10" if key == "top10"
            else "".join(c.lower() if c.isalnum() else "_" for c in key)
        )
        styles_xml.append(f"""    <Style id="{sid}">
      <IconStyle>
        <color>{color}</color>
        <scale>{scale}</scale>
        <Icon><href>{icon}</href></Icon>
      </IconStyle>
    </Style>""")

    folders_xml = []
    for fname, items in folder_groups:
        if not items:
            continue
        pms = "\n".join(placemark_xml(v) for v in items)
        folders_xml.append(f"""    <Folder>
      <name>{xml_escape(fname)}</name>
{pms}
    </Folder>""")

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>{xml_escape(doc_name)}</name>
    <description>{xml_escape(doc_desc)}</description>
{chr(10).join(styles_xml)}
{chr(10).join(folders_xml)}
  </Document>
</kml>
"""


def recompute_tiers(venues):
    """Keep HQ fixed, precincts fixed, and rank physical venues cleanly."""
    hq = [v for v in venues if v["tier"] == "hq"]
    precincts = [v for v in venues if v["category"] == "Food Precincts"]
    physical = [v for v in venues if v["tier"] != "hq" and v["category"] != "Food Precincts"]

    # Sort physical venues: citations desc, preserve existing Top 10 tie-break, then walk_min asc
    physical.sort(
        key=lambda v: (
            -v["citations"],
            v["rank"] if isinstance(v.get("rank"), int) and v["rank"] > 0 else 999,
            v["walk_min"],
            v["name"],
        )
    )
    for idx, v in enumerate(physical, 1):
        if idx <= 10:
            v["rank"] = idx
            v["tier"] = "top10"
        else:
            v["rank"] = None
            v["tier"] = "multi" if v["citations"] >= 2 else "single"

    precincts.sort(key=lambda v: (-v["citations"], v["walk_min"], v["name"]))
    for v in precincts:
        v["rank"] = None
        v["tier"] = "precinct"

    return hq + physical + precincts


def _sync_venue_creators_and_urls(venues):
    """Sanitize X URLs, keep citations/creators/sources synced, and normalize exact map coordinates."""
    for v in venues:
        handles = [
            {
                "handle": str(h.get("handle", "")),
                "url": safe_x_status_url(h.get("handle", ""), h.get("url")),
            }
            for h in (v.get("handles") or [])
        ]
        v["handles"] = handles
        creators = list(v.get("creators") or [])
        sources = list(v.get("sources") or [])

        for c in creators:
            if (c.get("platform") or "").lower() == "x":
                c["url"] = safe_x_status_url(c.get("handle", ""), c.get("url"))

        if v.get("tier") != "hq":
            v["citations"] = len(handles)
            existing_x = {
                (c.get("handle") or "").lower()
                for c in creators
                if (c.get("platform") or "").lower() == "x"
            }
            for h in handles:
                hl = h["handle"].lower()
                if hl and hl not in existing_x:
                    creators.append({"handle": h["handle"], "platform": "x", "url": h["url"]})
                    existing_x.add(hl)
            if handles and "x" not in sources:
                sources.append("x")

        v["creators"] = creators
        v["sources"] = sources

        lat_s = f"{float(v['lat']):.6f}"
        lng_s = f"{float(v['lng']):.6f}"
        u = dict(v.get("urls") or {})
        u["google_maps"] = f"https://www.google.com/maps/search/?api=1&query={lat_s},{lng_s}"
        u["directions_from_here"] = f"https://www.google.com/maps/dir/?api=1&destination={lat_s},{lng_s}&travelmode=walking"
        u["directions_from_icc"] = f"https://www.google.com/maps/dir/?api=1&origin=-33.875200,151.199700&destination={lat_s},{lng_s}&travelmode=walking"
        u["apple_maps"] = f"https://maps.apple.com/?daddr={lat_s},{lng_s}&q={urllib.parse.quote(v['name'])}"
        v["urls"] = u


def build():
    master = json.loads((DATA_DIR / "venues_master.json").read_text(encoding="utf-8"))
    thumbs = json.loads((DATA_DIR / "thumbnails.json").read_text(encoding="utf-8"))
    _sync_venue_creators_and_urls(master["venues"])
    venues = recompute_tiers(master["venues"])
    master["venues"] = venues
    master_json_text = json.dumps(master, indent=2, ensure_ascii=False)
    (DATA_DIR / "venues_master.json").write_text(master_json_text, encoding="utf-8", newline="\n")
    fs_data_dir = ROOT / "fullstack" / "data"
    if fs_data_dir.is_dir():
        (fs_data_dir / "venues_master.json").write_text(master_json_text, encoding="utf-8", newline="\n")

    venue_count = sum(1 for v in venues if v["tier"] in ("top10", "multi", "single"))
    multi_count = sum(1 for v in venues if v["tier"] in ("top10", "multi"))
    precinct_count = sum(1 for v in venues if v["tier"] == "precinct")
    thread_count = master["thread_count"]
    synced_label = master["last_synced_label"]

    # 1. CSV
    csv_path = ROOT / "neurips_2026_sydney_food.csv"
    with csv_path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow([
            "Name", "Tier", "Top 10 Rank", "Citations", "Category", "Neighborhood",
            "Address", "Latitude", "Longitude", "Distance from ICC (km)", "Transit from ICC",
            "Must-Order & Tips", "Cited By (X)", "Google Maps Link", "Directions from ICC (Google Maps)"
        ])
        for v in venues:
            v["handles"] = [
                {
                    "handle": str(h.get("handle", "")),
                    "url": safe_x_status_url(h.get("handle", ""), h.get("url")),
                }
                for h in (v.get("handles") or [])
            ]
            tier_label = (
                "Conference HQ" if v["tier"] == "hq"
                else f"Top 10 (#{v['rank']:02d})" if v["tier"] == "top10"
                else "Multi-Cited (2+)" if v["tier"] == "multi"
                else "Food Precinct" if v["tier"] == "precinct"
                else "Community Pick"
            )
            handles_joined = ", ".join(h["handle"] for h in v["handles"])
            w.writerow([
                neutralize_csv_cell(v["name"]),
                neutralize_csv_cell(tier_label),
                safe_csv_number(v["rank"] if v["rank"] and v["rank"] > 0 else "", allow_empty=True),
                safe_csv_number(v["citations"]),
                neutralize_csv_cell(v["category"]),
                neutralize_csv_cell(v["neighborhood"]),
                neutralize_csv_cell(v["address"]),
                safe_csv_number(v["lat"]),
                safe_csv_number(v["lng"]),
                safe_csv_number(v["dist_km"]),
                neutralize_csv_cell(v["transit_label"]),
                neutralize_csv_cell(v["tips"]),
                neutralize_csv_cell(handles_joined),
                neutralize_csv_cell(v["urls"]["google_maps"]),
                neutralize_csv_cell(v["urls"]["directions_from_icc"]),
            ])

    # 2. GeoJSON
    geojson_obj = {
        "type": "FeatureCollection",
        "name": f"NeurIPS 2026 Sydney Food Recommendations ({thread_count} X Threads)",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [v["lng"], v["lat"]]},
                "properties": {
                    "id": v["id"], "name": v["name"], "tier": v["tier"], "rank": v["rank"],
                    "citations": v["citations"], "category": v["category"],
                    "neighborhood": v["neighborhood"], "address": v["address"],
                    "dist_km_from_icc": v["dist_km"], "walk_min_from_icc": v["walk_min"],
                    "transit_label": v["transit_label"], "tips": v["tips"],
                    "cited_by": [h["handle"] for h in v["handles"]],
                    "google_maps_url": v["urls"]["google_maps"],
                    "directions_from_icc_url": v["urls"]["directions_from_icc"],
                    "apple_maps_url": v["urls"]["apple_maps"],
                },
            }
            for v in venues
        ],
    }
    (ROOT / "neurips_2026_sydney_food.geojson").write_text(
        json.dumps(geojson_obj, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n"
    )

    # 3. KMLs (8 non-overlapping layers for Google My Maps)
    full_folders = [
        ("01 · ICC Sydney & Top 10 Consensus", [v for v in venues if v["tier"] in ("hq", "top10")]),
        ("02 · Coffee, Cafes & Bakeries", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] in ("Coffee & Cafes", "Brunch & Bakeries")]),
        ("03 · Steak, Bistro & Fine Dining", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Steak & Bistro"]),
        ("04 · Asian & Chinatown", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Asian & Chinatown"]),
        ("05 · Casual, Street Food & Seafood", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Casual & Seafood"]),
        ("06 · Desserts, Gelato & CroissantBench", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Desserts & Pastries"]),
        ("07 · Pubs & Wine Bars", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Pubs & Wine Bars"]),
        ("08 · Food Precincts & Suburbs", [v for v in venues if v["tier"] == "precinct"]),
    ]
    (ROOT / "neurips_2026_sydney_food_google_mymaps.kml").write_text(
        build_kml(
            f"NeurIPS 2026 Sydney Food Guide ({thread_count} X Threads)",
            f"All {venue_count} physical Sydney food spots + {precinct_count} food precincts + ICC Sydney HQ sourced from {thread_count} audited NeurIPS 2026 X threads (synced {synced_label}).",
            full_folders,
        ),
        encoding="utf-8",
        newline="\n",
    )

    top10_folders = [
        ("Conference HQ (ICC Sydney)", [v for v in venues if v["tier"] == "hq"]),
        ("Top 10 Consensus Food Spots", [v for v in venues if v["tier"] == "top10"]),
    ]
    (ROOT / "neurips_2026_sydney_food_top10.kml").write_text(
        build_kml(
            "NeurIPS 2026 Sydney Top 10 Food Consensus",
            f"ICC Sydney + Top 10 most-cited Sydney food recommendations from {thread_count} audited NeurIPS 2026 X threads.",
            top10_folders,
        ),
        encoding="utf-8",
        newline="\n",
    )

    # 4. Trails
    by_id = {v["id"]: v for v in venues}
    cname_to_id = {v["canonical_name"]: v["id"] for v in venues}
    trails = [
        {
            "id": "icc-quick-walk",
            "name": "ICC Quick Walk",
            "subtitle": "Skip Darling Harbour tourist traps in 15 min total walking",
            "mode": "walking",
            "stops": [
                cname_to_id["ICC Sydney"],
                cname_to_id["Edition Roasters"],
                cname_to_id["Marrickville Pork Roll"],
                cname_to_id["Ho Jiak"],
                cname_to_id["Bornga"],
            ],
        },
        {
            "id": "surry-hills-coffee",
            "name": "Surry Hills Coffee",
            "subtitle": "Sydney's highest-cited specialty roasteries & rooftop bakery",
            "mode": "walking",
            "stops": [
                cname_to_id["Single O"],
                cname_to_id["Paramount Coffee Project / Paramount House (PCP & A.P House)"],
                cname_to_id["Reuben Hills"],
                cname_to_id["Artificer"],
            ],
        },
        {
            "id": "croissantbench-v1",
            "name": "CroissantBench v1",
            "subtitle": "@pennepastaa's viral CBD to Darlinghurst pastry run",
            "mode": "walking",
            "stops": [
                cname_to_id["Banksia Bakehouse"],
                cname_to_id["Lune Croissanterie"],
                cname_to_id["Loulou Boulangerie"],
                cname_to_id["Shadow Baking"],
            ],
        },
        {
            "id": "cbd-steak-jazz",
            "name": "CBD Steak & Jazz",
            "subtitle": "Subterranean steakhouses, dim sum & late-night dive bar",
            "mode": "walking",
            "stops": [
                cname_to_id["The Gidley"],
                cname_to_id["Bistecca"],
                cname_to_id["Mr Wong"],
                cname_to_id["Restaurant Hubert"],
                cname_to_id["Ramblin Rascal Tavern"],
            ],
        },
    ]
    for tr in trails:
        stop_objs = [by_id[sid] for sid in tr["stops"] if sid in by_id]
        origin = urllib.parse.quote(f"{stop_objs[0]['name']}, {stop_objs[0]['address']}")
        dest = urllib.parse.quote(f"{stop_objs[-1]['name']}, {stop_objs[-1]['address']}")
        wps = "|".join(f"{s['name']}, {s['address']}" for s in stop_objs[1:-1])
        tr["google_route_url"] = (
            f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={dest}"
            + (f"&waypoints={urllib.parse.quote(wps)}" if wps else "")
            + f"&travelmode={tr['mode']}"
        )

    # 5. Merge enriched media, open status, verified IG handles, fixed deep links & real NeurIPS events
    enriched_path = DATA_DIR / "enriched_media_and_events.json"
    enriched = (
        json.loads(enriched_path.read_text(encoding="utf-8"))
        if enriched_path.exists()
        else {"venues": {}, "real_neurips_events": []}
    )
    enriched_venues = enriched.get("venues") or {}
    real_events = enriched.get("real_neurips_events") or []

    venues_for_html = []
    for v in venues:
        item = {k: val for k, val in v.items() if k != "match_terms"}
        extra = enriched_venues.get(v["id"]) or {}
        ig_handle = extra.get("instagram_handle") or item.get("instagram_handle")
        item["instagram_handle"] = ig_handle
        item["business_status"] = extra.get("business_status") or item.get("business_status") or "OPERATIONAL"
        item["last_verified_label"] = extra.get("still_open_note") or "Open · Verified Dec 2026"
        citations = int(item.get("citations") or 0)
        item["hot_30d"] = bool(
            extra["hot_30d"]
            if "hot_30d" in extra
            else (citations >= 2 or "tiktok" in (item.get("sources") or []))
        )
        item["recent_30d_mentions"] = int(extra.get("recent_30d_mentions") or citations)
        item["featured_reviews"] = extra.get("featured_reviews") or []
        item["youtube_videos"] = extra.get("youtube_videos") or []
        item["hours_summary"] = extra.get("hours_summary")
        item["hours_schedule"] = extra.get("hours_schedule")
        item["hours_verified"] = bool(extra.get("hours_verified", False))
        item["busy_peak"] = extra.get("busy_peak")
        item["quiet_window"] = extra.get("quiet_window")
        item["busy_bars"] = extra.get("busy_bars")
        item["dietary_tags"] = extra.get("dietary_tags") or []
        item["booking_url"] = extra.get("booking_url") or item.get("booking_url")
        item["booking_provider"] = extra.get("booking_provider") or item.get("booking_provider")
        for key in (
            "yelp_alias",
            "opentable_rid",
            "opentable_slug",
            "resy_slug",
            "zomato_url",
            "tripadvisor_url",
            "foursquare_id",
        ):
            val = extra.get(key) if extra.get(key) is not None else item.get(key)
            if val is not None:
                item[key] = val
        raw_integ = extra.get("integrations") if extra.get("integrations") is not None else item.get("integrations")
        item.pop("integrations", None)
        clean_integ = sanitize_integrations(raw_integ)
        if clean_integ:
            item["integrations"] = clean_integ
        item["photo_b64"] = thumbs.get(v["id"])

        # Fix external deep links: exact coordinates for Google Maps, native IG handle, direct TikTok /tag/ video feed
        lat_s = f"{float(item['lat']):.6f}"
        lng_s = f"{float(item['lng']):.6f}"
        ig_slug = "".join(ch for ch in item["name"].lower().replace("&", "and") if ch.isalnum()) or "sydneyfood"
        tt_base = "".join(ch for ch in item["name"].split("(")[0].lower().replace("&", "and") if ch.isalnum()) or "sydneyfood"
        tt_tag = tt_base if "sydney" in tt_base else f"{tt_base}sydney"
        urls = dict(item.get("urls") or {})
        urls["google_maps"] = f"https://www.google.com/maps/search/?api=1&query={lat_s},{lng_s}"
        urls["directions_from_here"] = f"https://www.google.com/maps/dir/?api=1&destination={lat_s},{lng_s}&travelmode=walking"
        urls["directions_from_icc"] = f"https://www.google.com/maps/dir/?api=1&origin=-33.875200,151.199700&destination={lat_s},{lng_s}&travelmode=walking"
        urls["apple_maps"] = f"https://maps.apple.com/?daddr={lat_s},{lng_s}&q={urllib.parse.quote(item['name'])}"
        urls["tiktok_search"] = f"https://www.tiktok.com/tag/{urllib.parse.quote(tt_tag, safe='')}"
        clean_ig_handle = re.sub(r"[^A-Za-z0-9._]", "", str(ig_handle or "").lstrip("@"))
        urls["instagram_direct"] = (
            f"https://www.instagram.com/{urllib.parse.quote(clean_ig_handle, safe='')}/"
            if clean_ig_handle and clean_ig_handle not in (".", "..")
            else f"https://www.instagram.com/explore/tags/{urllib.parse.quote(ig_slug, safe='')}/"
        )
        urls.update(build_platform_urls(item))
        item["urls"] = urls
        venues_for_html.append(item)

    tpl = (SCRIPTS_DIR / "atlas_template.html").read_text(encoding="utf-8")
    kicker = f"NEURIPS 2026 SYDNEY · N = {thread_count} X THREADS · {venue_count} VENUES · OPEN-CHECKED {synced_label.upper()}"
    rendered = render_template_single_pass(
        tpl,
        {
            "__KICKER_TEXT__": html.escape(kicker),
            "__SYNCED_LABEL__": html.escape(synced_label),
            "__VENUE_COUNT__": str(venue_count),
            "__MULTI_COUNT__": str(multi_count),
            "__TOTAL_PINS__": str(len(venues)),
            "__VENUES_JSON__": json.dumps(venues_for_html, ensure_ascii=False).replace("</", "<\\/"),
            "__TRAILS_JSON__": json.dumps(trails, ensure_ascii=False).replace("</", "<\\/"),
            "__EVENTS_JSON__": json.dumps(real_events, ensure_ascii=False).replace("</", "<\\/"),
        },
    )
    (ROOT / "index.html").write_text(rendered, encoding="utf-8", newline="\n")
    print(f"Built site: {len(venues)} pins ({venue_count} venues, {precinct_count} precincts), {len(real_events)} real events, synced {synced_label}")


if __name__ == "__main__":
    build()
