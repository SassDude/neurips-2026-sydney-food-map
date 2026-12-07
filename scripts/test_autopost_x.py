"""Unit tests for scripts/autopost_x.py and scripts/render_creator_map.py."""
import datetime
import http.server
import io
import json
import pathlib
import sys
import tempfile
import threading
import unittest
import urllib.error
from unittest import mock

from PIL import Image

SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))

import autopost_x
import render_creator_map


def _make_venue(
    vid: str,
    name: str = "Test Bistro",
    *,
    tier: str = "single",
    business_status: str = "OPERATIONAL",
    citations: int = 1,
    rank: int | None = 10,
    neighborhood: str = "Surry Hills",
    lat: float = -33.8812,
    lng: float = 151.2097,
    creators: list[dict] | None = None,
) -> dict:
    return {
        "id": vid,
        "name": name,
        "tier": tier,
        "business_status": business_status,
        "citations": citations,
        "rank": rank,
        "cuisine": "Modern Australian",
        "category": "Bistro",
        "neighborhood": neighborhood,
        "lat": lat,
        "lng": lng,
        "creators": creators or [],
    }


class TestAutopostX(unittest.TestCase):
    def test_extract_x_creators_filters_platforms_exclusions_and_tweet_ids(self):
        master = {
            "venues": [
                _make_venue("hq-1", "ICC Sydney", tier="hq", creators=[{"handle": "@alice", "platform": "x", "url": "https://x.com/alice/status/100"}]),
                _make_venue("prec-1", "Spice Alley", tier="precinct", creators=[{"handle": "@alice", "platform": "x", "url": "https://x.com/alice/status/101"}]),
                _make_venue("closed-1", "Old Spot", business_status="CLOSED_PERMANENTLY", creators=[{"handle": "@alice", "platform": "x", "url": "https://x.com/alice/status/102"}]),
                _make_venue(
                    "v1",
                    "Single O",
                    creators=[
                        {"handle": "@Alice", "platform": "x", "url": "https://twitter.com/alice/status/200?s=20"},
                        {"handle": "@Alice", "platform": "x", "url": "https://x.com/someone_else/status/999"},
                        {"handle": "@p0stman.pat", "platform": "tiktok", "url": "https://www.tiktok.com/@p0stman.pat/video/123"},
                        {"handle": "@ig_creator", "platform": "instagram", "url": "https://www.instagram.com/reel/abc/"},
                        {"handle": "@wheresgoodfood", "platform": "x", "url": "https://x.com/wheresgoodfood/status/300"},
                        {"handle": "@too_long_username_16", "platform": "x", "url": ""},
                    ],
                ),
                _make_venue(
                    "v2",
                    "Reuben Hills",
                    creators=[
                        {"handle": "@alice", "platform": "x", "url": "https://x.com/Alice/status/250"},
                    ],
                ),
            ]
        }
        res = autopost_x.extract_x_creators(master, "sydney")
        self.assertEqual(list(res.keys()), ["@alice"])
        alice = res["@alice"]
        self.assertEqual(alice["venue_ids"], ["v1", "v2"])
        self.assertEqual(alice["source_tweet_ids"], ["200", "250"])

    def test_plan_posts_hybrid_thresholds_caps_cooldown_and_promotion(self):
        now = datetime.datetime(2026, 12, 7, 12, 0, 0, tzinfo=datetime.timezone.utc)
        venues = {
            f"s{i}": _make_venue(f"s{i}", f"Spot {i}", lat=-33.87 - i * 0.002, lng=151.20 + i * 0.002)
            for i in range(1, 20)
        }

        def make_creator(handle: str, vids: list[str], city: str = "sydney") -> dict:
            return {
                "city": city,
                "handle_key": handle.lower(),
                "handle": handle,
                "venue_ids": sorted(vids),
                "venues": [venues[v] for v in vids],
                "source_tweet_ids": ["123456789"],
            }

        creators_by_city = {
            "sydney": {
                "@big_new": make_creator("@big_new", ["s1", "s2", "s3", "s4"]),
                "@promoted": make_creator("@promoted", ["s5", "s6", "s7"]),
                "@baseline_delta_big": make_creator("@baseline_delta_big", ["s8", "s9", "s10", "s11"]),
                "@baseline_delta_small": make_creator("@baseline_delta_small", ["s12", "s13"]),
                "@baseline_unchanged": make_creator("@baseline_unchanged", ["s14"]),
                "@cool_creator": make_creator("@cool_creator", ["s15", "s16", "s17", "s18"]),
                "@small1": make_creator("@small1", ["s1"]),
                "@small2": make_creator("@small2", ["s2", "s3"]),
                "@small3": make_creator("@small3", ["s4"]),
                "@small4": make_creator("@small4", ["s5"]),
                "@small5": make_creator("@small5", ["s6"]),
            },
            "melbourne": {},
        }

        state = {
            "version": 1,
            "updated_utc": "2026-12-07T00:00:00Z",
            "creators": {
                "sydney:@promoted": {
                    "city": "sydney",
                    "handle": "@promoted",
                    "status": "roundup",
                    "announced_venue_ids": ["s5"],
                    "last_announced_utc": "2026-12-01T00:00:00Z",
                },
                "sydney:@baseline_delta_big": {
                    "city": "sydney",
                    "handle": "@baseline_delta_big",
                    "status": "baseline",
                    "announced_venue_ids": ["s8"],
                    "last_announced_utc": None,
                },
                "sydney:@baseline_delta_small": {
                    "city": "sydney",
                    "handle": "@baseline_delta_small",
                    "status": "baseline",
                    "announced_venue_ids": ["s12"],
                    "last_announced_utc": None,
                },
                "sydney:@baseline_unchanged": {
                    "city": "sydney",
                    "handle": "@baseline_unchanged",
                    "status": "baseline",
                    "announced_venue_ids": ["s14"],
                    "last_announced_utc": None,
                },
                "sydney:@cool_creator": {
                    "city": "sydney",
                    "handle": "@cool_creator",
                    "status": "spotlight",
                    "announced_venue_ids": ["s15"],
                    "last_announced_utc": "2026-12-06T12:00:00Z",  # 24h ago < 72h cooldown
                },
            },
            "post_history": [
                {"kind": "spotlight", "tweet_id": "999", "posted_utc": "2026-12-07T06:00:00Z"},
            ],
        }

        plan = autopost_x.plan_posts(
            creators_by_city,
            state,
            now_utc=now,
            max_spotlights_per_run=2,
            max_spotlights_per_24h=4,
            max_roundups_per_run=1,
            max_roundups_per_24h=1,
            roundup_max_handles=4,
            cooldown_hours=72,
        )

        # 2 spotlights selected (@big_new has 4 new, @baseline_delta_big has 3 new); @promoted deferred by cap; @cool_creator deferred by cooldown
        self.assertEqual([s["handle"] for s in plan["spotlights"]], ["@big_new", "@baseline_delta_big"])
        self.assertFalse(plan["spotlights"][0]["is_update"])
        self.assertTrue(plan["spotlights"][1]["is_update"])
        self.assertEqual(plan["spotlights"][1]["delta_venue_ids"], ["s10", "s11", "s9"])

        deferred_handles = {d["handle"]: d["defer_reason"] for d in plan["deferred_spotlights"]}
        self.assertEqual(deferred_handles.get("@promoted"), "cap")
        self.assertEqual(deferred_handles.get("@cool_creator"), "cooldown")

        # Baseline +1 new spot stays in pending_threshold
        self.assertEqual(len(plan["pending_threshold"]), 1)
        self.assertEqual(plan["pending_threshold"][0]["handle"], "@baseline_delta_small")

        # 5 small creators -> chunked into 4 and 1; max_roundups_per_run=1 picks first chunk of 4
        self.assertEqual(len(plan["roundups"]), 1)
        self.assertEqual(len(plan["roundups"][0]["handles"]), 4)
        self.assertEqual(len(plan["deferred_roundups"]), 1)
        self.assertEqual(len(plan["deferred_roundups"][0]["handles"]), 1)

        # 24h rolling cap blocks spotlights when already 4 in last 24h
        capped_state = dict(state)
        capped_state["post_history"] = [
            {"kind": "spotlight", "tweet_id": str(i), "posted_utc": "2026-12-07T08:00:00Z"}
            for i in range(4)
        ]
        capped_plan = autopost_x.plan_posts(creators_by_city, capped_state, now_utc=now)
        self.assertEqual(len(capped_plan["spotlights"]), 0)

        # Manual --spotlight --force bypasses both 24h cap and 72h cooldown
        forced_plan = autopost_x.plan_posts(
            creators_by_city,
            capped_state,
            now_utc=now,
            target_handle="@cool_creator",
            target_city="sydney",
            force=True,
        )
        self.assertEqual(len(forced_plan["spotlights"]), 1)
        self.assertEqual(forced_plan["spotlights"][0]["handle"], "@cool_creator")

    def test_tweet_composition_stays_within_280_weighted_chars(self):
        long_venues = [
            _make_venue(
                f"lv{i}",
                f"Extraordinarily Long Restaurant Name Number {i} With Tasting Menu",
                neighborhood="Pyrmont / Blackwattle Bay Precinct",
                citations=10 - i,
            )
            for i in range(8)
        ]
        spotlight_action = {
            "kind": "spotlight",
            "city": "melbourne",
            "handle": "@verylonghandle_",
            "venues": long_venues,
            "venue_ids": [v["id"] for v in long_venues],
            "delta_venue_ids": [v["id"] for v in long_venues[:3]],
            "is_update": True,
            "quote_tweet_id": "222333444",
        }
        sp = autopost_x.compose_spotlight_tweets(spotlight_action)
        self.assertLessEqual(autopost_x.weighted_tweet_len(sp["main_text"]), 280)
        self.assertLessEqual(autopost_x.weighted_tweet_len(sp["reply_text"]), 280)
        self.assertIn("https://wheresgood.food/melbourne?creator=verylonghandle_&tab=map", sp["reply_text"])
        self.assertNotIn("@verylonghandle_", sp["reply_text"].split("https://", 1)[1])

        roundup_action = {
            "kind": "roundup",
            "city": "sydney",
            "handles": ["@long_handle_001", "@long_handle_002", "@long_handle_003", "@long_handle_004"],
            "venues": [{**v, "_rec_handle": "@long_handle_001"} for v in long_venues[:4]],
            "venue_ids": [v["id"] for v in long_venues[:4]],
        }
        rp = autopost_x.compose_roundup_tweets(roundup_action)
        self.assertLessEqual(autopost_x.weighted_tweet_len(rp["main_text"]), 280)
        self.assertLessEqual(autopost_x.weighted_tweet_len(rp["reply_text"]), 280)
        self.assertIn("https://wheresgood.food/?tab=map", rp["reply_text"])

    def test_oauth1_header_rfc5849_deterministic(self):
        hdr = autopost_x.build_oauth1_header(
            "POST",
            "https://api.x.com/2/tweets",
            "ckey123",
            "csec456",
            "tok789",
            "tsec000",
            nonce="fixednonce123",
            timestamp="1700000000",
        )
        hdr2 = autopost_x.build_oauth1_header(
            "POST",
            "https://api.x.com/2/tweets",
            "ckey123",
            "csec456",
            "tok789",
            "tsec000",
            nonce="fixednonce123",
            timestamp="1700000000",
        )
        self.assertEqual(hdr, hdr2)
        self.assertTrue(hdr.startswith("OAuth "))
        self.assertIn('oauth_consumer_key="ckey123"', hdr)
        self.assertIn('oauth_signature_method="HMAC-SHA1"', hdr)
        self.assertIn('oauth_signature="', hdr)

    def test_x_api_client_upload_quote_fallback_reply_and_crash_safe_persistence(self):
        recorded: list[dict] = []
        fail_first_quote = True

        class MockXHandler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                nonlocal fail_first_quote
                length = int(self.headers.get("Content-Length") or "0")
                raw = self.rfile.read(length)
                ctype = self.headers.get("Content-Type", "")
                auth = self.headers.get("Authorization", "")
                recorded.append({"path": self.path, "ctype": ctype, "auth": auth, "raw": raw})

                if self.path == "/2/media/upload":
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({"data": {"id": "777888999"}}).encode("utf-8"))
                    return
                if self.path == "/2/media/metadata":
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(b"{}")
                    return
                if self.path == "/2/tweets":
                    body = json.loads(raw.decode("utf-8"))
                    if body.get("quote_tweet_id") and fail_first_quote:
                        fail_first_quote = False
                        self.send_response(403)
                        self.send_header("Content-Type", "application/json")
                        self.end_headers()
                        self.wfile.write(json.dumps({"detail": "Quoting disabled for target tweet"}).encode("utf-8"))
                        return
                    tid = "5550002" if body.get("reply") else "5550001"
                    self.send_response(201)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({"data": {"id": tid, "text": body["text"]}}).encode("utf-8"))
                    return
                if self.path == "/2/redirect":
                    self.send_response(302)
                    self.send_header("Location", "https://evil.example/steal")
                    self.end_headers()
                    return
                self.send_response(404)
                self.end_headers()

            def log_message(self, format, *args):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), MockXHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with self.assertRaises(ValueError):
                autopost_x.XApiV2Client(
                    api_key="k",
                    api_secret="s",
                    access_token="t",
                    access_token_secret="ts",
                    api_base="https://evil.example/2",
                )

            client = autopost_x.XApiV2Client(
                api_key="k",
                api_secret="s",
                access_token="t",
                access_token_secret="ts",
                api_base=f"http://127.0.0.1:{srv.server_port}/2",
                allow_loopback_http=True,
            )

            with self.assertRaises(urllib.error.HTTPError) as redir_ctx:
                client._request_json("POST", "/redirect", body=b"{}", content_type="application/json")
            self.assertEqual(redir_ctx.exception.code, 302)

            v1 = _make_venue("single-o", "Single O")
            v2 = _make_venue("bistecca", "Bistecca", lat=-33.8634, lng=151.2089)
            v3 = _make_venue("mr-wong", "Mr. Wong", lat=-33.8640, lng=151.2078)
            plan = {
                "spotlights": [{
                    "kind": "spotlight",
                    "city": "sydney",
                    "handle": "@justiinqin",
                    "handle_key": "@justiinqin",
                    "state_key": "sydney:@justiinqin",
                    "venues": [v1, v2, v3],
                    "venue_ids": ["bistecca", "mr-wong", "single-o"],
                    "new_venue_ids": ["bistecca", "mr-wong", "single-o"],
                    "delta_venue_ids": [],
                    "is_update": False,
                    "source_tweet_ids": ["111222333"],
                    "quote_tweet_id": "111222333",
                }],
                "roundups": [],
                "deferred_spotlights": [],
                "deferred_roundups": [],
                "pending_threshold": [],
                "budget": {},
            }

            with tempfile.TemporaryDirectory() as tmp:
                state_path = pathlib.Path(tmp) / "autopost_state.json"
                state = autopost_x.empty_autopost_state()
                summary = autopost_x.execute_plan(
                    plan,
                    state,
                    state_path,
                    client=client,
                    dry_run=False,
                    offline_maps=True,
                    inter_post_delay_s=0.0,
                    now_utc=datetime.datetime(2026, 12, 7, 12, 0, 0, tzinfo=datetime.timezone.utc),
                )
                self.assertEqual(len(summary["posted"]), 1)
                self.assertEqual(summary["posted"][0]["tweet_id"], "5550001")
                self.assertEqual(summary["posted"][0]["reply_tweet_id"], "5550002")

                persisted = autopost_x.load_autopost_state(state_path)
                rec = persisted["creators"]["sydney:@justiinqin"]
                self.assertEqual(rec["status"], "spotlight")
                self.assertEqual(rec["last_tweet_id"], "5550001")
                self.assertEqual(rec["last_reply_tweet_id"], "5550002")
                self.assertEqual(len(persisted["post_history"]), 1)

            paths = [r["path"] for r in recorded]
            self.assertIn("/2/media/upload", paths)
            self.assertIn("/2/media/metadata", paths)
            self.assertEqual(paths.count("/2/tweets"), 3)  # quote attempt (403) + retry without quote + self-reply
            upload_req = next(r for r in recorded if r["path"] == "/2/media/upload")
            self.assertIn("multipart/form-data; boundary=", upload_req["ctype"])
            self.assertTrue(upload_req["auth"].startswith("OAuth "))
            self.assertIn(b"\x89PNG\r\n\x1a\n", upload_req["raw"])
        finally:
            srv.shutdown()
            srv.server_close()

    def test_merge_autopost_states_precedence_and_union(self):
        local = {
            "version": 1,
            "creators": {
                "sydney:@a": {
                    "city": "sydney",
                    "handle": "@a",
                    "status": "baseline",
                    "announced_venue_ids": ["v1"],
                    "last_announced_utc": None,
                },
                "sydney:@b": {
                    "city": "sydney",
                    "handle": "@b",
                    "status": "roundup",
                    "announced_venue_ids": ["v2"],
                    "last_announced_utc": "2026-12-06T10:00:00Z",
                    "last_tweet_id": "10",
                },
            },
            "post_history": [
                {"kind": "roundup", "tweet_id": "10", "posted_utc": "2026-12-06T10:00:00Z"},
            ],
        }
        remote = {
            "version": 1,
            "creators": {
                "sydney:@a": {
                    "city": "sydney",
                    "handle": "@a",
                    "status": "spotlight",
                    "announced_venue_ids": ["v3"],
                    "last_announced_utc": "2026-12-07T05:00:00Z",
                    "last_tweet_id": "20",
                    "last_reply_tweet_id": "21",
                },
            },
            "post_history": [
                {"kind": "roundup", "tweet_id": "10", "reply_tweet_id": "11", "posted_utc": "2026-12-06T10:00:00Z"},
                {"kind": "spotlight", "tweet_id": "20", "reply_tweet_id": "21", "posted_utc": "2026-12-07T05:00:00Z"},
            ],
        }
        merged = autopost_x.merge_autopost_states(local, remote)
        self.assertEqual(merged["creators"]["sydney:@a"]["status"], "spotlight")
        self.assertEqual(merged["creators"]["sydney:@a"]["announced_venue_ids"], ["v1", "v3"])
        self.assertEqual(merged["creators"]["sydney:@a"]["last_reply_tweet_id"], "21")
        self.assertEqual(merged["creators"]["sydney:@b"]["status"], "roundup")
        self.assertEqual(len(merged["post_history"]), 2)
        self.assertEqual(merged["post_history"][0]["reply_tweet_id"], "11")

    def test_render_creator_and_roundup_map_pngs_and_tile_allowlist(self):
        # Esri tile URL validation & redirect blocking
        self.assertEqual(
            render_creator_map.build_tile_url(13, 7535, 4916, layer="base"),
            "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/13/4916/7535",
        )
        with self.assertRaises(ValueError):
            render_creator_map.build_tile_url(99, 0, 0)
        with self.assertRaises(ValueError):
            render_creator_map.build_tile_url(13, 7535, 4916, layer="evil")

        # Redirect blocking on tile NO_REDIRECT_OPENER
        class RedirectTileHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(302)
                self.send_header("Location", "http://127.0.0.1:9/secret")
                self.end_headers()

            def log_message(self, format, *args):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), RedirectTileHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                render_creator_map.NO_REDIRECT_OPENER.open(f"http://127.0.0.1:{srv.server_port}/tile.png", timeout=3)
            self.assertEqual(ctx.exception.code, 302)
        finally:
            srv.shutdown()
            srv.server_close()

        # Render offline creator PNGs with 1, 6, and 69 spots
        for count in (1, 6, 69):
            venues = [
                _make_venue(
                    f"p{i}",
                    f"Spot {i}",
                    lat=-33.86 - (i % 10) * 0.004,
                    lng=151.19 + (i // 10) * 0.005,
                    citations=max(1, 20 - i),
                    rank=i + 1,
                )
                for i in range(count)
            ]
            png = render_creator_map.render_creator_map_png("@tester", "sydney", venues, offline=True)
            self.assertTrue(png.startswith(b"\x89PNG\r\n\x1a\n"))
            with Image.open(io.BytesIO(png)) as img:
                self.assertEqual(img.size, (1200, 675))

        roundup_venues = [
            {**_make_venue("r1", "Lune Croissanterie", neighborhood="Fitzroy", lat=-37.798, lng=144.979), "_rec_handle": "@melb1"},
            {**_make_venue("r2", "Gimlet", neighborhood="CBD", lat=-37.815, lng=144.969), "_rec_handle": "@melb2"},
        ]
        rpng = render_creator_map.render_roundup_map_png("melbourne", ["@melb1", "@melb2"], roundup_venues, offline=True)
        self.assertTrue(rpng.startswith(b"\x89PNG\r\n\x1a\n"))
        with Image.open(io.BytesIO(rpng)) as img:
            self.assertEqual(img.size, (1200, 675))


if __name__ == "__main__":
    unittest.main()
