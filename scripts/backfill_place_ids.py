#!/usr/bin/env python3
"""Backfill verified google_place_id values for Sydney venues using Places API (New).

Uses strictly `X-Goog-FieldMask: places.id` (IDs-Only Essentials SKU) so lookups
incur zero paid Places Details charges and never forward the API key across 3xx
redirects or log secret values.
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from build_site import build_google_maps_place_query

PLACES_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
FIELD_MASK = "places.id"
VALID_PLACE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,200}$")
MAX_RESPONSE_BYTES = 256 * 1024
RETRYABLE_HTTP_CODES = {429, 500, 502, 503, 504}


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Refuse HTTP redirects so X-Goog-Api-Key is never forwarded off-origin."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url,
            code,
            f"HTTP redirect blocked ({code})",
            headers,
            fp,
        )


NO_REDIRECT_OPENER = urllib.request.build_opener(NoRedirectHandler())


def is_valid_place_id(raw_id: Any) -> bool:
    """Validate that a Google Place ID matches expected safe identifier characters."""
    if not isinstance(raw_id, str):
        return False
    return bool(VALID_PLACE_ID_RE.fullmatch(raw_id))


def _validate_places_endpoint(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if (
        parsed.scheme != "https"
        or (parsed.hostname or "").lower() != "places.googleapis.com"
        or parsed.port is not None
        or parsed.username is not None
        or parsed.password is not None
    ):
        raise ValueError(f"Invalid Places API endpoint: {url}")
    return url


def _read_bounded(resp: Any, max_bytes: int = MAX_RESPONSE_BYTES) -> bytes:
    data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"HTTP response exceeded {max_bytes} byte limit")
    return data


def _atomic_write_text(path: pathlib.Path, content: str, encoding: str = "utf-8") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding=encoding,
            dir=path.parent,
            prefix=f".{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as f:
            tmp_path = f.name
            f.write(content)
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
        raise


def _load_api_key(api_key_file: str | None) -> str:
    if api_key_file:
        key_path = pathlib.Path(api_key_file).expanduser().resolve()
        return key_path.read_text(encoding="utf-8").strip()
    return os.environ.get("GOOGLE_PLACES_API_KEY", "").strip()


def lookup_place_id(
    text_query: str,
    lat: float,
    lng: float,
    api_key: str,
) -> tuple[str | None, str | None]:
    """Return (place_id, error_message) for one venue using IDs-Only Text Search."""
    endpoint = _validate_places_endpoint(PLACES_SEARCH_URL)
    payload = json.dumps(
        {
            "textQuery": text_query,
            "languageCode": "en",
            "regionCode": "AU",
            "maxResultCount": 1,
            "locationBias": {
                "circle": {
                    "center": {"latitude": float(lat), "longitude": float(lng)},
                    "radius": 500.0,
                }
            },
        }
    ).encode("utf-8")

    for attempt in range(2):
        req = urllib.request.Request(
            endpoint,
            data=payload,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "X-Goog-Api-Key": api_key,
                "X-Goog-FieldMask": FIELD_MASK,
            },
        )
        try:
            with NO_REDIRECT_OPENER.open(req, timeout=15) as resp:
                body = json.loads(_read_bounded(resp).decode("utf-8"))
            places = body.get("places") or []
            if not places:
                return None, None
            pid = places[0].get("id")
            if is_valid_place_id(pid):
                return pid, None
            return None, "invalid_place_id_format"
        except urllib.error.HTTPError as exc:
            err_body = ""
            try:
                err_body = exc.read(512).decode("utf-8", "ignore").replace("\n", " ").strip()[:160]
            except Exception:
                pass
            if exc.code in RETRYABLE_HTTP_CODES and attempt == 0:
                time.sleep(1.5)
                continue
            return None, f"http_{exc.code}: {err_body}"
        except Exception as exc:
            return None, f"request_error: {type(exc).__name__}"
    return None, "exhausted_retries"


def main() -> int:
    parser = argparse.ArgumentParser(description="Backfill google_place_id values via Places API (New)")
    parser.add_argument("--master", default=str(DATA_DIR / "venues_master.json"), help="Path to venues_master.json")
    parser.add_argument("--city", default=None, help="City context for query fallback (sydney or melbourne)")
    parser.add_argument("--api-key-file", default=None, help="Path to file containing Google Places API key")
    parser.add_argument("--refresh-all", action="store_true", help="Refresh even venues that already have a valid google_place_id")
    parser.add_argument("--dry-run", action="store_true", help="Query Places API without modifying venues_master.json")
    args = parser.parse_args()

    api_key = _load_api_key(args.api_key_file)
    if not api_key:
        print(json.dumps({"error": "missing_api_key"}), file=sys.stderr)
        return 2

    master_path = pathlib.Path(args.master).resolve()
    master = json.loads(master_path.read_text(encoding="utf-8"))
    venues = master.get("venues") or []
    targeted = [v for v in venues if v.get("tier") != "precinct"]
    default_city = (
        args.city
        or master.get("city")
        or ("melbourne" if "melbourne" in master_path.name.lower() else "sydney")
    )

    updated = 0
    skipped_existing = 0
    missing_ids: list[str] = []
    errors: list[dict[str, str]] = []

    for v in targeted:
        existing_id = v.get("google_place_id")
        if not args.refresh_all and is_valid_place_id(existing_id):
            skipped_existing += 1
            continue

        venue_city = str(v.get("city") or default_city).strip().lower() or "sydney"
        query = build_google_maps_place_query(
            v["name"], v.get("address"), v.get("neighborhood"), city=venue_city
        )
        if not query:
            missing_ids.append(v["id"])
            continue

        pid, err = lookup_place_id(query, float(v["lat"]), float(v["lng"]), api_key)
        time.sleep(0.08)
        if err:
            errors.append({"id": v["id"], "error": err})
            missing_ids.append(v["id"])
            if err.startswith("http_400") or err.startswith("http_401") or err.startswith("http_403"):
                break
            continue

        if pid:
            v["google_place_id"] = pid
            updated += 1
        else:
            missing_ids.append(v["id"])

    if not args.dry_run and updated > 0:
        _atomic_write_text(master_path, json.dumps(master, indent=2, ensure_ascii=False))

    summary = {
        "total_targeted": len(targeted),
        "updated": updated,
        "skipped_existing": skipped_existing,
        "missing_ids": missing_ids,
        "errors": errors,
        "dry_run": args.dry_run,
    }
    print(json.dumps(summary, indent=2))
    return 1 if errors and updated == 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
