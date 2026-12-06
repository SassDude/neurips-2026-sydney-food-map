"""Generate brand logo, multi-platform favicons, web manifests, and 1200x630 OG preview.

Brand identity:
- Mark: Culinary Fork Pin (Espresso-Forest squircle #141B17 + Strawberry Berry pin #C8286B + crisp 3-prong fork)
- Wordmark: Caveat 700 script ('wheresgood' in #141B17 + '.food' in #C8286B)
- Outlined vector wordmark SVG built via fontTools (applying Caveat GSUB calt + GPOS kern)
- Supersampled raster icons, multi-size favicon.ico, Apple Touch Icon, and 1200x630 OG card via headless Edge + Pillow
"""
import json
import math
import pathlib
import re
import shutil
import subprocess
import tempfile
import urllib.request
from PIL import Image, ImageDraw
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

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

# Culinary Fork Pin geometry in 64x64 viewBox
PIN_PATH = (
    "M32 55C30.9 55 29.9 54.3 28.8 52.8"
    "C22.8 45.0 14.2 37.0 14.2 26.4"
    "A17.8 17.8 0 1 1 49.8 26.4"
    "C49.8 37.0 41.2 45.0 35.2 52.8"
    "C34.1 54.3 33.1 55 32 55Z"
)
FORK_PATH = (
    "M24.2 17.6A1.6 1.6 0 0 1 27.4 17.6V24.4"
    "A1.5 1.5 0 0 0 30.4 24.4V17.6"
    "A1.6 1.6 0 0 1 33.6 17.6V24.4"
    "A1.5 1.5 0 0 0 36.6 24.4V17.6"
    "A1.6 1.6 0 0 1 39.8 17.6V26.0"
    "C39.8 29.9 37.3 32.3 34.1 32.8V43.1"
    "A2.1 2.1 0 0 1 29.9 43.1V32.8"
    "C26.7 32.3 24.2 29.9 24.2 26.0Z"
)


def find_browser() -> str:
    for p in EDGE_CANDIDATES:
        if p.exists():
            return str(p)
    raise FileNotFoundError("Could not find Microsoft Edge or Chrome for rendering.")


def render_mark_inner(
    *,
    full_bleed: bool = False,
    small_size: bool = False,
    grad_prefix: str = "wgFork",
) -> tuple[str, str]:
    """Return (<defs> content, mark shapes) for the 64x64 Culinary Fork Pin."""
    bg_rx = "0" if full_bleed else "16"
    rim_opacity = "0.28" if small_size else "0.18"
    rim_width = "2.0" if small_size else "1.5"
    inner_stroke = (
        ""
        if full_bleed
        else f'<rect x="1" y="1" width="62" height="62" rx="15" fill="none" stroke="#FFFDF9" stroke-opacity="{rim_opacity}" stroke-width="{rim_width}"/>'
    )
    defs = f"""    <linearGradient id="{grad_prefix}Bg" x1="8" y1="4" x2="56" y2="62" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#212B25"/>
      <stop offset="55%" stop-color="#141B17"/>
      <stop offset="100%" stop-color="#0C110E"/>
    </linearGradient>
    <linearGradient id="{grad_prefix}Pin" x1="16" y1="10" x2="48" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#EA4B8C"/>
      <stop offset="52%" stop-color="#C8286B"/>
      <stop offset="100%" stop-color="#A91E58"/>
    </linearGradient>"""
    body = f"""  <rect width="64" height="64" rx="{bg_rx}" fill="url(#{grad_prefix}Bg)"/>
  {inner_stroke}
  <path d="{PIN_PATH}" fill="url(#{grad_prefix}Pin)"/>
  <path d="{FORK_PATH}" fill="#FFFDF9"/>"""
    return defs, body


def render_mark_svg(
    *,
    full_bleed: bool = False,
    small_size: bool = False,
    grad_prefix: str = "wgFork",
) -> str:
    """Return standalone 64x64 Culinary Fork Pin SVG."""
    defs, body = render_mark_inner(
        full_bleed=full_bleed, small_size=small_size, grad_prefix=grad_prefix
    )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" role="img" aria-label="wheresgood.food mark">
  <defs>
{defs}
  </defs>
{body}
</svg>
"""


def fetch_caveat_bold_font(dest_dir: pathlib.Path) -> pathlib.Path | None:
    """Download official Caveat 700 TTF from Google Fonts CSS for vector path outlining."""
    try:
        css_url = "https://fonts.googleapis.com/css2?family=Caveat:wght@700&display=swap"
        css = urllib.request.urlopen(
            urllib.request.Request(css_url, headers={"User-Agent": "Python-urllib/3.10"}),
            timeout=15,
        ).read().decode("utf-8")
        ttf_urls = re.findall(r"url\((https://[^)]+\.ttf)\)", css)
        if not ttf_urls:
            return None
        ttf_path = dest_dir / "Caveat-Bold.ttf"
        ttf_path.write_bytes(urllib.request.urlopen(ttf_urls[-1], timeout=15).read())
        return ttf_path
    except Exception:
        return None


def shape_caveat_wordmark(font_path: pathlib.Path, font_size: float = 47.0, tracking_em: float = -0.01):
    """Shape 'wheresgood' + '.food' with Caveat calt alternates + GPOS kern into SVG path data."""
    font = TTFont(font_path)
    upem = float(font["head"].unitsPerEm)
    cmap = font.getBestCmap()
    hmtx = font["hmtx"].metrics
    gs = font.getGlyphSet()

    text = "wheresgood.food"
    split_idx = len("wheresgood")
    glyphs = [cmap[ord(c)] for c in text]

    # Apply GSUB calt contextual alternates (LookupType 6 Format 3)
    if "GSUB" in font and font["GSUB"].table.FeatureList:
        gsub = font["GSUB"].table
        lkps = gsub.LookupList.Lookup
        calt_lkps = []
        for fr in gsub.FeatureList.FeatureRecord:
            if fr.FeatureTag == "calt":
                calt_lkps.extend(fr.Feature.LookupListIndex)
        for li in calt_lkps:
            lkp = lkps[li]
            for i in range(len(glyphs)):
                for st in lkp.SubTable:
                    if lkp.LookupType == 6 and st.Format == 3:
                        inp = st.InputCoverage
                        bt = st.BacktrackCoverage
                        la = st.LookAheadCoverage
                        if i + len(inp) > len(glyphs) or i < len(bt) or i + len(inp) + len(la) > len(glyphs):
                            continue
                        if not all(glyphs[i - 1 - k] in bt[k].glyphs for k in range(len(bt))):
                            continue
                        if not all(glyphs[i + k] in inp[k].glyphs for k in range(len(inp))):
                            continue
                        if not all(glyphs[i + len(inp) + k] in la[k].glyphs for k in range(len(la))):
                            continue
                        for rec in st.SubstLookupRecord:
                            target_lkp = lkps[rec.LookupListIndex]
                            pos = i + rec.SequenceIndex
                            for tst in target_lkp.SubTable:
                                if glyphs[pos] in tst.mapping:
                                    glyphs[pos] = tst.mapping[glyphs[pos]]
                        break

    # Optional GPOS PairPos kerning lookup
    def kern_dx(a: str, b: str) -> float:
        if "GPOS" not in font or not font["GPOS"].table.LookupList:
            return 0.0
        dx = 0.0
        for lkp in font["GPOS"].table.LookupList.Lookup:
            if lkp.LookupType != 2:
                continue
            for st in lkp.SubTable:
                if st.Format == 1 and st.Coverage and a in st.Coverage.glyphs:
                    idx = st.Coverage.glyphs.index(a)
                    for pvr in st.PairSet[idx].PairValueRecord:
                        if pvr.SecondGlyph == b and pvr.Value1:
                            dx += pvr.Value1.XAdvance or 0
                elif st.Format == 2 and st.Coverage and a in st.Coverage.glyphs:
                    c1 = st.ClassDef1.classDefs.get(a, 0)
                    c2 = st.ClassDef2.classDefs.get(b, 0)
                    rec = st.Class1Record[c1].Class2Record[c2]
                    if rec.Value1:
                        dx += rec.Value1.XAdvance or 0
        return dx

    scale = font_size / upem
    tracking_u = tracking_em * upem

    # First pass at origin (0, 0) baseline to compute exact glyph bounds
    pen_dark = SVGPathPen(gs)
    pen_rose = SVGPathPen(gs)
    bounds_pen = BoundsPen(gs)

    x_u = 0.0
    for idx, gname in enumerate(glyphs):
        if idx > 0:
            x_u += kern_dx(glyphs[idx - 1], gname) + tracking_u
        xf = (scale, 0, 0, -scale, x_u * scale, 0.0)
        target_pen = pen_dark if idx < split_idx else pen_rose
        gs[gname].draw(TransformPen(target_pen, xf))
        gs[gname].draw(TransformPen(bounds_pen, xf))
        x_u += hmtx[gname][0]

    xmin, ymin, xmax, ymax = bounds_pen.bounds
    return {
        "dark_d": pen_dark.getCommands(),
        "rose_d": pen_rose.getCommands(),
        "xmin": xmin,
        "ymin": ymin,
        "xmax": xmax,
        "ymax": ymax,
    }


def render_logo_svg(font_path: pathlib.Path | None) -> str:
    """Return horizontal vector lockup SVG (Culinary Fork Pin + outlined Caveat wordmark)."""
    defs, body = render_mark_inner(full_bleed=False, small_size=False, grad_prefix="wgLogo")
    mark_size = 50.0
    mark_scale = mark_size / 64.0
    mark_x = 4.0
    mark_y = 7.0

    if font_path and font_path.exists():
        shaped = shape_caveat_wordmark(font_path, font_size=46.0, tracking_em=-0.01)
        word_h = shaped["ymax"] - shaped["ymin"]
        text_x = mark_x + mark_size + 12.0 - shaped["xmin"]
        # Optically align wordmark vertical center with the mark center
        mark_cy = mark_y + mark_size / 2.0
        word_cy = (shaped["ymin"] + shaped["ymax"]) / 2.0
        baseline_y = round(mark_cy - word_cy + 1.0, 2)
        total_w = math.ceil(text_x + shaped["xmax"] + 6.0)
        total_h = 64
        wordmark_svg = f"""  <g transform="translate({text_x:.2f} {baseline_y:.2f})">
    <path d="{shaped['dark_d']}" fill="#141B17"/>
    <path d="{shaped['rose_d']}" fill="#C8286B"/>
  </g>"""
    else:
        total_w = 296
        total_h = 64
        wordmark_svg = """  <text x="66" y="42" font-family="'Caveat', cursive, sans-serif" font-size="38" font-weight="700" letter-spacing="-0.01em">
    <tspan fill="#141B17">wheresgood</tspan><tspan fill="#C8286B">.food</tspan>
  </text>"""

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{total_w}" height="{total_h}" viewBox="0 0 {total_w} {total_h}" fill="none" role="img" aria-label="wheresgood.food">
  <defs>
{defs}
  </defs>
  <g transform="translate({mark_x} {mark_y}) scale({mark_scale:.5f})">
{body}
  </g>
{wordmark_svg}
</svg>
"""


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
            bg_dots.append((x, y, "#C8286B", 2.9, 0.55))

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
        f'<circle cx="{x}" cy="{y}" r="4.6" fill="#C8286B" stroke="#FFFFFF" stroke-width="1.6"/>'
        for x, y in top10_dots
    )

    vb = view_box or f"0 0 {int(W)} {int(H)}"
    ho_jiak_label_svg = (
        ""
        if hide_ho_jiak_label
        else f"""  <g transform="translate({hj_x - 71} {hj_y - 10})">
    <rect width="63" height="20" rx="10" fill="#FFFFFF" stroke="#E5DFD5" stroke-width="1"/>
    <text x="31.5" y="13.5" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="10.5" font-weight="700" fill="#141B17">Ho Jiak</text>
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
  <circle cx="{fm_x}" cy="{fm_y}" r="4.8" fill="#C8286B" stroke="#FFFFFF" stroke-width="1.6"/>
  <circle cx="{bis_x}" cy="{bis_y}" r="5.2" fill="#C8286B" stroke="#FFFFFF" stroke-width="1.8"/>
  <g transform="translate({bis_x + 8} {bis_y - 10})">
    <rect width="70" height="20" rx="10" fill="#FFFFFF" stroke="#E5DFD5" stroke-width="1"/>
    <text x="10" y="13.5" font-family="'Plus Jakarta Sans',sans-serif" font-size="10.5" font-weight="700" fill="#141B17">Bistecca</text>
  </g>
  <circle cx="{hj_x}" cy="{hj_y}" r="5.2" fill="#C8286B" stroke="#FFFFFF" stroke-width="1.8"/>
{ho_jiak_label_svg}
  <circle cx="{icc_x}" cy="{icc_y}" r="11" fill="#141B17" fill-opacity="0.12"/>
  <circle cx="{icc_x}" cy="{icc_y}" r="6.2" fill="#141B17" stroke="#FFFFFF" stroke-width="2"/>
  <g transform="translate({icc_x - 86} {icc_y - 11})">
    <rect width="78" height="22" rx="11" fill="#141B17"/>
    <text x="39" y="14.5" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="10" font-weight="700" fill="#FFFFFF">ICC Sydney</text>
  </g>
  <circle cx="{so_x}" cy="{so_y}" r="20" fill="#C8286B" fill-opacity="0.16"/>
  <circle cx="{so_x}" cy="{so_y}" r="11.5" fill="#C8286B" fill-opacity="0.28"/>
  <path d="M{so_x} {so_y - 2} C{so_x - 1} {so_y - 2} {so_x - 9.5} {so_y - 12.5} {so_x - 9.5} {so_y - 18.5} A9.5 9.5 0 1 1 {so_x + 9.5} {so_y - 18.5} C{so_x + 9.5} {so_y - 12.5} {so_x + 1} {so_y - 2} {so_x} {so_y - 2}Z" fill="#C8286B" stroke="#FFFFFF" stroke-width="2.2"/>
  <circle cx="{so_x}" cy="{so_y - 18.5}" r="3.4" fill="#FFFFFF"/>
  <g transform="translate({so_x + 12} {so_y - 26})">
    <rect width="74" height="22" rx="11" fill="#FFFFFF" stroke="#C8286B" stroke-width="1.3"/>
    <text x="37" y="14.5" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-size="10.5" font-weight="800" fill="#141B17">Single O</text>
  </g>
</svg>"""


def build_og_preview_html(master: dict, thumbs: dict) -> str:
    """Candidate 3: Warm Paper x Espresso-Forest split with Strawberry Matcha accents & live map browser."""
    venues = master["venues"]
    pin_count = len(venues)
    map_count = sum(1 for v in venues if v.get("tier") != "hq")
    thread_count = master["thread_count"]
    deal_count = sum(1 for v in venues if v.get("deal"))
    mark_svg = render_mark_svg(full_bleed=False, small_size=False, grad_prefix="ogMark")
    map_svg = build_sydney_map_svg(venues)
    single_o_photo = thumbs.get("single-o", "")

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" />
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 1200px; height: 630px; overflow: hidden;
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    background: #F9F7F3;
    color: #141B17;
    -webkit-font-smoothing: antialiased;
  }}
  .split {{
    width: 1200px;
    height: 630px;
    display: grid;
    grid-template-columns: 46% 54%;
  }}
  .left {{
    background-color: #F9F7F3;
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
  .brand-icon {{
    width: 44px;
    height: 44px;
    flex-shrink: 0;
    filter: drop-shadow(0 5px 12px rgba(20, 27, 23, 0.16));
  }}
  .wordmark {{
    font-family: 'Caveat', cursive;
    font-size: 42px;
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 0.9;
    color: #141B17;
    transform: translateY(-2px);
  }}
  .wordmark .tld {{ color: #C8286B; }}
  .conf-pill {{
    background: #141B17;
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
    color: #141B17;
  }}
  h1 .accent {{ color: #C8286B; }}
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
    color: #141B17;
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
  .footer-bar strong {{ color: #141B17; font-weight: 700; }}

  /* Right Espresso-Forest Frame + Edge-Bleeding Map Browser */
  .right {{
    background-color: #141B17;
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
    background: #F9F7F3;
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
    color: #141B17;
  }}
  .nav-strip {{
    background: #F9F7F3;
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
    background: #141B17;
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
    color: #141B17;
    line-height: 1.1;
  }}
  .vf-badge {{
    display: inline-flex;
    align-items: center;
    background: #141B17;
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
          <div class="brand-icon">{mark_svg}</div>
          <div class="wordmark">wheresgood<span class="tld">.food</span></div>
        </div>
        <div class="conf-pill">NeurIPS 2026</div>
      </div>

      <div class="mid">
        <h1>Find where&rsquo;s<br/><span class="accent">actually good</span><br/>in Sydney.</h1>
        <div class="spot-pills">
          <span class="spot-pill"><span class="dot" style="background:#C8286B;"></span>{pin_count} Pins</span>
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


def build_x_avatar_html() -> str:
    """400x400 circular-safe X avatar using full-bleed Espresso-Forest bg and centered Culinary Fork Pin."""
    pin_defs = """    <linearGradient id="xAvPin" x1="16" y1="10" x2="48" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#EA4B8C"/>
      <stop offset="52%" stop-color="#C8286B"/>
      <stop offset="100%" stop-color="#A91E58"/>
    </linearGradient>"""
    pin_svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="290" height="290" fill="none" role="img" aria-label="wheresgood.food X avatar">
  <defs>
{pin_defs}
  </defs>
  <path d="{PIN_PATH}" fill="url(#xAvPin)"/>
  <path d="{FORK_PATH}" fill="#FFFDF9"/>
</svg>"""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 400px; height: 400px; overflow: hidden;
    background:
      radial-gradient(circle at 50% 48%, rgba(200, 40, 107, 0.22) 0%, rgba(200, 40, 107, 0) 62%),
      linear-gradient(155deg, #212B25 0%, #141B17 56%, #0C110E 100%);
    display: flex;
    align-items: center;
    justify-content: center;
  }}
  .pin-wrap {{
    display: flex;
    align-items: center;
    justify-content: center;
    transform: translateY(-4px);
    filter: drop-shadow(0 14px 28px rgba(0, 0, 0, 0.42));
  }}
</style>
</head>
<body>
  <div class="pin-wrap">{pin_svg}</div>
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

    mark_svg = render_mark_svg(full_bleed=False, small_size=False, grad_prefix="xBannerMark")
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
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" />
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 1500px; height: 500px; overflow: hidden;
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    background: #F9F7F3;
    color: #141B17;
    -webkit-font-smoothing: antialiased;
  }}
  .split {{
    width: 1500px;
    height: 500px;
    display: grid;
    grid-template-columns: 55% 45%;
  }}
  .left {{
    background-color: #F9F7F3;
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
  .brand-icon {{
    width: 42px;
    height: 42px;
    flex-shrink: 0;
    filter: drop-shadow(0 5px 12px rgba(20, 27, 23, 0.16));
  }}
  .wordmark {{
    font-family: 'Caveat', cursive;
    font-size: 44px;
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 0.9;
    color: #141B17;
    transform: translateY(-2px);
  }}
  .wordmark .tld {{ color: #C8286B; }}
  .conf-pill {{
    background: #141B17;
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
    color: #141B17;
  }}
  h1 .accent {{ color: #C8286B; }}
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
    color: #141B17;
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
  .footer-bar strong {{ color: #141B17; font-weight: 700; }}

  /* Right Espresso-Forest Frame + Edge-Bleeding Map Browser */
  .right {{
    background-color: #141B17;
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
    background: #F9F7F3;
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
    color: #141B17;
  }}
  .nav-strip {{
    background: #F9F7F3;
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
    background: #141B17;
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
    color: #141B17;
    line-height: 1.1;
  }}
  .vf-badge {{
    display: inline-flex;
    align-items: center;
    background: #141B17;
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
          <div class="brand-icon">{mark_svg}</div>
          <div class="wordmark">wheresgood<span class="tld">.food</span></div>
        </div>
        <div class="conf-pill">Sydney &middot; Melbourne</div>
      </div>

      <div class="mid">
        <h1>Find where&rsquo;s <span class="accent">actually good</span><br/>right now.</h1>
        <div class="spot-pills">
          <span class="spot-pill"><span class="dot" style="background:#C8286B;"></span>{total_spots} Verified Spots</span>
          <span class="spot-pill"><span class="dot" style="background:#C2410C;"></span>RestaurantBench</span>
          <span class="spot-pill"><span class="dot" style="background:#157347;"></span>Live Hours &amp; Deals</span>
          <span class="spot-pill"><span class="dot" style="background:#141B17;"></span>MCP + API</span>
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
    """Clean 1200x320 raster render of Culinary Fork Pin + Caveat 700 script wordmark."""
    mark_svg = render_mark_svg(full_bleed=False, small_size=False, grad_prefix="logoShow")
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Plus+Jakarta+Sans:wght@700&display=swap" rel="stylesheet" />
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 1200px; height: 320px; overflow: hidden;
    font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
    background-color: #F9F7F3;
    background-image: radial-gradient(rgba(20, 27, 23, 0.045) 1px, transparent 1px);
    background-size: 18px 18px;
    display: flex; align-items: center; justify-content: center;
  }}
  .lockup {{
    display: inline-flex;
    align-items: center;
    gap: 28px;
  }}
  .mark {{
    width: 108px;
    height: 108px;
    filter: drop-shadow(0 12px 26px rgba(20, 27, 23, 0.22));
  }}
  .text-col {{
    display: flex;
    flex-direction: column;
    gap: 6px;
  }}
  .wordmark {{
    font-family: 'Caveat', cursive;
    font-size: 108px;
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 0.9;
    color: #141B17;
  }}
  .wordmark .tld {{ color: #C8286B; }}
  .tagline {{
    font-size: 17px;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: #4E5E55;
    padding-left: 4px;
  }}
</style>
</head>
<body>
  <div class="lockup">
    <div class="mark">{mark_svg}</div>
    <div class="text-col">
      <div class="wordmark">wheresgood<span class="tld">.food</span></div>
      <div class="tagline">Sydney &middot; NeurIPS 2026 Live Food Atlas</div>
    </div>
  </div>
</body>
</html>"""


def render_icon_master(
    browser: str,
    *,
    full_bleed: bool,
    target_px: int = 512,
    small_size: bool = False,
) -> Image.Image:
    """Render SVG mark at 1024px supersampled and return crisp RGBA or RGB image."""
    svg = render_mark_svg(
        full_bleed=full_bleed, small_size=small_size, grad_prefix="iconRender"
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

    td_font = pathlib.Path(tempfile.mkdtemp(prefix="wg_font_"))
    try:
        caveat_ttf = fetch_caveat_bold_font(td_font)

        # 1. Vector SVGs
        mark_svg = render_mark_svg(full_bleed=False, small_size=False, grad_prefix="wgMark")
        logo_svg = render_logo_svg(caveat_ttf)
        for p in (
            ROOT / "favicon.svg",
            ASSETS_DIR / "logo-mark.svg",
            FULLSTACK_APP / "icon.svg",
            FULLSTACK_PUBLIC / "logo-mark.svg",
        ):
            p.write_text(mark_svg, encoding="utf-8")
        for p in (ASSETS_DIR / "logo.svg", FULLSTACK_PUBLIC / "logo.svg"):
            p.write_text(logo_svg, encoding="utf-8")
    finally:
        shutil.rmtree(td_font, ignore_errors=True)

    # 2. Squircle transparent PNG icons (512, 192, 48, 32, 16) + multi-size favicon.ico
    icon_512 = render_icon_master(browser, full_bleed=False, target_px=512, small_size=False)
    icon_512.save(ASSETS_DIR / "icon-512.png", format="PNG", optimize=True)
    icon_512.save(FULLSTACK_PUBLIC / "icon-512.png", format="PNG", optimize=True)

    icon_192 = icon_512.resize((192, 192), Image.Resampling.LANCZOS)
    icon_192.save(ASSETS_DIR / "icon-192.png", format="PNG", optimize=True)
    icon_192.save(FULLSTACK_PUBLIC / "icon-192.png", format="PNG", optimize=True)

    icon_48 = icon_512.resize((48, 48), Image.Resampling.LANCZOS)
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
    apple_512 = render_icon_master(browser, full_bleed=True, target_px=512, small_size=False)
    apple_180 = apple_512.resize((180, 180), Image.Resampling.LANCZOS).convert("RGB")
    apple_180.save(ROOT / "apple-touch-icon.png", format="PNG", optimize=True)
    apple_180.save(FULLSTACK_APP / "apple-icon.png", format="PNG", optimize=True)

    # 4. Web App Manifest for static GitHub Pages site (fullstack uses dynamic src/app/manifest.ts)
    manifest_root = {
        "name": "wheresgood.food — Sydney Food Atlas",
        "short_name": "wheresgood",
        "description": "Sydney NeurIPS 2026 Live Food Atlas: RestaurantBench rankings, live open hours, and 50% dining deals.",
        "start_url": "./",
        "display": "standalone",
        "background_color": "#EFF3F0",
        "theme_color": "#EFF3F0",
        "icons": [
            {"src": "./assets/icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "./assets/icon-512.png", "sizes": "512x512", "type": "image/png"},
        ],
    }
    (ROOT / "site.webmanifest").write_text(json.dumps(manifest_root, indent=2) + "\n", encoding="utf-8")

    # 5. Raster Logo Showcase (1200x320) & OG Social Preview (1200x630)
    logo_raw = edge_screenshot(browser, build_logo_showcase_html(), 1200, 320, scale=2)
    logo_final = logo_raw.resize((1200, 320), Image.Resampling.LANCZOS).convert("RGB")
    logo_final.save(ASSETS_DIR / "logo-wordmark.png", format="PNG", optimize=True)

    og_raw = edge_screenshot(browser, build_og_preview_html(master, thumbs), 1200, 630, scale=2)
    og_final = og_raw.resize((1200, 630), Image.Resampling.LANCZOS).convert("RGB")
    og_final.save(ASSETS_DIR / "og-preview.png", format="PNG", optimize=True)
    og_final.save(FULLSTACK_PUBLIC / "og-preview.png", format="PNG", optimize=True)

    # 6. X (Twitter) Avatar (400x400) & Header Banner (1500x500) for @wheresgoodfood
    x_avatar_raw = edge_screenshot(browser, build_x_avatar_html(), 400, 400, scale=2)
    x_avatar_final = x_avatar_raw.resize((400, 400), Image.Resampling.LANCZOS).convert("RGB")
    x_avatar_final.save(ASSETS_DIR / "x-avatar.png", format="PNG", optimize=True)

    x_banner_raw = edge_screenshot(
        browser, build_x_header_banner_html(master, melb_master, thumbs), 1500, 500, scale=2
    )
    x_banner_final = x_banner_raw.resize((1500, 500), Image.Resampling.LANCZOS).convert("RGB")
    x_banner_final.save(ASSETS_DIR / "x-header-banner.png", format="PNG", optimize=True)

    print("Generated all brand assets successfully.")


if __name__ == "__main__":
    main()
