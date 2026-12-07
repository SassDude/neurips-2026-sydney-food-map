"""Fetch and bundle public Instagram and TikTok creator avatars for wheresgood.food.

Pure Python standard library (zero external dependencies) so it runs identically
locally and inside GitHub Actions. Saves validated image bytes into:
  - assets/avatars/<platform>/<handle>.<ext>
  - fullstack/public/avatars/<platform>/<handle>.<ext>
and writes the deterministic manifest:
  - data/creator_avatars.json
  - fullstack/data/creator_avatars.json
"""
from __future__ import annotations

import argparse
import html as html_lib
import json
import pathlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
FULLSTACK_DATA_DIR = ROOT / "fullstack" / "data"
ASSETS_AVATARS_ROOT = ROOT / "assets" / "avatars"
PUBLIC_AVATARS_ROOT = ROOT / "fullstack" / "public" / "avatars"
ASSETS_AVATARS_DIR = ASSETS_AVATARS_ROOT / "instagram"
PUBLIC_AVATARS_DIR = PUBLIC_AVATARS_ROOT / "instagram"
ASSETS_TIKTOK_DIR = ASSETS_AVATARS_ROOT / "tiktok"
PUBLIC_TIKTOK_DIR = PUBLIC_AVATARS_ROOT / "tiktok"

USER_AGENT = "wheresgood.food/1.0 (+https://wheresgood.food)"
CREATOR_HANDLE_RE = re.compile(
    r"^[A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?$", re.ASCII
)
IG_HANDLE_RE = CREATOR_HANDLE_RE
META_TAG_RE = re.compile(r"<meta\b[^>]*>", re.IGNORECASE)
IMG_TAG_RE = re.compile(r"<img\b[^>]*>", re.IGNORECASE)
ATTR_RE = re.compile(
    r'([a-zA-Z0-9_:.-]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\')', re.IGNORECASE
)
TIKTOK_AVATAR_JSON_RE = re.compile(r'"avatarThumbUrl"\s*:\s*"([^"]+)"')
MAX_AVATAR_BYTES = 512_000
MAX_HTML_BYTES = 2_000_000
REQUEST_TIMEOUT_SEC = 10
POLITE_DELAY_SEC = 0.35

TIKTOK_CDN_SUFFIXES = (
    ".tiktokcdn.com",
    ".tiktokcdn-us.com",
    ".tiktokcdn-eu.com",
    ".tiktokcdn-in.com",
    ".tiktokv.com",
    ".muscdn.com",
    ".ibytedtos.com",
    ".byteoversea.com",
)


def is_valid_creator_handle(raw: str | None) -> bool:
    if not raw or not isinstance(raw, str):
        return False
    clean = raw.strip().lstrip("@")
    if not clean or len(clean) > 30 or ".." in clean:
        return False
    return bool(CREATOR_HANDLE_RE.fullmatch(clean))


def is_valid_instagram_handle(raw: str | None) -> bool:
    return is_valid_creator_handle(raw)


def is_allowed_instagram_avatar_host(hostname: str | None = None) -> bool:
    host = (hostname or "").strip().rstrip(".").lower()
    if not host:
        return False
    return (
        host == "cdninstagram.com"
        or host.endswith(".cdninstagram.com")
        or host.endswith(".fbcdn.net")
    )


def is_allowed_tiktok_avatar_host(hostname: str | None = None) -> bool:
    host = (hostname or "").strip().rstrip(".").lower()
    if not host:
        return False
    return host == "tiktokcdn.com" or any(host.endswith(sfx) for sfx in TIKTOK_CDN_SUFFIXES)


def _validate_https_avatar_url(
    raw_url: str | None,
    host_check: Callable[[str | None], bool],
) -> str | None:
    if not raw_url or not isinstance(raw_url, str):
        return None
    cleaned = raw_url.strip()
    if not cleaned:
        return None
    try:
        parsed = urllib.parse.urlparse(cleaned)
    except Exception:
        return None
    if parsed.scheme.lower() != "https":
        return None
    if parsed.username or parsed.password or "@" in (parsed.netloc or ""):
        return None
    try:
        port = parsed.port
    except ValueError:
        return None
    if port not in (None, 443):
        return None
    if not host_check(parsed.hostname):
        return None
    return cleaned


def validate_instagram_avatar_url(raw_url: str | None) -> str | None:
    return _validate_https_avatar_url(raw_url, is_allowed_instagram_avatar_host)


def validate_tiktok_avatar_url(raw_url: str | None) -> str | None:
    return _validate_https_avatar_url(raw_url, is_allowed_tiktok_avatar_host)


def _parse_tag_attrs(tag: str) -> dict[str, str]:
    attrs: dict[str, str] = {}
    for attr_match in ATTR_RE.finditer(tag):
        key = attr_match.group(1).lower()
        val = (
            attr_match.group(2)
            if attr_match.group(2) is not None
            else (attr_match.group(3) or "")
        )
        attrs[key] = val
    return attrs


def extract_instagram_og_image(html_text: str) -> str | None:
    for tag_match in META_TAG_RE.finditer(html_text):
        attrs = _parse_tag_attrs(tag_match.group(0))
        if attrs.get("property", "").lower() == "og:image":
            raw_content = html_lib.unescape(attrs.get("content", "")).strip()
            if not raw_content:
                continue
            validated = validate_instagram_avatar_url(raw_content)
            if validated:
                return validated
    return None


def _unescape_json_url(raw: str) -> str:
    return re.sub(
        r"\\u([0-9a-fA-F]{4})",
        lambda m: chr(int(m.group(1), 16)),
        raw.replace("\\/", "/"),
    )


def extract_tiktok_embed_avatar(html_text: str) -> str | None:
    m = TIKTOK_AVATAR_JSON_RE.search(html_text)
    if m:
        candidate = _unescape_json_url(m.group(1)).strip()
        validated = validate_tiktok_avatar_url(candidate)
        if validated:
            return validated

    for img_match in IMG_TAG_RE.finditer(html_text):
        attrs = _parse_tag_attrs(img_match.group(0))
        if attrs.get("data-e2e", "") == "creator-profile-userInfo-Avatar":
            raw_src = html_lib.unescape(attrs.get("src", "")).strip()
            validated = validate_tiktok_avatar_url(raw_src)
            if validated:
                return validated
    return None


def detect_image_extension(data: bytes) -> str | None:
    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def _read_bounded(resp, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = resp.read(65536)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValueError(f"Upstream response exceeded {max_bytes} byte limit")
        chunks.append(chunk)
    return b"".join(chunks)


def _fetch_profile_and_avatar(
    profile_url: str,
    allowed_page_hosts: set[str],
    extractor: Callable[[str], str | None],
    url_validator: Callable[[str | None], str | None],
) -> tuple[bytes, str] | None:
    req = urllib.request.Request(
        profile_url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SEC) as resp:
        final_host = (urllib.parse.urlparse(resp.geturl()).hostname or "").lower()
        if final_host not in allowed_page_hosts:
            return None
        html_bytes = _read_bounded(resp, MAX_HTML_BYTES)

    avatar_url = extractor(html_bytes.decode("utf-8", errors="ignore"))
    if not avatar_url:
        return None

    img_req = urllib.request.Request(
        avatar_url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "image/jpeg,image/png,image/webp,image/*;q=0.8",
        },
    )
    with urllib.request.urlopen(img_req, timeout=REQUEST_TIMEOUT_SEC) as img_resp:
        final_img_url = url_validator(img_resp.geturl())
        if not final_img_url or getattr(img_resp, "status", 200) != 200:
            return None
        img_bytes = _read_bounded(img_resp, MAX_AVATAR_BYTES)

    ext = detect_image_extension(img_bytes)
    if not ext:
        return None
    return img_bytes, ext


def fetch_instagram_avatar_bytes(handle: str) -> tuple[bytes, str] | None:
    clean = handle.strip().lstrip("@").lower()
    if not is_valid_creator_handle(clean):
        return None
    return _fetch_profile_and_avatar(
        f"https://www.instagram.com/{clean}/",
        {"instagram.com", "www.instagram.com"},
        extract_instagram_og_image,
        validate_instagram_avatar_url,
    )


def fetch_tiktok_avatar_bytes(handle: str) -> tuple[bytes, str] | None:
    clean = handle.strip().lstrip("@").lower()
    if not is_valid_creator_handle(clean):
        return None
    return _fetch_profile_and_avatar(
        f"https://www.tiktok.com/embed/@{clean}",
        {"tiktok.com", "www.tiktok.com"},
        extract_tiktok_embed_avatar,
        validate_tiktok_avatar_url,
    )


def collect_catalog_handles(
    platform: str,
    data_dir: pathlib.Path = DATA_DIR,
) -> list[str]:
    target = platform.strip().lower()
    handles: set[str] = set()
    for fname in ("venues_master.json", "melbourne_venues_master.json"):
        path = data_dir / fname
        if not path.exists():
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        for venue in payload.get("venues") or []:
            for creator in venue.get("creators") or []:
                if (creator.get("platform") or "").lower() == target:
                    raw = (creator.get("handle") or "").strip().lstrip("@").lower()
                    if is_valid_creator_handle(raw):
                        handles.add(raw)
    return sorted(handles)


def collect_catalog_instagram_handles(data_dir: pathlib.Path = DATA_DIR) -> list[str]:
    return collect_catalog_handles("instagram", data_dir)


def _find_existing_ext(
    assets_dir: pathlib.Path,
    public_dir: pathlib.Path,
    handle_lower: str,
) -> str | None:
    for ext in ("jpg", "jpeg", "png", "webp"):
        fname = f"{handle_lower}.{ext}"
        if (assets_dir / fname).is_file() and (public_dir / fname).is_file():
            return ext
    return None


def _scan_platform_disk(platform: str) -> dict[str, str]:
    assets_dir = ASSETS_AVATARS_ROOT / platform
    public_dir = PUBLIC_AVATARS_ROOT / platform
    assets_dir.mkdir(parents=True, exist_ok=True)
    public_dir.mkdir(parents=True, exist_ok=True)

    out: dict[str, str] = {}
    for asset_file in sorted(assets_dir.iterdir()):
        if not asset_file.is_file():
            continue
        ext = asset_file.suffix.lstrip(".").lower()
        if ext not in ("jpg", "jpeg", "png", "webp"):
            continue
        stem = asset_file.stem.lower()
        if not is_valid_creator_handle(stem):
            continue
        pub_file = public_dir / asset_file.name
        if not pub_file.is_file():
            pub_file.write_bytes(asset_file.read_bytes())
        out[stem] = f"avatars/{platform}/{stem}.{ext}"
    return dict(sorted(out.items()))


def write_manifest_from_disk() -> dict[str, dict[str, str]]:
    manifest = {
        "instagram": _scan_platform_disk("instagram"),
        "tiktok": _scan_platform_disk("tiktok"),
    }
    serialized = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    (DATA_DIR / "creator_avatars.json").write_text(serialized, encoding="utf-8", newline="\n")
    FULLSTACK_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (FULLSTACK_DATA_DIR / "creator_avatars.json").write_text(
        serialized, encoding="utf-8", newline="\n"
    )
    return manifest


def _sync_platform_avatars(
    platform: str,
    fetcher: Callable[[str], tuple[bytes, str] | None],
    handles: list[str] | None = None,
    force: bool = False,
) -> tuple[int, int, int]:
    assets_dir = ASSETS_AVATARS_ROOT / platform
    public_dir = PUBLIC_AVATARS_ROOT / platform
    assets_dir.mkdir(parents=True, exist_ok=True)
    public_dir.mkdir(parents=True, exist_ok=True)

    targets = (
        sorted(
            {
                h.strip().lstrip("@").lower()
                for h in handles
                if is_valid_creator_handle(h)
            }
        )
        if handles
        else collect_catalog_handles(platform)
    )

    fetched = 0
    cached = 0
    missed = 0

    for idx, handle_lower in enumerate(targets):
        existing_ext = None if force else _find_existing_ext(assets_dir, public_dir, handle_lower)
        if existing_ext:
            cached += 1
            continue

        if idx > 0:
            time.sleep(POLITE_DELAY_SEC)

        try:
            res = fetcher(handle_lower)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
            print(f"  ERR  [{platform}] @{handle_lower}: {exc}")
            missed += 1
            continue

        if not res:
            print(f"  MISS [{platform}] @{handle_lower}: no avatar found")
            missed += 1
            continue

        img_bytes, ext = res
        for old_ext in ("jpg", "jpeg", "png", "webp"):
            if old_ext != ext:
                (assets_dir / f"{handle_lower}.{old_ext}").unlink(missing_ok=True)
                (public_dir / f"{handle_lower}.{old_ext}").unlink(missing_ok=True)

        fname = f"{handle_lower}.{ext}"
        (assets_dir / fname).write_bytes(img_bytes)
        (public_dir / fname).write_bytes(img_bytes)
        print(f"  OK   [{platform}] @{handle_lower} -> {fname} ({len(img_bytes)} bytes)")
        fetched += 1

    return fetched, cached, missed


def sync_instagram_avatars(
    handles: list[str] | None = None,
    force: bool = False,
) -> tuple[int, int, int]:
    res = _sync_platform_avatars("instagram", fetch_instagram_avatar_bytes, handles, force)
    manifest = write_manifest_from_disk()
    print(
        f"Synced instagram avatars: {res[0]} fetched, {res[1]} cached, {res[2]} missed; "
        f"manifest entries={len(manifest['instagram'])}"
    )
    return res


def sync_all_avatars(
    platform: str = "all",
    handles: list[str] | None = None,
    force: bool = False,
) -> None:
    target = platform.strip().lower()
    if target in ("all", "instagram"):
        ig_res = _sync_platform_avatars("instagram", fetch_instagram_avatar_bytes, handles, force)
        print(
            f"Instagram: {ig_res[0]} fetched, {ig_res[1]} cached, {ig_res[2]} missed"
        )
    if target in ("all", "tiktok"):
        tt_res = _sync_platform_avatars("tiktok", fetch_tiktok_avatar_bytes, handles, force)
        print(
            f"TikTok:    {tt_res[0]} fetched, {tt_res[1]} cached, {tt_res[2]} missed"
        )
    manifest = write_manifest_from_disk()
    print(
        f"Manifest updated: instagram={len(manifest['instagram'])}, tiktok={len(manifest['tiktok'])}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync public Instagram & TikTok creator avatars.")
    parser.add_argument(
        "--platform",
        choices=("all", "instagram", "tiktok"),
        default="all",
        help="Which creator platform(s) to sync (default: all).",
    )
    parser.add_argument(
        "--handles",
        nargs="+",
        help="Optional explicit creator handles to fetch instead of scanning master JSONs.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-fetch even if avatar file already exists on disk.",
    )
    args = parser.parse_args()
    sync_all_avatars(platform=args.platform, handles=args.handles, force=args.force)


if __name__ == "__main__":
    main()
