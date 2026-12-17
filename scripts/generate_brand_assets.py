"""Render wheresgood brand assets from the approved Lookout outlines."""
import json
import math
import pathlib
import shutil
import subprocess
import tempfile
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
FULLSTACK_APP = ROOT / "fullstack" / "src" / "app"
FULLSTACK_PUBLIC = ROOT / "fullstack" / "public"
DATA_DIR = ROOT / "data"

EDGE_CANDIDATES = [
    pathlib.Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    pathlib.Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
    pathlib.Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
]

BRAND = ROOT / "design" / "wheresgood"
WORDMARK = (BRAND / "lookout-wordmark.svg").read_text(encoding="utf-8").strip()
FACE = (BRAND / "lookout-symbol.svg").read_text(encoding="utf-8").strip()
PEACH = "#FFDFB9"


def find_browser() -> str:
    for p in EDGE_CANDIDATES:
        if p.exists():
            return str(p)
    raise FileNotFoundError("Could not find Microsoft Edge or Chrome for rendering.")


def render_mark_svg(*, full_bleed: bool, small_size: bool) -> str:
    # Keep maskable icons inside the central safe area. Enlarge the face for tabs.
    inset = 2 if small_size else 7
    size = 64 - 2 * inset
    radius = 0 if full_bleed else 16
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="wheresgood">
  <rect width="64" height="64" rx="{radius}" fill="{PEACH}"/>
  <g transform="translate({inset} {inset}) scale({size / 64})">{FACE}</g>
</svg>"""


def edge_screenshot(browser: str, html_body: str, width: int, height: int, scale: int = 2) -> Image.Image:
    """Render HTML via headless Edge at `width*scale x height*scale` and return a loaded PIL Image."""
    td = pathlib.Path(tempfile.mkdtemp(prefix="wg_render_"))
    try:
        html_path = td / "scene.html"
        png_path = td / "out.png"
        user_dir = td / "ud"
        html_path.write_text(html_body, encoding="utf-8")
        cmd = [
            browser,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--no-first-run",
            "--no-default-browser-check",
            f"--force-device-scale-factor={scale}",
            "--virtual-time-budget=6000",
            f"--window-size={width},{height}",
            f"--user-data-dir={user_dir}",
            f"--screenshot={png_path}",
            html_path.as_uri(),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with Image.open(png_path) as im:
            im.load()
            return im.copy()
    finally:
        shutil.rmtree(td, ignore_errors=True)


def build_squircle_alpha_mask(size: int, radius_ratio: float = 0.25) -> Image.Image:
    """Supersampled anti-aliased rounded-rect alpha mask so squircle corners are crisp RGBA."""
    ss = 4
    big = size * ss
    r = round(big * radius_ratio)
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle([0, 0, big - 1, big - 1], radius=r, fill=255)
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def build_sydney_map_svg(
    venues: list[dict],
    *,
    view_box: str | None = None,
    hide_ho_jiak_label: bool = False,
) -> str:
    """Build an accurate minimalist vector map of inner Sydney from real venue coords."""
    W, H = 470.0, 460.0
    LAT_MAX, LAT_MIN = -33.8555, -33.8885
    LNG_MIN, LNG_MAX = 151.1848, 151.2244

    def proj(lat: float, lng: float) -> tuple[float, float]:
        x = (lng - LNG_MIN) / (LNG_MAX - LNG_MIN) * W
        y = (LAT_MAX - lat) / (LAT_MAX - LAT_MIN) * H
        return round(x, 1), round(y, 1)

    def poly_pts(coords: list[tuple[float, float]]) -> str:
        return " ".join(f"{proj(la, ln)[0]},{proj(la, ln)[1]}" for la, ln in coords)

    def line_d(coords: list[tuple[float, float]]) -> str:
        pts = [proj(la, ln) for la, ln in coords]
        return "M " + " L ".join(f"{x} {y}" for x, y in pts)

    mainland_coast = [
        (-33.8905, 151.1820),
        (-33.8805, 151.1820),
        (-33.8768, 151.1842),
        (-33.8772, 151.1892),
        (-33.8750, 151.1904),
        (-33.8712, 151.1905),
        (-33.8672, 151.1902),
        (-33.8632, 151.1942),
        (-33.8636, 151.1965),
        (-33.8672, 151.1972),
        (-33.8698, 151.1991),
        (-33.8744, 151.2002),
        (-33.8742, 151.2016),
        (-33.8670, 151.2015),
        (-33.8620, 151.2009),
        (-33.8573, 151.2012),
        (-33.8562, 151.2045),
        (-33.8560, 151.2096),
        (-33.8588, 151.2102),
        (-33.8612, 151.2116),
        (-33.8567, 151.2153),
        (-33.8602, 151.2168),
        (-33.8608, 151.2202),
        (-33.8674, 151.2208),
        (-33.8672, 151.2238),
        (-33.8635, 151.2265),
        (-33.8905, 151.2265),
    ]
    north_shore = [
        (-33.8540, 151.2055),
        (-33.8548, 151.2105),
        (-33.8542, 151.2152),
        (-33.8540, 151.2180),
        (-33.8510, 151.2180),
        (-33.8510, 151.2055),
    ]
    botanic_garden = [
        (-33.8602, 151.2145),
        (-33.8592, 151.2182),
        (-33.8655, 151.2192),
        (-33.8685, 151.2140),
        (-33.8635, 151.2130),
    ]
    hyde_park = [
        (-33.8704, 151.2106),
        (-33.8704, 151.2129),
        (-33.8768, 151.2127),
        (-33.8768, 151.2104),
    ]
    tumbalong_park = [
        (-33.8752, 151.2007),
        (-33.8752, 151.2026),
        (-33.8780, 151.2024),
        (-33.8780, 151.2007),
    ]
    belmore_park = [
        (-33.8808, 151.2066),
        (-33.8808, 151.2090),
        (-33.8829, 151.2087),
        (-33.8829, 151.2064),
    ]
    wentworth_park = [
        (-33.8756, 151.1924),
        (-33.8756, 151.1956),
        (-33.8805, 151.1952),
        (-33.8805, 151.1922),
    ]
    roads_major = [
        [(-33.8542, 151.2103), (-33.8580, 151.2090), (-33.8635, 151.2055), (-33.8688, 151.2030), (-33.8712, 151.1958), (-33.8714, 151.1865)],
        [(-33.8588, 151.2090), (-33.8648, 151.2073), (-33.8718, 151.2066), (-33.8785, 151.2056), (-33.8838, 151.2030)],
        [(-33.8615, 151.2098), (-33.8698, 151.2092), (-33.8778, 151.2088), (-33.8842, 151.2072)],
        [(-33.8732, 151.2032), (-33.8734, 151.2122), (-33.8746, 151.2228)],
        [(-33.8768, 151.2125), (-33.8794, 151.2165), (-33.8824, 151.2228)],
        [(-33.8765, 151.2145), (-33.8830, 151.2140), (-33.8885, 151.2135)],
        [(-33.8772, 151.2168), (-33.8835, 151.2159), (-33.8885, 151.2153)],
        [(-33.8655, 151.1935), (-33.8725, 151.1966), (-33.8798, 151.1998), (-33.8845, 151.2022)],
        [(-33.8695, 151.1985), (-33.8752, 151.1989), (-33.8790, 151.2006)],
        [(-33.8768, 151.2004), (-33.8770, 151.2130)],
        [(-33.8792, 151.2010), (-33.8795, 151.2135)],
        [(-33.8878, 151.1980), (-33.8880, 151.2185)],
    ]
    roads_minor = [
        [(-33.8660, 151.2030), (-33.8662, 151.2128)],
        [(-33.8678, 151.2030), (-33.8680, 151.2128)],
        [(-33.8638, 151.2055), (-33.8640, 151.2128)],
        [(-33.8808, 151.2095), (-33.8825, 151.2165)],
        [(-33.8834, 151.2092), (-33.8842, 151.2165)],
        [(-33.8748, 151.2035), (-33.8752, 151.2105)],
    ]

    by_name = {v["name"]: v for v in venues}
    single_o = by_name["Single O"]
    icc_hq = by_name["ICC Sydney (NeurIPS 2026 HQ)"]
    bistecca = by_name["Bistecca"]
    ho_jiak = by_name["Ho Jiak Haymarket"]
    fish_market = by_name["Sydney Fish Market"]
    featured_ids = {v["id"] for v in (single_o, icc_hq, bistecca, ho_jiak)}

    icc_x, icc_y = proj(icc_hq["lat"], icc_hq["lng"])
    so_x, so_y = proj(single_o["lat"], single_o["lng"])
    bis_x, bis_y = proj(bistecca["lat"], bistecca["lng"])
    hj_x, hj_y = proj(ho_jiak["lat"], ho_jiak["lng"])
    fm_x, fm_y = proj(fish_market["lat"], fish_market["lng"])

    lbl_cbd = proj(-33.8685, 151.2072)
    lbl_dh = proj(-33.8672, 151.1992)
    lbl_pyr = proj(-33.8695, 151.1932)
    lbl_sh = proj(-33.8844, 151.2176)

    bg_dots = []
    top10_dots = []
    for v in venues:
        if v["id"] in featured_ids or v.get("tier") == "precinct":
            continue
        lat, lng = float(v["lat"]), float(v["lng"])
        if not (LAT_MIN + 0.002 <= lat <= LAT_MAX - 0.002 and LNG_MIN + 0.002 <= lng <= LNG_MAX - 0.002):
            continue
        x, y = proj(lat, lng)
        if x < 306 and y > 352:
            continue
        if math.hypot(x - so_x, y - so_y) < 16 or math.hypot(x - icc_x, y - icc_y) < 14:
            continue
        if abs(x - lbl_sh[0]) < 42 and abs(y - lbl_sh[1]) < 12:
            continue
        if abs(x - lbl_cbd[0]) < 46 and abs(y - lbl_cbd[1]) < 12:
            continue
        if abs(x - lbl_pyr[0]) < 36 and abs(y - lbl_pyr[1]) < 11:
            continue
        if abs(x - lbl_dh[0]) < 36 and -10 <= (y - lbl_dh[1]) <= 18:
            continue
        if v.get("tier") == "top10":
            top10_dots.append((x, y))
        elif v.get("deal"):
            bg_dots.append((x, y, "#157347", 3.6, 0.85))
        elif v.get("citations", 0) >= 2:
            bg_dots.append((x, y, "#C2410C", 3.5, 0.78))
        else:
            bg_dots.append((x, y, "#63233D", 2.9, 0.55))

    roads_minor_svg = "\n".join(
        f'<path d="{line_d(r)}" stroke="#ECE7DD" stroke-width="2.2" stroke-linecap="round" fill="none"/>'
        for r in roads_minor
    )
    roads_major_svg = "\n".join(
        f'<path d="{line_d(r)}" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
        for r in roads_major
    )
    bg_dots_svg = "\n".join(
        f'<circle cx="{x}" cy="{y}" r="{r}" fill="{col}" fill-opacity="{op}" stroke="#FFFFFF" stroke-width="1"/>'
        for x, y, col, r, op in bg_dots
    )
    top10_dots_svg = "\n".join(
        f'<circle cx="{x}" cy="{y}" r="4.6" fill="#63233D" stroke="#FFFFFF" stroke-width="1.6"/>'
        for x, y in top10_dots
    )

    vb = view_box or f"0 0 {int(W)} {int(H)}"
    ho_jiak_label_svg = (
        ""
        if hide_ho_jiak_label
        else f"""  <g transform="translate({hj_x - 71} {hj_y - 10})">
    <rect width="63" height="20" rx="10" fill="#FFFFFF" stroke="#E5DFD5" stroke-width="1"/>
    <text x="31.5" y="13.5" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="10.5" font-weight="700" fill="#391B2A">Ho Jiak</text>
  </g>"""
    )

    return f"""<svg viewBox="{vb}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <rect width="{int(W)}" height="{int(H)}" fill="#D7E5EE"/>
  <polygon points="{poly_pts(mainland_coast)}" fill="#F4F1EA" stroke="#BED0DD" stroke-width="1.4"/>
  <polygon points="{poly_pts(north_shore)}" fill="#F4F1EA" stroke="#BED0DD" stroke-width="1.2"/>
  <polygon points="{poly_pts(botanic_garden)}" fill="#D6EBD9"/>
  <polygon points="{poly_pts(hyde_park)}" fill="#D6EBD9"/>
  <polygon points="{poly_pts(tumbalong_park)}" fill="#D6EBD9"/>
  <polygon points="{poly_pts(belmore_park)}" fill="#D6EBD9"/>
  <polygon points="{poly_pts(wentworth_park)}" fill="#D6EBD9"/>
  {roads_minor_svg}
  {roads_major_svg}
  <path d="{line_d([(-33.8542, 151.2103), (-33.8565, 151.2095)])}" stroke="#CFC8BC" stroke-width="5" stroke-linecap="round"/>
  <text x="{lbl_pyr[0]}" y="{lbl_pyr[1]}" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="9" font-weight="700" letter-spacing="0.14em" fill="#7D8880">PYRMONT</text>
  <text x="{lbl_cbd[0]}" y="{lbl_cbd[1]}" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="9.5" font-weight="700" letter-spacing="0.16em" fill="#7D8880">SYDNEY CBD</text>
  <text x="{lbl_sh[0]}" y="{lbl_sh[1]}" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="9.2" font-weight="700" letter-spacing="0.14em" fill="#7D8880">SURRY HILLS</text>
  <text x="{lbl_dh[0]}" y="{lbl_dh[1]}" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="7.8" font-weight="700" letter-spacing="0.11em" fill="#688497">DARLING<tspan x="{lbl_dh[0]}" dy="10">HARBOUR</tspan></text>
  {bg_dots_svg}
  {top10_dots_svg}
  <circle cx="{fm_x}" cy="{fm_y}" r="4.8" fill="#63233D" stroke="#FFFFFF" stroke-width="1.6"/>
  <circle cx="{bis_x}" cy="{bis_y}" r="5.2" fill="#63233D" stroke="#FFFFFF" stroke-width="1.8"/>
  <g transform="translate({bis_x + 8} {bis_y - 10})">
    <rect width="70" height="20" rx="10" fill="#FFFFFF" stroke="#E5DFD5" stroke-width="1"/>
    <text x="10" y="13.5" font-family="'Plus Jakarta Sans',sans-serif" font-size="10.5" font-weight="700" fill="#391B2A">Bistecca</text>
  </g>
  <circle cx="{hj_x}" cy="{hj_y}" r="5.2" fill="#63233D" stroke="#FFFFFF" stroke-width="1.8"/>
{ho_jiak_label_svg}
  <circle cx="{icc_x}" cy="{icc_y}" r="11" fill="#391B2A" fill-opacity="0.12"/>
  <circle cx="{icc_x}" cy="{icc_y}" r="6.2" fill="#391B2A" stroke="#FFFFFF" stroke-width="2"/>
  <g transform="translate({icc_x - 86} {icc_y - 11})">
    <rect width="78" height="22" rx="11" fill="#391B2A"/>
    <text x="39" y="14.5" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="10" font-weight="700" fill="#FFFFFF">ICC Sydney</text>
  </g>
  <circle cx="{so_x}" cy="{so_y}" r="20" fill="#63233D" fill-opacity="0.16"/>
  <circle cx="{so_x}" cy="{so_y}" r="11.5" fill="#63233D" fill-opacity="0.28"/>
  <path d="M{so_x} {so_y - 2} C{so_x - 1} {so_y - 2} {so_x - 9.5} {so_y - 12.5} {so_x - 9.5} {so_y - 18.5} A9.5 9.5 0 1 1 {so_x + 9.5} {so_y - 18.5} C{so_x + 9.5} {so_y - 12.5} {so_x + 1} {so_y - 2} {so_x} {so_y - 2}Z" fill="#63233D" stroke="#FFFFFF" stroke-width="2.2"/>
  <circle cx="{so_x}" cy="{so_y - 18.5}" r="3.4" fill="#FFFFFF"/>
  <g transform="translate({so_x + 12} {so_y - 26})">
    <rect width="74" height="22" rx="11" fill="#FFFFFF" stroke="#63233D" stroke-width="1.3"/>
    <text x="37" y="14.5" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="10.5" font-weight="800" fill="#391B2A">Single O</text>
  </g>
</svg>"""


def build_og_preview_html(master: dict, thumbs: dict) -> str:
    """Candidate 3: Warm Paper x Espresso-Forest split with Strawberry Matcha accents & live map browser."""
    venues = master["venues"]
    pin_count = len(venues)
    map_count = sum(1 for v in venues if v.get("tier") != "hq")
    thread_count = master["thread_count"]
    deal_count = sum(1 for v in venues if v.get("deal"))
    map_svg = build_sydney_map_svg(venues)
    single_o_photo = thumbs.get("single-o", "")

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" />
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 1200px; height: 630px; overflow: hidden;
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    background: {PEACH};
    color: #391B2A;
    -webkit-font-smoothing: antialiased;
  }}
  .split {{
    width: 1200px;
    height: 630px;
    display: grid;
    grid-template-columns: 46% 54%;
  }}
  .left {{
    background-color: {PEACH};
    background-image: radial-gradient(rgba(20, 27, 23, 0.045) 1px, transparent 1px);
    background-size: 18px 18px;
    padding: 44px 44px 38px 46px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }}
  .top-row {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }}
  .brand-row {{
    display: flex;
    align-items: center;
    gap: 11px;
  }}
  .brand-row svg {{ width: 230px; }}
  .conf-pill {{
    background: #391B2A;
    color: #FFFDF9;
    border-radius: 999px;
    padding: 6px 13px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
  }}
  .mid {{
    display: flex;
    flex-direction: column;
    gap: 22px;
  }}
  h1 {{
    margin: 0;
    font-size: 61px;
    font-weight: 800;
    line-height: 1.01;
    letter-spacing: -0.042em;
    color: #391B2A;
  }}
  h1 .accent {{ color: #63233D; }}
  .spot-pills {{
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
  }}
  .spot-pill {{
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: #FFFFFF;
    border: 1.2px solid #E2DCD2;
    border-radius: 999px;
    padding: 6px 13px;
    font-size: 13px;
    font-weight: 700;
    color: #391B2A;
    box-shadow: 0 2px 6px rgba(20, 27, 23, 0.04);
  }}
  .spot-pill .dot {{
    width: 7px;
    height: 7px;
    border-radius: 999px;
    flex-shrink: 0;
  }}
  .footer-bar {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 14px;
    border-top: 1px solid #E5DFD5;
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    font-weight: 600;
    color: #4E5E55;
  }}
  .footer-bar strong {{ color: #391B2A; font-weight: 700; }}

  /* Right Espresso-Forest Frame + Edge-Bleeding Map Browser */
  .right {{
    background-color: #391B2A;
    background-image:
      radial-gradient(circle at 86% 12%, rgba(200, 40, 107, 0.30), transparent 52%),
      radial-gradient(circle at 12% 92%, rgba(21, 115, 71, 0.24), transparent 50%),
      radial-gradient(rgba(255, 253, 249, 0.05) 1px, transparent 1px);
    background-size: 100% 100%, 100% 100%, 18px 18px;
    position: relative;
    overflow: hidden;
  }}
  .browser {{
    position: absolute;
    left: 34px;
    top: 34px;
    right: -20px;
    bottom: -10px;
    background: {PEACH};
    border: 1.5px solid rgba(255, 253, 249, 0.22);
    border-radius: 20px 0 0 0;
    box-shadow: -10px 14px 46px rgba(0, 0, 0, 0.48);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }}
  .chrome {{
    background: #FFFFFF;
    border-bottom: 1px solid #E8E3DA;
    padding: 10px 34px 10px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }}
  .dots {{ display: flex; gap: 6px; }}
  .dots i {{ width: 9px; height: 9px; border-radius: 999px; display: block; }}
  .url-pill {{
    background: #F4F1EA;
    border: 1px solid #E5DFD5;
    border-radius: 999px;
    padding: 3px 18px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
    font-weight: 600;
    color: #391B2A;
  }}
  .nav-strip {{
    background: {PEACH};
    border-bottom: 1px solid #E8E3DA;
    padding: 8px 34px 8px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }}
  .pill-nav {{
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: #FFFFFF;
    border: 1px solid #E5DFD5;
    border-radius: 999px;
    padding: 3.5px;
  }}
  .nb {{
    font-size: 10.5px;
    font-weight: 700;
    padding: 4px 11px;
    border-radius: 999px;
    color: #4E5E55;
  }}
  .nb.on {{
    background: #391B2A;
    color: #FFFDF9;
  }}
  .open-now {{
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: #E4F5EC;
    border: 1px solid #A7DFC2;
    color: #0E5333;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 700;
    white-space: nowrap;
  }}
  .map-wrap {{
    flex: 1;
    position: relative;
    overflow: hidden;
    background: #D7E5EE;
  }}
  .map-wrap svg {{
    display: block;
    width: 100%;
    height: 100%;
  }}
  .venue-float {{
    position: absolute;
    left: 15px;
    bottom: 22px;
    display: flex;
    align-items: center;
    gap: 11px;
    background: rgba(255, 255, 255, 0.97);
    border: 1px solid #E5DFD5;
    border-radius: 15px;
    padding: 8px 14px 8px 8px;
    box-shadow: 0 12px 28px rgba(20, 27, 23, 0.24);
  }}
  .vf-thumb {{
    width: 78px;
    height: 54px;
    border-radius: 9px;
    overflow: hidden;
    flex-shrink: 0;
    background: #EFECE6;
  }}
  .vf-thumb img {{
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }}
  .vf-meta {{
    display: flex;
    flex-direction: column;
    gap: 3px;
  }}
  .vf-title {{
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 14.5px;
    font-weight: 800;
    color: #391B2A;
    line-height: 1.1;
  }}
  .vf-badge {{
    display: inline-flex;
    align-items: center;
    background: #391B2A;
    color: #FFFFFF;
    border-radius: 6px;
    padding: 2px 6px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    font-weight: 700;
  }}
  .vf-badge span {{ color: #F472B6; margin-right: 2px; }}
  .vf-sub {{
    font-size: 11.5px;
    font-weight: 600;
    color: #4E5E55;
  }}
</style>
</head>
<body>
  <div class="split">
    <div class="left">
      <div class="top-row">
        <div class="brand-row">
          {WORDMARK}
        </div>
        <div class="conf-pill">NeurIPS 2026</div>
      </div>

      <div class="mid">
        <h1>Find where&rsquo;s<br/><span class="accent">actually good</span><br/>in Sydney.</h1>
        <div class="spot-pills">
          <span class="spot-pill"><span class="dot" style="background:#63233D;"></span>{pin_count} Pins</span>
          <span class="spot-pill"><span class="dot" style="background:#C2410C;"></span>{thread_count} X Threads</span>
          <span class="spot-pill"><span class="dot" style="background:#157347;"></span>{deal_count} Deals</span>
        </div>
      </div>

      <div class="footer-bar">
        <span>Live Map &middot; RestaurantBench</span>
        <strong>wheresgood.food</strong>
      </div>
    </div>

    <div class="right">
      <div class="browser">
        <div class="chrome">
          <div class="dots">
            <i style="background:#FCA5A5;"></i>
            <i style="background:#FCD34D;"></i>
            <i style="background:#86EFAC;"></i>
          </div>
          <div class="url-pill">wheresgood.food</div>
          <div style="width:32px;"></div>
        </div>
        <div class="nav-strip">
          <div class="pill-nav">
            <span class="nb">Explore</span>
            <span class="nb on">Map {map_count}</span>
            <span class="nb">Bench</span>
            <span class="nb">Deals {deal_count}</span>
          </div>
          <span class="open-now">&#9679; Open Now</span>
        </div>
        <div class="map-wrap">
          {map_svg}
          <div class="venue-float">
            <div class="vf-thumb"><img src="{single_o_photo}" alt="Single O" /></div>
            <div class="vf-meta">
              <div class="vf-title">Single O <span class="vf-badge"><span>S</span>89</span></div>
              <div class="vf-sub">Surry Hills &middot; 6 X recs &middot; 4.5&#9733;</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>"""


def build_x_header_banner_html(
    master: dict, melb_master: dict | None, thumbs: dict
) -> str:
    """1500x500 X profile header banner matching the Warm Paper x Espresso-Forest atlas aesthetic.

    Keeps the bottom-left circular avatar safe zone (x: 0..410, y: 325..500) completely clear.
    """
    venues = master["venues"]
    sydney_spots = sum(1 for v in venues if v.get("tier") != "hq")
    melb_spots = (
        sum(1 for v in melb_master.get("venues", []) if v.get("tier") != "hq")
        if melb_master
        else 0
    )
    total_spots = sydney_spots + melb_spots
    deal_count = sum(1 for v in venues if v.get("deal"))
    if melb_master:
        deal_count += sum(1 for v in melb_master.get("venues", []) if v.get("deal"))

    map_svg = build_sydney_map_svg(
        venues, view_box="0 92 470 310", hide_ho_jiak_label=True
    )
    single_o_photo = thumbs.get("single-o", "")

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" />
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 1500px; height: 500px; overflow: hidden;
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    background: {PEACH};
    color: #391B2A;
    -webkit-font-smoothing: antialiased;
  }}
  .split {{
    width: 1500px;
    height: 500px;
    display: grid;
    grid-template-columns: 55% 45%;
  }}
  .left {{
    background-color: {PEACH};
    background-image: radial-gradient(rgba(20, 27, 23, 0.045) 1px, transparent 1px);
    background-size: 18px 18px;
    padding: 44px 44px 36px 64px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }}
  .top-row {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }}
  .brand-row {{
    display: flex;
    align-items: center;
    gap: 11px;
  }}
  .brand-row svg {{ width: 230px; }}
  .conf-pill {{
    background: #391B2A;
    color: #FFFDF9;
    border-radius: 999px;
    padding: 6px 14px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
  }}
  .mid {{
    display: flex;
    flex-direction: column;
    gap: 0;
    margin-bottom: 18px;
  }}
  h1 {{
    margin: 0;
    font-size: 56px;
    font-weight: 800;
    line-height: 1.03;
    letter-spacing: -0.04em;
    color: #391B2A;
  }}
  h1 .accent {{ color: #63233D; }}
  .spot-pills {{
    display: flex;
    flex-wrap: nowrap;
    gap: 9px;
    margin-top: 20px;
  }}
  .spot-pill {{
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: #FFFFFF;
    border: 1.2px solid #E2DCD2;
    border-radius: 999px;
    padding: 6px 13px;
    font-size: 12.5px;
    font-weight: 700;
    color: #391B2A;
    box-shadow: 0 2px 6px rgba(20, 27, 23, 0.04);
    white-space: nowrap;
  }}
  .spot-pill .dot {{
    width: 7px;
    height: 7px;
    border-radius: 999px;
    flex-shrink: 0;
  }}
  .footer-bar {{
    margin-left: 375px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 12px;
    border-top: 1px solid #E5DFD5;
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    font-weight: 600;
    color: #4E5E55;
  }}
  .footer-bar strong {{ color: #391B2A; font-weight: 700; }}

  /* Right Espresso-Forest Frame + Edge-Bleeding Map Browser */
  .right {{
    background-color: #391B2A;
    background-image:
      radial-gradient(circle at 86% 12%, rgba(200, 40, 107, 0.30), transparent 52%),
      radial-gradient(circle at 12% 92%, rgba(21, 115, 71, 0.24), transparent 50%),
      radial-gradient(rgba(255, 253, 249, 0.05) 1px, transparent 1px);
    background-size: 100% 100%, 100% 100%, 18px 18px;
    position: relative;
    overflow: hidden;
  }}
  .browser {{
    position: absolute;
    left: 28px;
    top: 24px;
    right: -22px;
    bottom: -14px;
    background: {PEACH};
    border: 1.5px solid rgba(255, 253, 249, 0.22);
    border-radius: 20px 0 0 0;
    box-shadow: -10px 14px 46px rgba(0, 0, 0, 0.48);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }}
  .chrome {{
    background: #FFFFFF;
    border-bottom: 1px solid #E8E3DA;
    padding: 9px 36px 9px 15px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }}
  .dots {{ display: flex; gap: 6px; }}
  .dots i {{ width: 9px; height: 9px; border-radius: 999px; display: block; }}
  .url-pill {{
    background: #F4F1EA;
    border: 1px solid #E5DFD5;
    border-radius: 999px;
    padding: 3px 18px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
    font-weight: 600;
    color: #391B2A;
  }}
  .nav-strip {{
    background: {PEACH};
    border-bottom: 1px solid #E8E3DA;
    padding: 7px 36px 7px 15px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }}
  .pill-nav {{
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: #FFFFFF;
    border: 1px solid #E5DFD5;
    border-radius: 999px;
    padding: 3px;
  }}
  .nb {{
    font-size: 10px;
    font-weight: 700;
    padding: 3.5px 10px;
    border-radius: 999px;
    color: #4E5E55;
  }}
  .nb.on {{
    background: #391B2A;
    color: #FFFDF9;
  }}
  .open-now {{
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: #E4F5EC;
    border: 1px solid #A7DFC2;
    color: #0E5333;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    white-space: nowrap;
  }}
  .map-wrap {{
    flex: 1;
    position: relative;
    overflow: hidden;
    background: #D7E5EE;
  }}
  .map-wrap svg {{
    display: block;
    width: 100%;
    height: 100%;
  }}
  .venue-float {{
    position: absolute;
    left: 14px;
    bottom: 24px;
    display: flex;
    align-items: center;
    gap: 10px;
    background: rgba(255, 255, 255, 0.97);
    border: 1px solid #E5DFD5;
    border-radius: 14px;
    padding: 7px 13px 7px 7px;
    box-shadow: 0 10px 24px rgba(20, 27, 23, 0.24);
  }}
  .vf-thumb {{
    width: 70px;
    height: 48px;
    border-radius: 8px;
    overflow: hidden;
    flex-shrink: 0;
    background: #EFECE6;
  }}
  .vf-thumb img {{
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }}
  .vf-meta {{
    display: flex;
    flex-direction: column;
    gap: 2.5px;
  }}
  .vf-title {{
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13.5px;
    font-weight: 800;
    color: #391B2A;
    line-height: 1.1;
  }}
  .vf-badge {{
    display: inline-flex;
    align-items: center;
    background: #391B2A;
    color: #FFFFFF;
    border-radius: 6px;
    padding: 2px 6px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    font-weight: 700;
  }}
  .vf-badge span {{ color: #F472B6; margin-right: 2px; }}
  .vf-sub {{
    font-size: 11px;
    font-weight: 600;
    color: #4E5E55;
  }}
</style>
</head>
<body>
  <div class="split">
    <div class="left">
      <div class="top-row">
        <div class="brand-row">
          {WORDMARK}
        </div>
        <div class="conf-pill">Sydney &middot; Melbourne</div>
      </div>

      <div class="mid">
        <h1>Find where&rsquo;s <span class="accent">actually good</span><br/>right now.</h1>
        <div class="spot-pills">
          <span class="spot-pill"><span class="dot" style="background:#63233D;"></span>{total_spots} Verified Spots</span>
          <span class="spot-pill"><span class="dot" style="background:#C2410C;"></span>RestaurantBench</span>
          <span class="spot-pill"><span class="dot" style="background:#157347;"></span>Live Hours &amp; Deals</span>
          <span class="spot-pill"><span class="dot" style="background:#391B2A;"></span>MCP + API</span>
        </div>
      </div>

      <div class="footer-bar">
        <span>wheresgood.food</span>
        <strong>@wheresgoodfood</strong>
      </div>
    </div>

    <div class="right">
      <div class="browser">
        <div class="chrome">
          <div class="dots">
            <i style="background:#FCA5A5;"></i>
            <i style="background:#FCD34D;"></i>
            <i style="background:#86EFAC;"></i>
          </div>
          <div class="url-pill">wheresgood.food</div>
          <div style="width:32px;"></div>
        </div>
        <div class="nav-strip">
          <div class="pill-nav">
            <span class="nb">Explore</span>
            <span class="nb on">Map {total_spots}</span>
            <span class="nb">Bench</span>
            <span class="nb">Deals {deal_count}</span>
          </div>
          <span class="open-now">&#9679; Open Now</span>
        </div>
        <div class="map-wrap">
          {map_svg}
          <div class="venue-float">
            <div class="vf-thumb"><img src="{single_o_photo}" alt="Single O" /></div>
            <div class="vf-meta">
              <div class="vf-title">Single O <span class="vf-badge"><span>S</span>89</span></div>
              <div class="vf-sub">Surry Hills &middot; 6 X recs &middot; 4.5&#9733;</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>"""


def build_logo_showcase_html() -> str:
    return f"""<!doctype html><style>
    body {{margin:0;background:{PEACH};display:grid;place-items:center;height:320px}}
    svg {{width:970px}}
    </style>{WORDMARK}"""


def render_icon_master(
    browser: str,
    *,
    full_bleed: bool,
    target_px: int = 512,
    small_size: bool = False,
) -> Image.Image:
    """Render SVG mark at 1024px supersampled and return crisp RGBA or RGB image."""
    svg = render_mark_svg(
        full_bleed=full_bleed, small_size=small_size
    )
    html = f"""<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  html, body {{ margin: 0; padding: 0; width: 512px; height: 512px; overflow: hidden; background: transparent; }}
  svg {{ display: block; width: 512px; height: 512px; }}
</style></head>
<body>{svg}</body>
</html>"""
    raw = edge_screenshot(browser, html, 512, 512, scale=2)
    img = raw.resize((target_px, target_px), Image.Resampling.LANCZOS)
    if full_bleed:
        return img.convert("RGB")
    rgba = img.convert("RGBA")
    rgba.putalpha(build_squircle_alpha_mask(target_px, radius_ratio=16.0 / 64.0))
    return rgba


def main():
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    FULLSTACK_APP.mkdir(parents=True, exist_ok=True)
    FULLSTACK_PUBLIC.mkdir(parents=True, exist_ok=True)

    master = json.loads((DATA_DIR / "venues_master.json").read_text(encoding="utf-8"))
    melb_master_path = DATA_DIR / "melbourne_venues_master.json"
    melb_master = (
        json.loads(melb_master_path.read_text(encoding="utf-8"))
        if melb_master_path.exists()
        else None
    )
    thumbs = json.loads((DATA_DIR / "thumbnails.json").read_text(encoding="utf-8"))
    browser = find_browser()

    favicon = render_mark_svg(full_bleed=False, small_size=True)
    for target in (ROOT / "favicon.svg", FULLSTACK_APP / "icon.svg"):
        target.write_text(favicon, encoding="utf-8")
    for directory in (ASSETS_DIR, FULLSTACK_PUBLIC):
        (directory / "logo-mark.svg").write_text(FACE, encoding="utf-8")
        (directory / "logo.svg").write_text(WORDMARK, encoding="utf-8")

    # Opaque artwork supports both standard and maskable app icons.
    icon_512 = render_icon_master(browser, full_bleed=True)
    icon_512.save(ASSETS_DIR / "icon-512.png", format="PNG", optimize=True)
    icon_512.save(FULLSTACK_PUBLIC / "icon-512.png", format="PNG", optimize=True)

    icon_192 = icon_512.resize((192, 192), Image.Resampling.LANCZOS)
    icon_192.save(ASSETS_DIR / "icon-192.png", format="PNG", optimize=True)
    icon_192.save(FULLSTACK_PUBLIC / "icon-192.png", format="PNG", optimize=True)

    icon_48 = render_icon_master(browser, full_bleed=False, target_px=48)
    icon_small_master = render_icon_master(browser, full_bleed=False, target_px=512, small_size=True)
    icon_32 = icon_small_master.resize((32, 32), Image.Resampling.LANCZOS)
    icon_16 = icon_small_master.resize((16, 16), Image.Resampling.LANCZOS)
    icon_32.save(ASSETS_DIR / "favicon-32x32.png", format="PNG", optimize=True)
    icon_16.save(ASSETS_DIR / "favicon-16x16.png", format="PNG", optimize=True)

    for ico_path in (ROOT / "favicon.ico", FULLSTACK_APP / "favicon.ico"):
        icon_48.save(
            ico_path,
            format="ICO",
            sizes=[(16, 16), (32, 32), (48, 48)],
            append_images=[icon_32, icon_16],
        )

    # 3. Apple Touch Icon (180x180 opaque RGB full-bleed background)
    apple_180 = icon_512.resize((180, 180), Image.Resampling.LANCZOS).convert("RGB")
    apple_180.save(ROOT / "apple-touch-icon.png", format="PNG", optimize=True)
    apple_180.save(FULLSTACK_APP / "apple-icon.png", format="PNG", optimize=True)

    # 4. Web App Manifest for static GitHub Pages site (fullstack uses dynamic src/app/manifest.ts)
    manifest_path = ROOT / "site.webmanifest"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest.update(background_color=PEACH, theme_color=PEACH)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # 5. Raster Logo Showcase (1200x320) & OG Social Preview (1200x630)
    logo_raw = edge_screenshot(browser, build_logo_showcase_html(), 1200, 320, scale=2)
    logo_final = logo_raw.resize((1200, 320), Image.Resampling.LANCZOS).convert("RGB")
    logo_final.save(ASSETS_DIR / "logo-wordmark.png", format="PNG", optimize=True)

    og_raw = edge_screenshot(browser, build_og_preview_html(master, thumbs), 1200, 630, scale=2)
    og_final = og_raw.resize((1200, 630), Image.Resampling.LANCZOS).convert("RGB")
    og_final.save(ASSETS_DIR / "og-preview.png", format="PNG", optimize=True)
    og_final.save(FULLSTACK_PUBLIC / "og-preview.png", format="PNG", optimize=True)

    # 6. X (Twitter) Avatar (400x400) & Header Banner (1500x500) for @wheresgoodfood
    x_avatar_final = icon_512.resize((400, 400), Image.Resampling.LANCZOS)
    x_avatar_final.save(ASSETS_DIR / "x-avatar.png", format="PNG", optimize=True)

    x_banner_raw = edge_screenshot(
        browser, build_x_header_banner_html(master, melb_master, thumbs), 1500, 500, scale=2
    )
    x_banner_final = x_banner_raw.resize((1500, 500), Image.Resampling.LANCZOS).convert("RGB")
    x_banner_final.save(ASSETS_DIR / "x-header-banner.png", format="PNG", optimize=True)

    print("Generated all brand assets successfully.")


if __name__ == "__main__":
    main()
