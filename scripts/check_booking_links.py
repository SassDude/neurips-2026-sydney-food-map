#!/usr/bin/env python3
"""
Static & live booking/deal link health auditor for Sydney & Melbourne datasets.

Enforces HTTPS-only public targets, SSRF/private-IP blocking across redirects,
bounded stream reads, and closed-venue invariants.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import ipaddress
import json
import re
import socket
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

REPO_ROOT = Path(__file__).resolve().parent.parent
DATASETS = [
    ("sydney", REPO_ROOT / "data" / "venues_master.json"),
    ("melbourne", REPO_ROOT / "data" / "melbourne_venues_master.json"),
]

SEVENROOMS_SLUG_RE = re.compile(r"^[a-z0-9_-]{2,64}$", re.I)
NOWBOOKIT_ACCT_RE = re.compile(r"^[0-9a-f-]{20,64}$", re.I)
DIGITS_RE = re.compile(r"^\d{1,12}$")

MAX_RESPONSE_BYTES = 1_048_576
DEFAULT_TIMEOUT_SEC = 8.0
MAX_REDIRECTS = 3
SYDNEY_TZ = ZoneInfo("Australia/Sydney")

USER_AGENT = "wheresgood-food-link-audit/1.0 (+https://wheresgood.food)"


_CGNAT_NET = ipaddress.IPv4Network("100.64.0.0/10")
_NAT64_NET = ipaddress.IPv6Network("64:ff9b::/96")
_SIXLOW_6TO4_NET = ipaddress.IPv6Network("2002::/16")
_OBFUSCATED_IP_LABEL_RE = re.compile(r"^(?:0x[0-9a-f]+|\d+)$")


def _is_public_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or getattr(ip, "is_site_local", False)
    ):
        return False
    if isinstance(ip, ipaddress.IPv4Address):
        if ip in _CGNAT_NET:
            return False
        return True
    if ip.ipv4_mapped is not None:
        return _is_public_ip(ip.ipv4_mapped)
    if ip in _NAT64_NET or ip in _SIXLOW_6TO4_NET or ip.teredo is not None:
        return False
    return True


def _is_obfuscated_ip_host(host: str) -> bool:
    labels = host.split(".")
    return 1 <= len(labels) <= 4 and all(
        _OBFUSCATED_IP_LABEL_RE.match(label) for label in labels
    )


def is_safe_public_audit_url(
    raw: str | None, *, resolve_dns: bool = False
) -> bool:
    """Validate an HTTPS public URL with no credentials or private/loopback hosts."""
    if not raw or not isinstance(raw, str):
        return False
    cleaned = raw.strip()
    if not cleaned or len(cleaned) > 1500:
        return False
    if any(ord(ch) <= 0x1F or ord(ch) == 0x7F for ch in cleaned):
        return False

    try:
        parsed = urllib.parse.urlsplit(cleaned)
    except ValueError:
        return False

    if parsed.scheme.lower() != "https":
        return False
    if parsed.username or parsed.password:
        return False
    if "\\" in parsed.netloc or "@" in parsed.netloc:
        return False

    try:
        port = parsed.port
    except ValueError:
        return False
    if port not in (None, 443):
        return False

    host = (parsed.hostname or "").strip("[]").rstrip(".").lower()
    if not host or ".." in host:
        return False
    if (
        host == "localhost"
        or host.endswith(".localhost")
        or host.endswith(".local")
        or host.endswith(".internal")
        or host.endswith(".arpa")
    ):
        return False

    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        if _is_obfuscated_ip_host(host):
            return False
        if resolve_dns:
            try:
                addrinfos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
            except OSError:
                return False
            if not addrinfos:
                return False
            for info in addrinfos:
                sockaddr = info[4]
                if not sockaddr:
                    return False
                resolved_raw = str(sockaddr[0]).split("%", 1)[0]
                try:
                    resolved_ip = ipaddress.ip_address(resolved_raw)
                except ValueError:
                    return False
                if not _is_public_ip(resolved_ip):
                    return False
        return True

    return _is_public_ip(ip)


def _is_google_maps_url(raw: str | None) -> bool:
    if not raw:
        return False
    try:
        parsed = urllib.parse.urlsplit(raw.strip())
        host = (parsed.hostname or "").lower()
        return host in {"google.com", "www.google.com"} and parsed.path.startswith(
            "/maps"
        )
    except ValueError:
        return False


def load_venues(path: Path) -> list[dict[str, Any]]:
    with path.open(encoding="utf-8") as fh:
        payload = json.load(fh)
    if isinstance(payload, dict) and isinstance(payload.get("venues"), list):
        return payload["venues"]
    if isinstance(payload, list):
        return payload
    raise ValueError(f"Unexpected venue schema in {path}")


def audit_dataset_static(venues: list[dict[str, Any]], city: str) -> list[dict[str, Any]]:
    """Run offline structural & URL-safety validation on all venues in a dataset."""
    issues: list[dict[str, Any]] = []
    for v in venues:
        vid = str(v.get("id") or "<unknown>")
        status = v.get("business_status")
        if status == "CLOSED_PERMANENTLY":
            for forbidden in (
                "booking_url",
                "booking_embed_url",
                "booking_embed_id",
                "booking_embed_type",
                "deal",
            ):
                if v.get(forbidden):
                    issues.append(
                        {
                            "city": city,
                            "venueId": vid,
                            "kind": "closed_venue_has_booking_or_deal",
                            "detail": f"Closed venue still has {forbidden!r}",
                        }
                    )
            if v.get("booking_mode") == "embedded":
                issues.append(
                    {
                        "city": city,
                        "venueId": vid,
                        "kind": "closed_venue_embedded",
                        "detail": "Closed venue has booking_mode='embedded'",
                    }
                )
            continue

        booking_url = v.get("booking_url")
        if booking_url:
            if not is_safe_public_audit_url(booking_url) or _is_google_maps_url(
                booking_url
            ):
                issues.append(
                    {
                        "city": city,
                        "venueId": vid,
                        "kind": "unsafe_booking_url",
                        "detail": f"Invalid booking_url: {booking_url!r}",
                    }
                )

        embed_url = v.get("booking_embed_url")
        if embed_url and not is_safe_public_audit_url(embed_url):
            issues.append(
                {
                    "city": city,
                    "venueId": vid,
                    "kind": "unsafe_embed_url",
                    "detail": f"Invalid booking_embed_url: {embed_url!r}",
                }
            )

        if v.get("booking_mode") == "embedded":
            etype = v.get("booking_embed_type")
            eid = str(v.get("booking_embed_id") or "")
            if etype == "sevenrooms":
                if not SEVENROOMS_SLUG_RE.match(eid):
                    issues.append(
                        {
                            "city": city,
                            "venueId": vid,
                            "kind": "invalid_sevenrooms_slug",
                            "detail": f"Bad SevenRooms slug: {eid!r}",
                        }
                    )
                if not embed_url or not embed_url.startswith(
                    "https://www.sevenrooms.com/"
                ):
                    issues.append(
                        {
                            "city": city,
                            "venueId": vid,
                            "kind": "invalid_sevenrooms_embed_url",
                            "detail": f"Bad SevenRooms embed URL: {embed_url!r}",
                        }
                    )
            elif etype == "nowbookit":
                parsed = urllib.parse.urlsplit(str(embed_url or ""))
                qs = urllib.parse.parse_qs(parsed.query)
                acct = (qs.get("accountid") or [""])[0]
                nvid = (qs.get("venueid") or [""])[0]
                if (
                    parsed.hostname != "bookings.nowbookit.com"
                    or not NOWBOOKIT_ACCT_RE.match(acct)
                    or not DIGITS_RE.match(nvid)
                ):
                    issues.append(
                        {
                            "city": city,
                            "venueId": vid,
                            "kind": "invalid_nowbookit_embed",
                            "detail": f"Bad NowBookIt embed URL: {embed_url!r}",
                        }
                    )
            elif etype == "opentable":
                rid = str(v.get("booking_embed_id") or v.get("opentable_rid") or "")
                if not DIGITS_RE.match(rid):
                    issues.append(
                        {
                            "city": city,
                            "venueId": vid,
                            "kind": "invalid_opentable_rid",
                            "detail": f"Bad OpenTable RID: {rid!r}",
                        }
                    )
            else:
                issues.append(
                    {
                        "city": city,
                        "venueId": vid,
                        "kind": "unknown_embed_type",
                        "detail": f"Unknown booking_embed_type: {etype!r}",
                    }
                )

        deal = v.get("deal")
        if isinstance(deal, dict):
            if deal.get("url") and not is_safe_public_audit_url(deal.get("url")):
                issues.append(
                    {
                        "city": city,
                        "venueId": vid,
                        "kind": "unsafe_deal_url",
                        "detail": f"Invalid deal URL: {deal.get('url')!r}",
                    }
                )
            purls = deal.get("platform_urls")
            if isinstance(purls, dict):
                for plat, purl in purls.items():
                    if purl and not is_safe_public_audit_url(purl):
                        issues.append(
                            {
                                "city": city,
                                "venueId": vid,
                                "kind": "unsafe_deal_platform_url",
                                "detail": f"Invalid deal platform URL ({plat}): {purl!r}",
                            }
                        )
    return issues


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url, code, f"Unexpected redirect blocked: {code}", headers, fp
        )


class _SafePublicRedirectHandler(urllib.request.HTTPRedirectHandler):
    def http_error_308(self, req, fp, code, msg, headers):
        return self.http_error_302(req, fp, code, msg, headers)

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        resolved = urllib.parse.urljoin(req.full_url, newurl)
        if not is_safe_public_audit_url(resolved, resolve_dns=True):
            raise ValueError(f"Blocked unsafe redirect target: {resolved}")
        count = getattr(req, "_redirect_hops", 0) + 1
        if count > MAX_REDIRECTS:
            raise ValueError(f"Too many redirects (>{MAX_REDIRECTS})")
        next_req = super().redirect_request(
            req, fp, 307 if code == 308 else code, msg, headers, resolved
        )
        if next_req is not None:
            setattr(next_req, "_redirect_hops", count)
        return next_req


_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler())
_SAFE_REDIRECT_OPENER = urllib.request.build_opener(_SafePublicRedirectHandler())


def _read_bounded(resp: Any, limit: int = MAX_RESPONSE_BYTES) -> bytes:
    buf = resp.read(limit + 1)
    if len(buf) > limit:
        return buf[:limit]
    return buf


def _target_sr_dates() -> tuple[str, str]:
    tomorrow = dt.datetime.now(SYDNEY_TZ).date() + dt.timedelta(days=1)
    return tomorrow.strftime("%m-%d-%Y"), tomorrow.strftime("%Y-%m-%d")


def _check_sevenrooms_venue(city: str, venue: dict[str, Any]) -> dict[str, Any]:
    vid = str(venue["id"])
    slug = str(venue["booking_embed_id"]).strip()
    sr_date, iso_date = _target_sr_dates()
    api_url = (
        "https://www.sevenrooms.com/api-yoa/availability/widget/range"
        f"?venue={urllib.parse.quote(slug)}&time_slot=19:00&party_size=2"
        f"&halo_size_interval=16&start_date={sr_date}&num_days=1&channel=SEVENROOMS_WIDGET"
    )
    req = urllib.request.Request(
        api_url,
        headers={"Accept": "application/json", "User-Agent": USER_AGENT},
    )
    try:
        with _NO_REDIRECT_OPENER.open(req, timeout=DEFAULT_TIMEOUT_SEC) as resp:
            raw = _read_bounded(resp)
            data = json.loads(raw.decode("utf-8", "replace"))
            api_status = data.get("status")
            avail = (data.get("data") or {}).get("availability")
            ok = resp.status == 200 and api_status == 200 and isinstance(avail, dict)
            shifts = avail.get(iso_date, []) if isinstance(avail, dict) else []
            bookable = sum(
                1
                for sh in (shifts or [])
                for t in (sh.get("times") or [])
                if t.get("type") == "book"
            )
            return {
                "city": city,
                "venueId": vid,
                "kind": "sevenrooms",
                "target": slug,
                "status": "ok" if ok else "broken",
                "httpStatus": resp.status,
                "apiStatus": api_status,
                "bookableTomorrow": bookable,
            }
    except urllib.error.HTTPError as err:
        return {
            "city": city,
            "venueId": vid,
            "kind": "sevenrooms",
            "target": slug,
            "status": "broken",
            "httpStatus": err.code,
            "error": str(err.reason),
        }
    except Exception as err:
        return {
            "city": city,
            "venueId": vid,
            "kind": "sevenrooms",
            "target": slug,
            "status": "broken",
            "error": f"{type(err).__name__}: {err}",
        }


def _check_public_url(
    city: str, venue_id: str, kind: str, url: str
) -> dict[str, Any]:
    if not is_safe_public_audit_url(url, resolve_dns=True):
        return {
            "city": city,
            "venueId": venue_id,
            "kind": kind,
            "target": url,
            "status": "broken",
            "error": "Blocked unsafe URL",
        }
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    if host.endswith("opentable.com") or host.endswith("opentable.com.au"):
        return {
            "city": city,
            "venueId": venue_id,
            "kind": kind,
            "target": url,
            "status": "skipped_akamai",
        }

    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0",
            "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
        },
    )
    try:
        with _SAFE_REDIRECT_OPENER.open(req, timeout=DEFAULT_TIMEOUT_SEC) as resp:
            _ = resp.read(8192)
            return {
                "city": city,
                "venueId": venue_id,
                "kind": kind,
                "target": url,
                "status": "ok" if 200 <= resp.status < 400 else "broken",
                "httpStatus": resp.status,
            }
    except urllib.error.HTTPError as err:
        if err.code in {403, 405, 429} and kind not in {"nowbookit", "sevenrooms"}:
            return {
                "city": city,
                "venueId": venue_id,
                "kind": kind,
                "target": url,
                "status": "waf_or_bot_blocked",
                "httpStatus": err.code,
            }
        return {
            "city": city,
            "venueId": venue_id,
            "kind": kind,
            "target": url,
            "status": "broken",
            "httpStatus": err.code,
            "error": str(err.reason),
        }
    except ssl.SSLError as err:
        return {
            "city": city,
            "venueId": venue_id,
            "kind": kind,
            "target": url,
            "status": "broken",
            "error": f"SSLError: {err}",
        }
    except Exception as err:
        return {
            "city": city,
            "venueId": venue_id,
            "kind": kind,
            "target": url,
            "status": "broken",
            "error": f"{type(err).__name__}: {err}",
        }


def _empty_kind_bucket() -> dict[str, int]:
    return {"checked": 0, "ok": 0, "broken": 0, "warnings": 0, "skipped": 0}


def run_audit(static_only: bool = False) -> dict[str, Any]:
    static_issues: list[dict[str, Any]] = []
    jobs: list[tuple[str, str, str, dict[str, Any] | str]] = []
    datasets_stats: dict[str, dict[str, int]] = {}

    for city, path in DATASETS:
        venues = load_venues(path)
        static_issues.extend(audit_dataset_static(venues, city))
        city_stat = {
            "totalDining": 0,
            "closedPermanently": 0,
            "embeddedTotal": 0,
            "sevenrooms": 0,
            "nowbookit": 0,
            "externalBooking": 0,
            "deals": 0,
        }
        for v in venues:
            if v.get("tier") in {"hq", "precinct"}:
                continue
            if v.get("business_status") == "CLOSED_PERMANENTLY":
                city_stat["closedPermanently"] += 1
                continue
            city_stat["totalDining"] += 1
            vid = str(v["id"])
            if (
                v.get("booking_mode") == "embedded"
                and v.get("booking_embed_type") == "sevenrooms"
                and v.get("booking_embed_id")
            ):
                city_stat["embeddedTotal"] += 1
                city_stat["sevenrooms"] += 1
                jobs.append(("sevenrooms", city, vid, v))
            elif (
                v.get("booking_mode") == "embedded"
                and v.get("booking_embed_type") == "nowbookit"
                and v.get("booking_embed_url")
            ):
                city_stat["embeddedTotal"] += 1
                city_stat["nowbookit"] += 1
                jobs.append(("nowbookit", city, vid, str(v["booking_embed_url"])))
            elif v.get("booking_mode") == "embedded":
                city_stat["embeddedTotal"] += 1
            elif v.get("booking_url"):
                city_stat["externalBooking"] += 1
                jobs.append(("external_booking", city, vid, str(v["booking_url"])))

            deal = v.get("deal")
            if isinstance(deal, dict):
                city_stat["deals"] += 1
                if deal.get("url"):
                    jobs.append(("deal", city, vid, str(deal["url"])))
                purls = deal.get("platform_urls")
                if isinstance(purls, dict):
                    for _, purl in purls.items():
                        if purl and purl != deal.get("url"):
                            jobs.append(("deal", city, vid, str(purl)))
        datasets_stats[city] = city_stat

    live_results: list[dict[str, Any]] = []
    if not static_only:
        def _run_job(item: tuple[str, str, str, dict[str, Any] | str]) -> dict[str, Any]:
            kind, city, vid, payload = item
            if kind == "sevenrooms":
                assert isinstance(payload, dict)
                return _check_sevenrooms_venue(city, payload)
            assert isinstance(payload, str)
            return _check_public_url(city, vid, kind, payload)

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            live_results = list(pool.map(_run_job, jobs))

    broken = [r for r in live_results if r.get("status") == "broken"]
    warnings = [r for r in live_results if r.get("status") == "waf_or_bot_blocked"]
    skipped = [r for r in live_results if r.get("status") == "skipped_akamai"]
    ok_count = sum(1 for r in live_results if r.get("status") == "ok")

    by_kind: dict[str, dict[str, int]] = {}
    for row in live_results:
        kind = str(row.get("kind") or "other")
        bucket = by_kind.setdefault(kind, _empty_kind_bucket())
        bucket["checked"] += 1
        st = row.get("status")
        if st == "ok":
            bucket["ok"] += 1
        elif st == "broken":
            bucket["broken"] += 1
        elif st == "waf_or_bot_blocked":
            bucket["warnings"] += 1
        elif st == "skipped_akamai":
            bucket["skipped"] += 1

    return {
        "checkedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "staticOnly": static_only,
        "summary": {
            "staticIssues": len(static_issues),
            "liveChecked": len(live_results),
            "ok": ok_count,
            "broken": len(broken),
            "warnings": len(warnings),
            "skipped": len(skipped),
        },
        "datasets": datasets_stats,
        "byKind": by_kind,
        "staticIssues": static_issues,
        "broken": broken,
        "warnings": warnings,
    }


def _md_escape(val: Any) -> str:
    return str(val or "").replace("\r", " ").replace("\n", " ").replace("|", "\\|").strip()


def render_markdown_summary(report: dict[str, Any]) -> str:
    """Render a compact GitHub-flavored Markdown report suitable for $GITHUB_STEP_SUMMARY."""
    s = report.get("summary") or {}
    healthy = s.get("staticIssues", 0) == 0 and s.get("broken", 0) == 0
    badge = "✅ PASS" if healthy else "❌ ISSUES FOUND"
    mode = "Static Only" if report.get("staticOnly") else "Static + Live HTTP"

    lines = [
        f"## Booking & Deal Link Audit — {badge}",
        "",
        f"- **Checked at:** `{_md_escape(report.get('checkedAt'))}` ({mode})",
        f"- **Static issues:** **{s.get('staticIssues', 0)}** | **Live checked:** **{s.get('liveChecked', 0)}** | **OK:** **{s.get('ok', 0)}** | **Broken:** **{s.get('broken', 0)}** | **WAF/Bot warnings:** {s.get('warnings', 0)} | **Skipped (Akamai):** {s.get('skipped', 0)}",
        "",
        "### City Dataset Coverage",
        "| City | Dining Venues | Closed | Embedded | SevenRooms | NowBookIt | External | Deals |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for city, st in (report.get("datasets") or {}).items():
        lines.append(
            f"| {_md_escape(city.title())} | {st.get('totalDining', 0)} | {st.get('closedPermanently', 0)} "
            f"| {st.get('embeddedTotal', 0)} | {st.get('sevenrooms', 0)} | {st.get('nowbookit', 0)} "
            f"| {st.get('externalBooking', 0)} | {st.get('deals', 0)} |"
        )

    by_kind = report.get("byKind") or {}
    if by_kind:
        lines.extend(
            [
                "",
                "### Live Checks Breakdown",
                "| Kind | Checked | OK | Broken | WAF Warn | Skipped |",
                "| --- | ---: | ---: | ---: | ---: | ---: |",
            ]
        )
        for kind, b in sorted(by_kind.items()):
            lines.append(
                f"| `{_md_escape(kind)}` | {b.get('checked', 0)} | {b.get('ok', 0)} "
                f"| {b.get('broken', 0)} | {b.get('warnings', 0)} | {b.get('skipped', 0)} |"
            )

    if report.get("staticIssues"):
        lines.extend(["", "### Static Validation Issues"])
        for issue in report["staticIssues"][:25]:
            lines.append(
                f"- `{_md_escape(issue.get('city'))}:{_md_escape(issue.get('venueId'))}` "
                f"({_md_escape(issue.get('kind'))}): {_md_escape(issue.get('detail'))}"
            )

    if report.get("broken"):
        lines.extend(["", "### Broken Live Targets"])
        for row in report["broken"][:25]:
            lines.append(
                f"- `{_md_escape(row.get('city'))}:{_md_escape(row.get('venueId'))}` "
                f"({_md_escape(row.get('kind'))}) — HTTP `{_md_escape(row.get('httpStatus'))}` "
                f"{_md_escape(row.get('error'))} (`{_md_escape(row.get('target'))}`)"
            )

    if report.get("warnings"):
        lines.extend(["", f"### WAF / Bot-Protected Targets ({len(report['warnings'])})"])
        for row in report["warnings"][:15]:
            lines.append(
                f"- `{_md_escape(row.get('city'))}:{_md_escape(row.get('venueId'))}` "
                f"({_md_escape(row.get('kind'))}) — HTTP `{_md_escape(row.get('httpStatus'))}`"
            )

    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Audit Sydney & Melbourne booking links.")
    parser.add_argument("--static-only", action="store_true", help="Skip live HTTP checks.")
    parser.add_argument("--strict", action="store_true", help="Exit 1 on static or broken issues.")
    parser.add_argument("--json-out", type=str, default="", help="Optional path to write JSON report.")
    parser.add_argument(
        "--markdown-summary",
        type=str,
        default="",
        help="Optional path to write a Markdown summary report (e.g. $GITHUB_STEP_SUMMARY).",
    )
    args = parser.parse_args(argv)

    report = run_audit(static_only=args.static_only)
    if args.json_out:
        out_path = Path(args.json_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if args.markdown_summary:
        md_path = Path(args.markdown_summary)
        md_path.parent.mkdir(parents=True, exist_ok=True)
        md_path.write_text(render_markdown_summary(report), encoding="utf-8")

    s = report["summary"]
    print(
        f"Booking link audit: staticIssues={s['staticIssues']} "
        f"liveChecked={s['liveChecked']} ok={s['ok']} broken={s['broken']} "
        f"warnings={s['warnings']} skipped={s['skipped']}"
    )
    for issue in report["staticIssues"]:
        print(f"  [STATIC] {issue['city']}:{issue['venueId']} ({issue['kind']}): {issue['detail']}")
    for row in report["broken"]:
        print(
            f"  [BROKEN] {row['city']}:{row['venueId']} ({row['kind']} {row.get('target')}): "
            f"http={row.get('httpStatus')} err={row.get('error')}"
        )

    if args.strict and (s["staticIssues"] > 0 or s["broken"] > 0):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
