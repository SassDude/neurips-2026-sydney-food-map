"""Render 1200x675 full-map PNG cards for X creator spotlights and batch roundups.

Uses Pillow + Python stdlib only, with strict Esri ArcGIS Light Gray Canvas tile
URL allowlisting, no-redirect HTTP fetches, bounded response reads, Web Mercator
auto-fit across ALL creator picks, collision-avoiding labels, and offline vector-grid fallback.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import io
import math
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

CARD_W = 1200
CARD_H = 675
LEFT_COL_W = 430
MAP_X = 430
MAP_Y = 18
MAP_W = 752
MAP_H = 639

MAX_TILE_BYTES = 512 * 1024
TILE_SIZE = 256
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS

ALLOWED_TILE_HOSTS = frozenset({
    "server.arcgisonline.com",
})

ESRI_TILE_LAYERS = {
    "base": "Canvas/World_Light_Gray_Base",
    "reference": "Canvas/World_Light_Gray_Reference",
}

CITY_HUBS = {
    "sydney": {
        "name": "Sydney",
        "pill": "SYDNEY · NEURIPS 26",
        "hub_label": "ICC",
        "lat": -33.8752,
        "lng": 151.1997,
        "path_prefix": "",
    },
    "melbourne": {
        "name": "Melbourne",
        "pill": "MELBOURNE · ATLAS",
        "hub_label": "CBD",
        "lat": -37.8183,
        "lng": 144.9671,
        "path_prefix": "/melbourne",
    },
}

FONT_CANDIDATES_BOLD = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "C:/Windows/Fonts/segoeuib.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
)

FONT_CANDIDATES_REGULAR = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
)


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Refuse HTTP redirects so tile fetches never follow off-origin redirects."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url,
            code,
            f"Redirects are blocked for basemap tiles ({code})",
            headers,
            fp,
        )


NO_REDIRECT_OPENER = urllib.request.build_opener(NoRedirectHandler)


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Load a TrueType font across Linux, Windows, and macOS with bitmap fallback."""
    candidates = FONT_CANDIDATES_BOLD if bold else FONT_CANDIDATES_REGULAR
    for path_str in candidates:
        p = pathlib.Path(path_str)
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def measure_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
) -> tuple[int, int, int, int]:
    """Return (x_offset, y_offset, width, height) compatible with Pillow 9.4 and 10+."""
    left, top, right, bottom = draw.textbbox((0, 0), text, font=font)
    return left, top, max(0, right - left), max(0, bottom - top)


def truncate_to_width(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
) -> str:
    """Truncate text with ellipsis so rendered width stays within max_width pixels."""
    clean = " ".join((text or "").split()).strip()
    if not clean:
        return ""
    if measure_text(draw, clean, font)[2] <= max_width:
        return clean
    lo, hi = 1, len(clean)
    best = clean[0]
    while lo <= hi:
        mid = (lo + hi) // 2
        candidate = clean[:mid].rstrip() + "…"
        if measure_text(draw, candidate, font)[2] <= max_width:
            best = candidate
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def build_tile_url(z: int, x: int, y: int, *, layer: str = "base") -> str:
    """Build a strictly validated Esri ArcGIS Light Gray Canvas tile URL (/{z}/{y}/{x})."""
    if isinstance(z, bool) or isinstance(x, bool) or isinstance(y, bool):
        raise ValueError("Tile coordinates must be integers")
    if not (0 <= z <= 16):
        raise ValueError(f"Tile zoom out of bounds: {z}")
    limit = 1 << z
    if not (0 <= x < limit and 0 <= y < limit):
        raise ValueError(f"Tile coordinates out of range for zoom {z}: ({x}, {y})")
    if layer not in ESRI_TILE_LAYERS:
        raise ValueError(f"Disallowed tile layer: {layer}")
    service = ESRI_TILE_LAYERS[layer]
    url = f"https://server.arcgisonline.com/ArcGIS/rest/services/{service}/MapServer/tile/{z}/{y}/{x}"
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in ALLOWED_TILE_HOSTS:
        raise ValueError(f"Disallowed tile URL: {url}")
    return url


def _fetch_single_tile_url(url: str, timeout: float = 6.0) -> Image.Image | None:
    """Fetch a single validated tile URL (JPEG or PNG) safely without redirects."""
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in ALLOWED_TILE_HOSTS:
        return None
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "wheresgood-food-map-renderer/1.0 (+https://wheresgood.food)",
            "Accept": "image/png,image/jpeg,image/*;q=0.8",
        },
        method="GET",
    )
    try:
        with NO_REDIRECT_OPENER.open(req, timeout=timeout) as resp:
            if getattr(resp, "status", 200) != 200:
                return None
            raw = resp.read(MAX_TILE_BYTES + 1)
            if len(raw) > MAX_TILE_BYTES:
                return None
            is_png = raw.startswith(b"\x89PNG\r\n\x1a\n")
            is_jpeg = raw.startswith(b"\xff\xd8\xff")
            if not (is_png or is_jpeg):
                return None
            with Image.open(io.BytesIO(raw)) as img:
                return img.convert("RGBA")
    except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError):
        return None


def fetch_tile_image(z: int, x: int, y: int, timeout: float = 6.0) -> Image.Image | None:
    """Fetch one 256x256 Esri Light Gray Base tile + best-effort Reference label overlay."""
    try:
        base_url = build_tile_url(z, x, y, layer="base")
        ref_url = build_tile_url(z, x, y, layer="reference")
    except ValueError:
        return None
    base_img = _fetch_single_tile_url(base_url, timeout=timeout)
    if base_img is None:
        return None
    ref_img = _fetch_single_tile_url(ref_url, timeout=timeout)
    if ref_img is not None and ref_img.size == base_img.size:
        try:
            return Image.alpha_composite(base_img, ref_img)
        except ValueError:
            return base_img
    return base_img


def lat_lng_to_world_px(lat: float, lng: float, zoom: int) -> tuple[float, float]:
    """Project WGS84 lat/lng to EPSG:3857 world pixel coordinates at zoom."""
    clamped_lat = max(-85.05112878, min(85.05112878, float(lat)))
    world_size = float(TILE_SIZE * (1 << zoom))
    x = ((float(lng) + 180.0) / 360.0) * world_size
    sin_lat = math.sin(math.radians(clamped_lat))
    y = (0.5 - math.log((1.0 + sin_lat) / (1.0 - sin_lat)) / (4.0 * math.pi)) * world_size
    return x, y


def world_px_to_lat_lng(wx: float, wy: float, zoom: int) -> tuple[float, float]:
    """Inverse-project EPSG:3857 world pixel coordinates back to WGS84 lat/lng."""
    world_size = float(TILE_SIZE * (1 << zoom))
    lng = (wx / world_size) * 360.0 - 180.0
    n = math.pi - 2.0 * math.pi * (wy / world_size)
    lat = math.degrees(math.atan(math.sinh(n)))
    return lat, lng


def choose_zoom_and_center(
    points: list[tuple[float, float]],
    viewport_w: int,
    viewport_h: int,
    min_zoom: int = 11,
    max_zoom: int = 15,
) -> tuple[float, float, int]:
    """Choose highest integer zoom covering ALL points with ~18% padding on every side."""
    if not points:
        return -33.8752, 151.1997, max_zoom
    usable_w = viewport_w * 0.64
    usable_h = viewport_h * 0.64

    chosen_zoom = min_zoom
    center_lat, center_lng = points[0]
    for z in range(max_zoom, min_zoom - 1, -1):
        projected = [lat_lng_to_world_px(lat, lng, z) for lat, lng in points]
        wxs = [p[0] for p in projected]
        wys = [p[1] for p in projected]
        min_wx, max_wx = min(wxs), max(wxs)
        min_wy, max_wy = min(wys), max(wys)
        span_x = max_wx - min_wx
        span_y = max_wy - min_wy
        center_lat, center_lng = world_px_to_lat_lng(
            (min_wx + max_wx) / 2.0,
            (min_wy + max_wy) / 2.0,
            z,
        )
        if span_x <= usable_w and span_y <= usable_h:
            chosen_zoom = z
            break
    else:
        projected = [lat_lng_to_world_px(lat, lng, min_zoom) for lat, lng in points]
        wxs = [p[0] for p in projected]
        wys = [p[1] for p in projected]
        center_lat, center_lng = world_px_to_lat_lng(
            (min(wxs) + max(wxs)) / 2.0,
            (min(wys) + max(wys)) / 2.0,
            min_zoom,
        )
        chosen_zoom = min_zoom
    return center_lat, center_lng, chosen_zoom


def _render_radar_fallback(width: int, height: int) -> Image.Image:
    """Render a crisp dark architectural radar grid when offline or tiles fail."""
    img = Image.new("RGBA", (width, height), (26, 25, 24, 255))
    draw = ImageDraw.Draw(img)
    step_x = max(48, width // 8)
    step_y = max(48, height // 7)
    for x in range(step_x, width, step_x):
        draw.line([(x, 0), (x, height)], fill=(42, 39, 37, 255), width=1)
    for y in range(step_y, height, step_y):
        draw.line([(0, y), (width, y)], fill=(42, 39, 37, 255), width=1)
    cx, cy = width // 2, height // 2
    for radius in (72, 148, 228, 312):
        draw.ellipse(
            [cx - radius, cy - radius, cx + radius, cy + radius],
            outline=(54, 50, 47, 255),
            width=1,
        )
    return img


def render_basemap(
    center_lat: float,
    center_lng: float,
    zoom: int,
    width: int,
    height: int,
    *,
    offline: bool = False,
) -> tuple[Image.Image, bool]:
    """Stitch covering CartoDB Voyager tiles or fall back cleanly to an architectural grid."""
    if offline:
        return _render_radar_fallback(width, height), False

    center_wx, center_wy = lat_lng_to_world_px(center_lat, center_lng, zoom)
    tl_wx = center_wx - width / 2.0
    tl_wy = center_wy - height / 2.0
    tx_min = math.floor(tl_wx / TILE_SIZE)
    tx_max = math.floor((tl_wx + width - 1) / TILE_SIZE)
    ty_min = math.floor(tl_wy / TILE_SIZE)
    ty_max = math.floor((tl_wy + height - 1) / TILE_SIZE)

    n_tiles = 1 << zoom
    coords: list[tuple[int, int, int]] = []
    for tx in range(tx_min, tx_max + 1):
        wrapped_x = tx % n_tiles
        for ty in range(ty_min, ty_max + 1):
            if 0 <= ty < n_tiles:
                coords.append((tx, ty, wrapped_x))

    if not coords:
        return _render_radar_fallback(width, height), False

    results: dict[tuple[int, int], Image.Image | None] = {}
    with ThreadPoolExecutor(max_workers=min(6, len(coords))) as pool:
        futures = {
            (tx, ty): pool.submit(fetch_tile_image, zoom, wx, ty)
            for tx, ty, wx in coords
        }
        for key, fut in futures.items():
            try:
                results[key] = fut.result()
            except Exception:
                results[key] = None

    ok_count = sum(1 for v in results.values() if v is not None)
    if ok_count == 0 or ok_count * 2 < len(coords):
        return _render_radar_fallback(width, height), False

    canvas = Image.new("RGBA", (width, height), (242, 239, 233, 255))
    for (tx, ty), tile_img in results.items():
        if tile_img is None:
            continue
        paste_x = round(tx * TILE_SIZE - tl_wx)
        paste_y = round(ty * TILE_SIZE - tl_wy)
        canvas.paste(tile_img, (paste_x, paste_y))
    return canvas, True


def _sort_venues(venues: list[dict]) -> list[dict]:
    """Sort venues by citations desc, rank asc (None last), then name asc."""
    def _key(v: dict):
        rank = v.get("rank")
        rank_val = float(rank) if isinstance(rank, (int, float)) else 999999.0
        return (-int(v.get("citations") or 0), rank_val, str(v.get("name") or "").lower())

    return sorted(venues, key=_key)


def _valid_geo_venues(venues: list[dict]) -> list[dict]:
    """Filter venues that carry valid finite lat/lng coordinates."""
    out = []
    for v in venues:
        lat = v.get("lat")
        lng = v.get("lng")
        if (
            isinstance(lat, (int, float))
            and isinstance(lng, (int, float))
            and math.isfinite(lat)
            and math.isfinite(lng)
        ):
            out.append(v)
    return out


def _deoverlap_points(
    pts: list[tuple[float, float]],
    width: int,
    height: int,
    min_gap: float = 30.0,
) -> list[tuple[float, float]]:
    """Gently separate overlapping pin centers while keeping them inside viewport bounds."""
    out = [[x, y] for x, y in pts]
    for _ in range(4):
        for i in range(len(out)):
            for j in range(i + 1, len(out)):
                dx = out[j][0] - out[i][0]
                dy = out[j][1] - out[i][1]
                dist = math.hypot(dx, dy)
                if dist < min_gap:
                    angle = math.atan2(dy, dx) if dist > 0.1 else (j * 2.1)
                    push = (min_gap - dist) / 2.0 + 1.5
                    out[i][0] = max(24.0, min(width - 24.0, out[i][0] - math.cos(angle) * push))
                    out[i][1] = max(24.0, min(height - 24.0, out[i][1] - math.sin(angle) * push))
                    out[j][0] = max(24.0, min(width - 24.0, out[j][0] + math.cos(angle) * push))
                    out[j][1] = max(24.0, min(height - 24.0, out[j][1] + math.sin(angle) * push))
    return [(x, y) for x, y in out]


def _rects_overlap(a: tuple[float, float, float, float], b: tuple[float, float, float, float], pad: float = 4.0) -> bool:
    """Return True if two (x0, y0, x1, y1) rectangles overlap with padding."""
    return not (
        a[2] + pad <= b[0]
        or b[2] + pad <= a[0]
        or a[3] + pad <= b[1]
        or b[3] + pad <= a[1]
    )


def _draw_pill(
    draw: ImageDraw.ImageDraw,
    x: float,
    y: float,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    *,
    fill: tuple[int, int, int, int],
    text_fill: tuple[int, int, int, int],
    outline: tuple[int, int, int, int] | None = None,
    pad_x: int = 12,
    pad_y: int = 6,
    outline_width: int = 1,
) -> tuple[float, float, float, float]:
    """Draw a rounded pill badge with centered text and return its bounding box."""
    ox, oy, tw, th = measure_text(draw, text, font)
    w = tw + pad_x * 2
    h = th + pad_y * 2
    box = (round(x), round(y), round(x + w), round(y + h))
    radius = max(6, round(h / 2))
    draw.rounded_rectangle(
        box,
        radius=radius,
        fill=fill,
        outline=outline,
        width=outline_width if outline else 0,
    )
    tx = round(x + pad_x - ox)
    ty = round(y + pad_y - oy)
    draw.text((tx, ty), text, font=font, fill=text_fill)
    return (float(box[0]), float(box[1]), float(box[2]), float(box[3]))


def _draw_centered_text(
    draw: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    fill: tuple[int, int, int, int],
) -> None:
    """Draw text centered at (cx, cy) using accurate textbbox metrics."""
    ox, oy, tw, th = measure_text(draw, text, font)
    draw.text((round(cx - tw / 2.0 - ox), round(cy - th / 2.0 - oy)), text, font=font, fill=fill)


def _render_map_panel(
    city_key: str,
    sorted_venues: list[dict],
    *,
    offline: bool,
) -> Image.Image:
    """Build the 752x639 full-map panel covering every single venue."""
    hub = CITY_HUBS.get(city_key, CITY_HUBS["sydney"])
    geo_venues = _valid_geo_venues(sorted_venues)
    points = [(float(v["lat"]), float(v["lng"])) for v in geo_venues]
    if not points:
        points = [(hub["lat"], hub["lng"])]

    center_lat, center_lng, zoom = choose_zoom_and_center(points, MAP_W, MAP_H)
    basemap, used_tiles = render_basemap(center_lat, center_lng, zoom, MAP_W, MAP_H, offline=offline)
    panel = basemap.convert("RGBA")
    draw = ImageDraw.Draw(panel)

    center_wx, center_wy = lat_lng_to_world_px(center_lat, center_lng, zoom)
    tl_wx = center_wx - MAP_W / 2.0
    tl_wy = center_wy - MAP_H / 2.0

    def project(lat: float, lng: float) -> tuple[float, float]:
        wx, wy = lat_lng_to_world_px(lat, lng, zoom)
        return wx - tl_wx, wy - tl_wy

    font_pin = load_font(13, bold=True)
    font_label = load_font(12, bold=True)
    font_pill = load_font(12, bold=True)
    font_attr = load_font(11, bold=False)

    occupied_rects: list[tuple[float, float, float, float]] = []

    # Top-left & bottom-right map pills
    total_spots = len(sorted_venues)
    top_pill_rect = _draw_pill(
        draw,
        14,
        14,
        f"{total_spots} PICKS · ALL MAPPED",
        font_pill,
        fill=(21, 20, 19, 228),
        text_fill=(250, 247, 242, 255),
        outline=(53, 49, 46, 255),
        pad_x=12,
        pad_y=7,
    )
    occupied_rects.append(top_pill_rect)

    attr_text = "© Esri · OpenStreetMap" if used_tiles else "wheresgood.food radar"
    _, _, aw, ah = measure_text(draw, attr_text, font_attr)
    attr_x = MAP_W - aw - 22 - 14
    attr_y = MAP_H - ah - 12 - 14
    attr_rect = _draw_pill(
        draw,
        attr_x,
        attr_y,
        attr_text,
        font_attr,
        fill=(21, 20, 19, 212),
        text_fill=(214, 211, 209, 255),
        outline=(53, 49, 46, 255),
        pad_x=11,
        pad_y=5,
    )
    occupied_rects.append(attr_rect)

    # City reference hub beacon (ICC Sydney or Melbourne CBD) if inside frame
    hub_x, hub_y = project(hub["lat"], hub["lng"])
    if 24 <= hub_x <= MAP_W - 24 and 46 <= hub_y <= MAP_H - 24:
        draw.ellipse([hub_x - 14, hub_y - 14, hub_x + 14, hub_y + 14], fill=(56, 189, 248, 70))
        draw.ellipse(
            [hub_x - 7, hub_y - 7, hub_x + 7, hub_y + 7],
            fill=(2, 132, 199, 255),
            outline=(255, 253, 249, 255),
            width=2,
        )
        occupied_rects.append((hub_x - 10, hub_y - 10, hub_x + 10, hub_y + 10))
        hub_box = _draw_pill(
            draw,
            min(MAP_W - 56, hub_x + 11),
            max(50, hub_y - 11),
            hub["hub_label"],
            font_attr,
            fill=(21, 20, 19, 218),
            text_fill=(125, 211, 252, 255),
            outline=(44, 62, 74, 255),
            pad_x=7,
            pad_y=3,
        )
        occupied_rects.append(hub_box)

    top_six = geo_venues[:6]
    rest = geo_venues[6:]

    # Plot ALL remaining spots (7..N) as crisp berry markers first
    for v in rest:
        px, py = project(float(v["lat"]), float(v["lng"]))
        px_c = max(14.0, min(MAP_W - 14.0, px))
        py_c = max(14.0, min(MAP_H - 14.0, py))
        draw.ellipse(
            [px_c - 7, py_c - 7, px_c + 7, py_c + 7],
            fill=(200, 40, 107, 235),
            outline=(255, 253, 249, 255),
            width=2,
        )

    # De-overlap Top 6 numbered pins so stacked CBD/Haymarket neighbors remain legible
    raw_top_pts = [project(float(v["lat"]), float(v["lng"])) for v in top_six]
    top_pts = _deoverlap_points(
        [(max(24.0, min(MAP_W - 24.0, x)), max(24.0, min(MAP_H - 24.0, y))) for x, y in raw_top_pts],
        MAP_W,
        MAP_H,
        min_gap=32.0,
    )

    for pt in top_pts:
        occupied_rects.append((pt[0] - 16, pt[1] - 16, pt[0] + 16, pt[1] + 16))

    # Plan collision-avoiding venue name labels in priority order #1..#6 (8 close + 8 outer with leader line)
    planned_labels: list[tuple[float, float, float, float, float, float, bool, str]] = []
    for idx, v in enumerate(top_six):
        px, py = top_pts[idx]
        label = truncate_to_width(draw, str(v.get("name") or ""), font_label, 168)
        if not label:
            continue
        _, _, lw, lh = measure_text(draw, label, font_label)
        pw = lw + 16
        ph = lh + 8
        close_candidates = (
            (px + 18, py - ph / 2.0, False),
            (px - 18 - pw, py - ph / 2.0, False),
            (px - pw / 2.0, py - 18 - ph, False),
            (px - pw / 2.0, py + 18, False),
            (px + 15, py - 15 - ph, False),
            (px - 15 - pw, py - 15 - ph, False),
            (px + 15, py + 15, False),
            (px - 15 - pw, py + 15, False),
        )
        outer_candidates = (
            (px + 48, py - ph / 2.0, True),
            (px - 48 - pw, py - ph / 2.0, True),
            (px - pw / 2.0, py - 46 - ph, True),
            (px - pw / 2.0, py + 46, True),
            (px + 42, py - 42 - ph, True),
            (px - 42 - pw, py - 42 - ph, True),
            (px + 42, py + 42, True),
            (px - 42 - pw, py + 42, True),
        )
        for cx, cy, needs_leader in close_candidates + outer_candidates:
            rect = (cx, cy, cx + pw, cy + ph)
            if rect[0] < 10 or rect[1] < 10 or rect[2] > MAP_W - 10 or rect[3] > MAP_H - 10:
                continue
            if any(_rects_overlap(rect, occ, pad=4.0) for occ in occupied_rects):
                continue
            occupied_rects.append(rect)
            planned_labels.append((px, py, cx, cy, pw, ph, needs_leader, label))
            break

    # Draw outer callout leader lines beneath pins so numbers stay unobstructed
    for px, py, cx, cy, pw, ph, needs_leader, _ in planned_labels:
        if needs_leader:
            target_x = max(cx, min(cx + pw, px))
            target_y = max(cy, min(cy + ph, py))
            draw.line([(px, py), (target_x, target_y)], fill=(20, 27, 23, 190), width=2)

    # Draw #6 down to #1 so #1 always sits on top
    for idx in range(len(top_six) - 1, -1, -1):
        rx, ry = raw_top_pts[idx]
        px, py = top_pts[idx]
        if math.hypot(px - rx, py - ry) > 5.0 and 8 <= rx <= MAP_W - 8 and 8 <= ry <= MAP_H - 8:
            draw.line([(rx, ry), (px, py)], fill=(200, 40, 107, 175), width=2)
            draw.ellipse([rx - 3, ry - 3, rx + 3, ry + 3], fill=(200, 40, 107, 255))
        pin_fill = (225, 29, 72, 255) if idx == 0 else (200, 40, 107, 255)
        draw.ellipse([px - 18, py - 18, px + 18, py + 18], fill=(200, 40, 107, 50))
        draw.ellipse(
            [px - 14, py - 14, px + 14, py + 14],
            fill=pin_fill,
            outline=(255, 253, 249, 255),
            width=3,
        )
        _draw_centered_text(draw, px, py, str(idx + 1), font_pin, (255, 255, 255, 255))

    # Draw callout pills on top
    for _, _, cx, cy, _, _, _, label in planned_labels:
        _draw_pill(
            draw,
            cx,
            cy,
            label,
            font_label,
            fill=(20, 27, 23, 232),
            text_fill=(255, 253, 249, 255),
            outline=(255, 253, 249, 200),
            pad_x=8,
            pad_y=4,
        )

    # Rounded corner mask + warm border
    mask = Image.new("L", (MAP_W, MAP_H), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.rounded_rectangle((0, 0, MAP_W - 1, MAP_H - 1), radius=24, fill=255)
    rounded = Image.new("RGBA", (MAP_W, MAP_H), (0, 0, 0, 0))
    rounded.paste(panel, (0, 0), mask)
    border_draw = ImageDraw.Draw(rounded)
    border_draw.rounded_rectangle(
        (0, 0, MAP_W - 1, MAP_H - 1),
        radius=24,
        outline=(217, 207, 195, 255),
        width=2,
    )
    return rounded


def _render_card_png(
    *,
    city: str,
    headline: str,
    subtitle: str,
    summary_pills: list[tuple[str, bool]],
    footer_url: str,
    venues: list[dict],
    show_author_in_list: bool = False,
    offline: bool = False,
) -> bytes:
    """Shared 1200x675 card renderer for creator spotlights and community roundups."""
    city_key = city.lower().strip()
    if city_key not in CITY_HUBS:
        city_key = "sydney"
    hub = CITY_HUBS[city_key]
    sorted_venues = _sort_venues(venues)

    canvas = Image.new("RGBA", (CARD_W, CARD_H), (248, 243, 236, 255))
    draw = ImageDraw.Draw(canvas)

    # Subtle architectural dot pattern in left editorial column
    for gx in range(20, LEFT_COL_W - 12, 26):
        for gy in range(22, CARD_H - 16, 26):
            draw.ellipse([gx - 1, gy - 1, gx + 1, gy + 1], fill=(217, 207, 195, 130))

    font_brand = load_font(20, bold=True)
    font_city = load_font(11, bold=True)
    font_title = load_font(31, bold=True)
    font_sub = load_font(18, bold=False)
    font_chip = load_font(12, bold=True)
    font_row_num = load_font(12, bold=True)
    font_row_name = load_font(15, bold=True)
    font_row_meta = load_font(12, bold=False)
    font_footer = load_font(12, bold=True)

    pad_left = 30
    max_col_w = LEFT_COL_W - pad_left - 24

    # Header brand + city badge
    draw.text((pad_left, 26), "wheresgood.food", font=font_brand, fill=(200, 62, 91, 255))
    _, _, cw, _ = measure_text(draw, hub["pill"], font_city)
    _draw_pill(
        draw,
        LEFT_COL_W - 24 - (cw + 18),
        27,
        hub["pill"],
        font_city,
        fill=(239, 231, 221, 255),
        text_fill=(120, 113, 108, 255),
        pad_x=9,
        pad_y=4,
    )

    # Main title & subtitle
    title_text = truncate_to_width(draw, headline, font_title, max_col_w)
    draw.text((pad_left, 66), title_text, font=font_title, fill=(22, 20, 19, 255))
    sub_text = truncate_to_width(draw, subtitle, font_sub, max_col_w)
    draw.text((pad_left, 106), sub_text, font=font_sub, fill=(87, 83, 78, 255))

    # Summary pills row
    chip_x = float(pad_left)
    chip_y = 142.0
    for pill_label, is_accent in summary_pills:
        pill_txt = truncate_to_width(draw, pill_label, font_chip, max_col_w)
        rect = _draw_pill(
            draw,
            chip_x,
            chip_y,
            pill_txt,
            font_chip,
            fill=(200, 40, 107, 255) if is_accent else (255, 255, 255, 255),
            text_fill=(255, 255, 255, 255) if is_accent else (22, 20, 19, 255),
            outline=None if is_accent else (226, 215, 202, 255),
            pad_x=12,
            pad_y=6,
        )
        chip_x = rect[2] + 8.0

    # Divider above top-6 picks
    draw.line([(pad_left, 184), (LEFT_COL_W - 24, 184)], fill=(226, 215, 202, 255), width=1)

    # Top 6 ranked spots list
    top_six = sorted_venues[:6]
    row_y = 198
    row_h = 62
    for idx, v in enumerate(top_six):
        # Card row surface
        draw.rounded_rectangle(
            (pad_left, row_y, LEFT_COL_W - 24, row_y + row_h - 8),
            radius=13,
            fill=(255, 255, 255, 255),
            outline=(226, 215, 202, 255),
            width=1,
        )
        badge_cx = pad_left + 21
        badge_cy = row_y + (row_h - 8) / 2.0
        draw.ellipse(
            [badge_cx - 12, badge_cy - 12, badge_cx + 12, badge_cy + 12],
            fill=(200, 40, 107, 255),
        )
        _draw_centered_text(draw, badge_cx, badge_cy, str(idx + 1), font_row_num, (255, 255, 255, 255))

        text_x = pad_left + 42
        text_max_w = LEFT_COL_W - 24 - text_x - 12
        v_name = truncate_to_width(draw, str(v.get("name") or "Unknown"), font_row_name, text_max_w)
        draw.text((text_x, row_y + 9), v_name, font=font_row_name, fill=(22, 20, 19, 255))

        neighborhood = str(v.get("neighborhood") or hub["name"])
        cuisine = str(v.get("cuisine") or v.get("category") or "Dining")
        if show_author_in_list and v.get("_rec_handle"):
            meta_raw = f"{neighborhood} · {v['_rec_handle']}"
        else:
            meta_raw = f"{neighborhood} · {cuisine}"
        meta_txt = truncate_to_width(draw, meta_raw, font_row_meta, text_max_w)
        draw.text((text_x, row_y + 30), meta_txt, font=font_row_meta, fill=(108, 101, 95, 255))
        row_y += row_h

    # "+N more pins on map" pill if more than 6
    extra_count = len(sorted_venues) - len(top_six)
    if extra_count > 0:
        _draw_pill(
            draw,
            pad_left,
            574,
            f"+{extra_count} more pins on map",
            font_chip,
            fill=(239, 231, 221, 255),
            text_fill=(87, 83, 78, 255),
            outline=(217, 207, 195, 255),
            pad_x=11,
            pad_y=5,
        )

    # Bottom footer strip
    draw.line([(pad_left, 618), (LEFT_COL_W - 24, 618)], fill=(226, 215, 202, 255), width=1)
    _, _, rw, _ = measure_text(draw, "@wheresgoodfood", font_footer)
    left_url_max = max_col_w - rw - 12
    url_txt = truncate_to_width(draw, footer_url, font_footer, max(120, left_url_max))
    draw.text((pad_left, 632), url_txt, font=font_footer, fill=(87, 83, 78, 255))
    draw.text((LEFT_COL_W - 24 - rw, 632), "@wheresgoodfood", font=font_footer, fill=(200, 62, 91, 255))

    # Composite right-hand full-map panel
    map_panel = _render_map_panel(city_key, sorted_venues, offline=offline)
    canvas.paste(map_panel, (MAP_X, MAP_Y), map_panel)

    buf = io.BytesIO()
    canvas.convert("RGB").save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def render_creator_map_png(
    handle: str,
    city: str,
    venues: list[dict],
    *,
    offline: bool = False,
    update_delta: int = 0,
) -> bytes:
    """Render a 1200x675 full-map spotlight card PNG for one creator and all their picks."""
    city_key = city.lower().strip()
    if city_key not in CITY_HUBS:
        city_key = "sydney"
    hub = CITY_HUBS[city_key]
    clean_handle = (handle or "").strip().lstrip("@")
    display_handle = f"@{clean_handle}" if clean_handle else "@creator"

    suburbs = {
        str(v.get("neighborhood") or "").strip()
        for v in venues
        if str(v.get("neighborhood") or "").strip()
    }
    suburb_count = max(1, len(suburbs)) if venues else 0
    suburb_word = "Suburb" if suburb_count == 1 else "Suburbs"
    spot_word = "Spot" if len(venues) == 1 else "Spots"

    pills: list[tuple[str, bool]] = [
        (f"{len(venues)} Verified {spot_word}", True),
        (f"{suburb_count} {suburb_word}", False),
    ]
    if update_delta > 0:
        pills[0] = (f"+{update_delta} New · {len(venues)} Total", True)

    footer_url = f"wheresgood.food{hub['path_prefix']}/?creator={clean_handle}"
    if hub["path_prefix"]:
        footer_url = f"wheresgood.food{hub['path_prefix']}?creator={clean_handle}"

    return _render_card_png(
        city=city_key,
        headline=display_handle,
        subtitle=f"{hub['name']} Food Map",
        summary_pills=pills,
        footer_url=footer_url,
        venues=venues,
        show_author_in_list=False,
        offline=offline,
    )


def render_roundup_map_png(
    city: str,
    handles: list[str],
    venues: list[dict],
    *,
    offline: bool = False,
) -> bytes:
    """Render a 1200x675 full-map roundup PNG covering newly added 1-2 spot contributors."""
    city_key = city.lower().strip()
    if city_key not in CITY_HUBS:
        city_key = "sydney"
    hub = CITY_HUBS[city_key]

    clean_handles = [
        f"@{h.strip().lstrip('@')}" for h in handles if (h or "").strip()
    ]
    if len(clean_handles) == 1:
        headline = clean_handles[0]
    elif len(clean_handles) == 2:
        headline = f"{clean_handles[0]} & {clean_handles[1]}"
    elif clean_handles:
        headline = f"{clean_handles[0]} +{len(clean_handles) - 1} more"
    else:
        headline = f"{hub['name']} New Picks"

    contrib_word = "Creator" if len(clean_handles) == 1 else "Creators"
    spot_word = "New Spot" if len(venues) == 1 else "New Spots"
    pills: list[tuple[str, bool]] = [
        (f"{len(venues)} {spot_word}", True),
        (f"{len(clean_handles)} {contrib_word}", False),
    ]
    footer_url = (
        f"wheresgood.food{hub['path_prefix']}?tab=map"
        if hub["path_prefix"]
        else "wheresgood.food/?tab=map"
    )

    return _render_card_png(
        city=city_key,
        headline=headline,
        subtitle=f"New {hub['name']} Recommendations",
        summary_pills=pills,
        footer_url=footer_url,
        venues=venues,
        show_author_in_list=True,
        offline=offline,
    )


def _load_creator_venues(handle: str, city: str) -> tuple[str, list[dict]]:
    """Load matching X creator venues from the repository master dataset."""
    import json

    master_name = "melbourne_venues_master.json" if city == "melbourne" else "venues_master.json"
    master_path = DATA_DIR / master_name
    raw = json.loads(master_path.read_text(encoding="utf-8"))
    venues = raw if isinstance(raw, list) else raw.get("venues", [])
    target = handle.strip().lstrip("@").lower()
    matched: list[dict] = []
    display = f"@{handle.strip().lstrip('@')}"

    for v in venues:
        if v.get("tier") in ("hq", "precinct") or v.get("business_status") == "CLOSED_PERMANENTLY":
            continue
        found = False
        for c in v.get("creators") or []:
            if not isinstance(c, dict):
                continue
            ch = str(c.get("handle") or "").strip()
            if ch.lstrip("@").lower() == target and str(c.get("platform") or "").strip().lower() == "x":
                display = ch if ch.startswith("@") else f"@{ch}"
                found = True
                break
        if not found:
            for h in v.get("handles") or []:
                if not isinstance(h, dict):
                    continue
                hh = str(h.get("handle") or "").strip()
                if hh.lstrip("@").lower() == target:
                    display = hh if hh.startswith("@") else f"@{hh}"
                    found = True
                    break
        if found:
            matched.append(v)
    return display, matched


def main() -> int:
    parser = argparse.ArgumentParser(description="Render a 1200x675 creator food map PNG.")
    parser.add_argument("--handle", required=True, help="Creator handle (e.g. @justiinqin)")
    parser.add_argument("--city", choices=("sydney", "melbourne"), default="sydney")
    parser.add_argument("--out", type=pathlib.Path, required=True, help="Output PNG path")
    parser.add_argument("--offline", action="store_true", help="Skip live tile fetches and render radar fallback")
    args = parser.parse_args()

    display_handle, venues = _load_creator_venues(args.handle, args.city)
    if not venues:
        print(f"No venues found for {args.handle} in {args.city}.", file=sys.stderr)
        return 1

    png_bytes = render_creator_map_png(display_handle, args.city, venues, offline=args.offline)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(png_bytes)
    print(f"Wrote {len(png_bytes)} bytes for {display_handle} ({len(venues)} spots) -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
