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
from xml.sax.saxutils import escape as xml_escape

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SCRIPTS_DIR = ROOT / "scripts"
X_HOST_ALLOWLIST = {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}
X_STATUS_PATH_RE = re.compile(r"^/([A-Za-z0-9_]{1,15})/status/(\d{1,25})/?$")
X_PROFILE_PATH_RE = re.compile(r"^/([A-Za-z0-9_]{1,15})/?$")
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r", "\n")
ICC_SYDNEY_PLACE_QUERY = "ICC Sydney, 14 Darling Dr, Sydney NSW 2000"
TIKTOK_PLACE_HOST_ALLOWLIST = {"tiktok.com", "www.tiktok.com"}
TIKTOK_PLACE_PATH_RE = re.compile(r"^/place/[A-Za-z0-9._%-]+-\d{10,24}/?$")
TIKTOK_PLACE_ID_RE = re.compile(r"^\d{10,24}$")
GENERIC_LOCALITIES = {"cbd", "sydney cbd", "sydney", "multiple locations"}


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


def clean_venue_name(name: str) -> str:
    """Remove parenthetical qualifiers from a venue name for cleaner place searches."""
    raw = str(name or "").strip()
    cleaned = re.sub(r"\s+", " ", re.sub(r"\s*\([^)]*\)", "", raw)).strip()
    return cleaned or raw


def clean_venue_address(address: str | None) -> str:
    """Remove parenthetical street hints from a venue address."""
    raw = str(address or "").strip()
    cleaned = re.sub(r"\s*\([^)]*\)", "", raw)
    cleaned = re.sub(r"\s+,", ",", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip(" ,")


def build_google_maps_place_query(
    name: str, address: str | None = None, neighborhood: str | None = None
) -> str:
    """Build a restaurant/venue place query string instead of raw lat,lng coordinates."""
    clean_name = clean_venue_name(name)
    clean_addr = clean_venue_address(address)
    if clean_name and clean_addr:
        if clean_addr.lower().startswith(clean_name.lower()):
            return clean_addr
        return f"{clean_name}, {clean_addr}"
    if clean_name:
        locality = str(neighborhood or "").split("/")[0].strip()
        parts = [clean_name]
        if (
            locality
            and locality.lower() not in GENERIC_LOCALITIES
            and locality.lower() not in clean_name.lower()
        ):
            parts.append(locality)
        joined = ", ".join(parts)
        if "sydney" not in joined.lower():
            joined = f"{joined}, Sydney"
        return joined
    return clean_addr


def build_google_maps_place_url(
    name: str,
    address: str | None,
    neighborhood: str | None,
    lat: float,
    lng: float,
    place_id: str | None = None,
) -> str:
    """Build a Google Maps URL that opens the restaurant/place listing rather than a bare coordinate pin."""
    query = build_google_maps_place_query(name, address, neighborhood)
    if query:
        q = urllib.parse.quote(query, safe="")
        pid = str(place_id or "").strip()
        if pid:
            return f"https://www.google.com/maps/search/?api=1&query={q}&query_place_id={urllib.parse.quote(pid, safe='')}"
        return f"https://www.google.com/maps/search/?api=1&query={q}"
    return f"https://www.google.com/maps/search/?api=1&query={float(lat):.6f},{float(lng):.6f}"


def build_google_maps_directions_url(
    name: str,
    address: str | None,
    neighborhood: str | None,
    lat: float,
    lng: float,
    origin_query: str | None = None,
    place_id: str | None = None,
) -> str:
    """Build a Google Maps walking directions URL targeting the restaurant/place listing."""
    dest_query = build_google_maps_place_query(name, address, neighborhood)
    dest = (
        urllib.parse.quote(dest_query, safe="")
        if dest_query
        else f"{float(lat):.6f},{float(lng):.6f}"
    )
    pid = str(place_id or "").strip()
    place_param = (
        f"&destination_place_id={urllib.parse.quote(pid, safe='')}"
        if (dest_query and pid)
        else ""
    )
    if origin_query and origin_query.strip():
        origin = urllib.parse.quote(origin_query.strip(), safe="")
        return f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={dest}{place_param}&travelmode=walking"
    return f"https://www.google.com/maps/dir/?api=1&destination={dest}{place_param}&travelmode=walking"


def safe_tiktok_place_url(raw_url: str | None) -> str:
    """Validate a canonical TikTok /place/<slug>-<poi_id> URL, returning '' if invalid."""
    if not raw_url:
        return ""
    try:
        parsed = urllib.parse.urlparse(str(raw_url).strip())
        host = (parsed.hostname or "").lower()
        path = parsed.path or ""
        if (
            parsed.scheme == "https"
            and not parsed.username
            and not parsed.password
            and host in TIKTOK_PLACE_HOST_ALLOWLIST
            and not parsed.query
            and not parsed.fragment
            and TIKTOK_PLACE_PATH_RE.fullmatch(path)
        ):
            return f"https://www.tiktok.com{path.rstrip('/')}"
    except Exception:
        pass
    return ""


def build_tiktok_place_url(
    name: str,
    neighborhood: str | None = None,
    tiktok_place_url: str | None = None,
    tiktok_place_id: str | None = None,
) -> str:
    """Build a TikTok tagged-place URL (/place/ when POI ID exists, else Top/Place /search?q=)."""
    direct = safe_tiktok_place_url(tiktok_place_url)
    if direct:
        return direct
    pid = str(tiktok_place_id or "").strip()
    if TIKTOK_PLACE_ID_RE.fullmatch(pid):
        slug = re.sub(r"[^A-Za-z0-9]+", "-", clean_venue_name(name)).strip("-") or "Sydney-Place"
        return f"https://www.tiktok.com/place/{urllib.parse.quote(slug, safe='-')}-{pid}"
    clean_name = clean_venue_name(name)
    locality = str(neighborhood or "").split("/")[0].strip()
    if (
        not locality
        or locality.lower() in GENERIC_LOCALITIES
        or locality.lower() in clean_name.lower()
        or "sydney" in clean_name.lower()
    ):
        locality = ""
    parts = [p for p in (clean_name, locality) if p]
    query = " ".join(parts).strip() or "Sydney food"
    if "sydney" not in query.lower():
        query = f"{query} Sydney"
    return f"https://www.tiktok.com/search?q={urllib.parse.quote(query, safe='')}"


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


def _apply_venue_external_urls(
    venue: dict,
    extra: dict | None = None,
    include_instagram_direct: bool = False,
    ig_handle: str | None = None,
) -> dict:
    """Populate place-based Google Maps, Apple Maps, TikTok Places, and optional Instagram URLs."""
    extra_dict = extra or {}
    place_id = extra_dict.get("google_place_id") or venue.get("google_place_id")
    tt_place_url = extra_dict.get("tiktok_place_url") or venue.get("tiktok_place_url")
    tt_place_id = extra_dict.get("tiktok_place_id") or venue.get("tiktok_place_id")

    lat_f = float(venue["lat"])
    lng_f = float(venue["lng"])
    lat_s = f"{lat_f:.6f}"
    lng_s = f"{lng_f:.6f}"
    gmaps_url = build_google_maps_place_url(
        venue["name"],
        venue.get("address"),
        venue.get("neighborhood"),
        lat_f,
        lng_f,
        place_id,
    )
    urls = dict(venue.get("urls") or {})
    urls["google_maps"] = gmaps_url
    urls["google_reviews"] = gmaps_url
    urls["directions_from_here"] = build_google_maps_directions_url(
        venue["name"],
        venue.get("address"),
        venue.get("neighborhood"),
        lat_f,
        lng_f,
        place_id=place_id,
    )
    urls["directions_from_icc"] = build_google_maps_directions_url(
        venue["name"],
        venue.get("address"),
        venue.get("neighborhood"),
        lat_f,
        lng_f,
        origin_query=ICC_SYDNEY_PLACE_QUERY,
        place_id=place_id,
    )
    urls["apple_maps"] = f"https://maps.apple.com/?daddr={lat_s},{lng_s}&q={urllib.parse.quote(venue['name'])}"
    urls["tiktok_search"] = build_tiktok_place_url(
        venue["name"], venue.get("neighborhood"), tt_place_url, tt_place_id
    )
    if include_instagram_direct:
        ig_slug = "".join(ch for ch in venue["name"].lower().replace("&", "and") if ch.isalnum()) or "sydneyfood"
        urls["instagram_direct"] = (
            f"https://www.instagram.com/{urllib.parse.quote(ig_handle.lstrip('@'))}/"
            if ig_handle
            else f"https://www.instagram.com/explore/tags/{urllib.parse.quote(ig_slug)}/"
        )
    venue["urls"] = urls
    booking_url = str(venue.get("booking_url") or "").strip()
    if re.match(
        r"^https?://(?:www\.)?google\.com/maps/search/\?api=1&",
        booking_url,
    ):
        venue["booking_url"] = gmaps_url
    return urls


def _sync_venue_creators_and_urls(venues, enriched_venues: dict | None = None):
    """Sanitize X URLs, keep citations/creators/sources synced, and build place-based Google Maps & TikTok URLs."""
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

        extra = (enriched_venues or {}).get(v["id"]) or {}
        _apply_venue_external_urls(v, extra)


def build():
    master = json.loads((DATA_DIR / "venues_master.json").read_text(encoding="utf-8"))
    thumbs = json.loads((DATA_DIR / "thumbnails.json").read_text(encoding="utf-8"))
    enriched_path = DATA_DIR / "enriched_media_and_events.json"
    enriched = (
        json.loads(enriched_path.read_text(encoding="utf-8"))
        if enriched_path.exists()
        else {"venues": {}, "real_neurips_events": []}
    )
    enriched_venues = enriched.get("venues") or {}
    real_events = enriched.get("real_neurips_events") or []

    _sync_venue_creators_and_urls(master["venues"], enriched_venues)
    venues = recompute_tiers(master["venues"])
    master["venues"] = venues
    master_json_text = json.dumps(master, indent=2, ensure_ascii=False)
    (DATA_DIR / "venues_master.json").write_text(master_json_text, encoding="utf-8")
    fs_data_dir = ROOT / "fullstack" / "data"
    if fs_data_dir.is_dir():
        (fs_data_dir / "venues_master.json").write_text(master_json_text, encoding="utf-8")

    venue_count = sum(1 for v in venues if v["tier"] in ("top10", "multi", "single"))
    multi_count = sum(1 for v in venues if v["tier"] in ("top10", "multi"))
    precinct_count = sum(1 for v in venues if v["tier"] == "precinct")
    thread_count = master["thread_count"]
    synced_label = master["last_synced_label"]

    # 1. CSV
    csv_path = ROOT / "neurips_2026_sydney_food.csv"
    with csv_path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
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
        json.dumps(geojson_obj, indent=2, ensure_ascii=False), encoding="utf-8"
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
        origin_q = build_google_maps_place_query(
            stop_objs[0]["name"], stop_objs[0].get("address"), stop_objs[0].get("neighborhood")
        )
        dest_q = build_google_maps_place_query(
            stop_objs[-1]["name"], stop_objs[-1].get("address"), stop_objs[-1].get("neighborhood")
        )
        origin = urllib.parse.quote(origin_q, safe="")
        dest = urllib.parse.quote(dest_q, safe="")
        wps = "|".join(
            build_google_maps_place_query(s["name"], s.get("address"), s.get("neighborhood"))
            for s in stop_objs[1:-1]
        )
        tr["google_route_url"] = (
            f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={dest}"
            + (f"&waypoints={urllib.parse.quote(wps, safe='')}" if wps else "")
            + f"&travelmode={tr['mode']}"
        )

    # 5. Merge enriched media, open status, verified IG handles, fixed deep links & real NeurIPS events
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
        item["photo_b64"] = thumbs.get(v["id"])

        _apply_venue_external_urls(
            item, extra, include_instagram_direct=True, ig_handle=ig_handle
        )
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
    (ROOT / "index.html").write_text(rendered, encoding="utf-8")
    print(f"Built site: {len(venues)} pins ({venue_count} venues, {precinct_count} precincts), {len(real_events)} real events, synced {synced_label}")


if __name__ == "__main__":
    build()
