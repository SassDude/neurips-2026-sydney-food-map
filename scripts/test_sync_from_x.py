"""Unit tests for scripts/sync_from_x.py and dataset invariants."""
import datetime
import http.server
import json
import pathlib
import sys
import tempfile
import threading
import unittest
from unittest import mock

SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))
import sync_from_x


def _sample_master():
    return {
        "title": "NeurIPS 2026 Sydney Food Citation Atlas",
        "last_synced_utc": "2026-12-05T15:30:00Z",
        "last_synced_label": "Dec 6, 2026",
        "thread_count": 39,
        "seen_tweet_ids": [],
        "origin": {"name": "ICC Sydney", "lat": -33.8752, "lng": 151.1997},
        "venues": [
            {
                "id": "icc-sydney",
                "canonical_name": "ICC Sydney",
                "name": "ICC Sydney",
                "rank": 0,
                "tier": "hq",
                "citations": 0,
                "category": "Conference HQ",
                "neighborhood": "Darling Harbour",
                "address": "14 Darling Dr, Sydney NSW 2000",
                "lat": -33.8752,
                "lng": 151.1997,
                "dist_km": 0.0,
                "walk_min": 0,
                "transit_label": "Venue HQ",
                "tips": "",
                "handles": [],
                "creators": [],
                "sources": [],
                "match_terms": ["ICC Sydney"],
                "urls": {},
            },
            {
                "id": "single-o",
                "canonical_name": "Single O",
                "name": "Single O",
                "rank": 1,
                "tier": "top10",
                "citations": 1,
                "category": "Coffee & Cafes",
                "neighborhood": "Surry Hills",
                "address": "60-64 Reservoir St, Surry Hills NSW 2010",
                "lat": -33.88118,
                "lng": 151.209681,
                "dist_km": 1.14,
                "walk_min": 18,
                "transit_label": "18m walk",
                "tips": "Coffee.",
                "handles": [{"handle": "@justiinqin", "url": "https://x.com/justiinqin/status/2124685139066118554"}],
                "creators": [{"handle": "@justiinqin", "platform": "x", "url": "https://x.com/justiinqin/status/2124685139066118554"}],
                "sources": ["x"],
                "match_terms": ["Single O", "Single-O"],
                "urls": {},
            },
            {
                "id": "bistecca",
                "canonical_name": "Bistecca",
                "name": "Bistecca",
                "rank": 2,
                "tier": "top10",
                "citations": 0,
                "category": "Steak & Bistro",
                "neighborhood": "CBD",
                "address": "3 Dalley St, Sydney NSW 2000",
                "lat": -33.8634,
                "lng": 151.2089,
                "dist_km": 1.56,
                "walk_min": 21,
                "transit_label": "21m walk",
                "tips": "Steak.",
                "handles": [],
                "creators": [],
                "sources": ["tiktok"],
                "match_terms": ["Bistecca"],
                "urls": {},
            },
        ],
    }


import re

ROOT_DIR = SCRIPTS_DIR.parent


class TestSyncFromX(unittest.TestCase):
    def test_joannaayou_teaser_detected_and_watched(self):
        post = {
            "id": "2126519618986787311",
            "handle": "@Joannaayou",
            "url": "https://x.com/Joannaayou/status/2126519618986787311",
            "text": "i shall ungatekeep my sydney food + bar spots for everyone flying in for neurips 2026! see in comments. u can thank me later",
        }
        needs, reason = sync_from_x.needs_conversation_expansion(post, [])
        self.assertEqual((needs, reason), (True, "comments_or_thread_teaser"))

        with tempfile.TemporaryDirectory() as tmp:
            data_dir = pathlib.Path(tmp)
            (data_dir / "venues_master.json").write_text(json.dumps(_sample_master()), encoding="utf-8")
            summary = sync_from_x.sync_posts([post], data_dir=data_dir)
            self.assertEqual(summary["watched_threads"], 1)
            self.assertEqual(summary["queued_for_review"], 0)

            watch = sync_from_x.load_watch_state(data_dir)
            entry = watch["conversations"].get("2126519618986787311")
            self.assertIsNotNone(entry)
            self.assertEqual(entry["status"], "pending_expansion")
            self.assertEqual(entry["reason"], "comments_or_thread_teaser")

    def test_nested_thread_bundle_expands_and_credits_both_fields(self):
        root = {
            "id": "2126519618986787311",
            "handle": "@Joannaayou",
            "url": "https://x.com/Joannaayou/status/2126519618986787311",
            "text": "i shall ungatekeep my sydney food + bar spots for everyone flying in for neurips 2026! see in comments. u can thank me later",
        }
        replies = [
            {
                "id": "2126519700000000001",
                "handle": "@Joannaayou",
                "url": "https://x.com/Joannaayou/status/2126519700000000001",
                "text": "1) Bistecca in the CBD for bistecca alla fiorentina and martinis",
            },
            {
                "id": "2126519800000000002",
                "handle": "@another_local",
                "url": "https://x.com/another_local/status/2126519800000000002",
                "text": "Also grab morning coffee at Single O in Surry Hills!",
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = pathlib.Path(tmp)
            (data_dir / "venues_master.json").write_text(json.dumps(_sample_master()), encoding="utf-8")
            # First ingest root teaser only, then ingest nested bundle with explicit approval
            sync_from_x.sync_posts([root], data_dir=data_dir)
            summary = sync_from_x.sync_posts(
                [{"root": root, "replies": replies}],
                approve_direct=True,
                data_dir=data_dir,
            )
            self.assertEqual(summary["expanded_threads"], 1)
            self.assertEqual(summary["new_mentions"], 2)

            master = json.loads((data_dir / "venues_master.json").read_text(encoding="utf-8"))
            by_id = {v["id"]: v for v in master["venues"]}
            bistecca = by_id["bistecca"]
            self.assertEqual(bistecca["citations"], 1)
            self.assertEqual(bistecca["handles"][0]["handle"], "@Joannaayou")
            self.assertIn("x", bistecca["sources"])
            self.assertTrue(
                any(c["handle"] == "@Joannaayou" and c["platform"] == "x" for c in bistecca["creators"])
            )

            single_o = by_id["single-o"]
            self.assertEqual(single_o["citations"], 2)
            self.assertTrue(
                any(c["handle"] == "@another_local" and c["platform"] == "x" for c in single_o["creators"])
            )

            watch = sync_from_x.load_watch_state(data_dir)
            self.assertEqual(watch["conversations"]["2126519618986787311"]["status"], "expanded")
            self.assertEqual(watch["conversations"]["2126519618986787311"]["expanded_reply_count"], 2)

    def test_default_queueing_nested_replies_and_invalid_identity_filtering(self):
        root = {
            "id": "2126519618986787311",
            "handle": "@Joannaayou",
            "url": "https://evil.example/forged",
            "text": "i shall ungatekeep my sydney food spots! see in comments.",
        }
        replies = [
            {
                "id": "2126519700000000001",
                "handle": "@Joannaayou",
                "url": "javascript:alert(1)",
                "text": "1) Bistecca in the CBD",
            },
            {
                "id": "not-numeric-id",
                "handle": "@validuser",
                "text": "Single O",
            },
            {
                "id": "2126519700000000003",
                "handle": "@=CMD()",
                "text": "Single O",
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = pathlib.Path(tmp)
            (data_dir / "venues_master.json").write_text(json.dumps(_sample_master()), encoding="utf-8")
            # Seed 105 pre-existing pending entries to ensure full list is retained without [-100:] truncation
            existing_pending = [
                {
                    "id": str(800000 + i),
                    "handle": "@seeduser",
                    "url": f"https://x.com/seeduser/status/{800000 + i}",
                    "text": "Seed",
                    "matched_venue_ids": [],
                    "status": "pending_review",
                }
                for i in range(105)
            ]
            (data_dir / "pending_review.json").write_text(json.dumps(existing_pending), encoding="utf-8")

            summary = sync_from_x.sync_posts(
                [{"root": root, "replies": replies}],
                data_dir=data_dir,
            )
            self.assertEqual(summary["new_mentions"], 0)
            self.assertEqual(summary["queued_for_review"], 1)
            self.assertEqual(summary["skipped_invalid"], 2)

            master = json.loads((data_dir / "venues_master.json").read_text(encoding="utf-8"))
            by_id = {v["id"]: v for v in master["venues"]}
            self.assertEqual(by_id["bistecca"]["citations"], 0)
            self.assertEqual(by_id["bistecca"]["handles"], [])

            pending = json.loads((data_dir / "pending_review.json").read_text(encoding="utf-8"))
            self.assertEqual(len(pending), 106)
            queued_reply = [p for p in pending if p["id"] == "2126519700000000001"][0]
            self.assertEqual(queued_reply["url"], "https://x.com/Joannaayou/status/2126519700000000001")
            self.assertEqual(queued_reply["matched_venue_ids"], ["bistecca"])

            watch = sync_from_x.load_watch_state(data_dir)
            self.assertEqual(watch["conversations"]["2126519618986787311"]["status"], "pending_review_replies")

    def test_external_guide_queues_urls(self):
        post = {
            "id": "2125857933292662878",
            "handle": "@blackbirdvc",
            "url": "https://x.com/blackbirdvc/status/2125857933292662878",
            "text": "Blackbird's Sydney Guide: NeurIPS Edition https://blackbirdfoundersuccess.notion.site/blackbird-sydney-guide-neurips-2026",
        }
        needs, reason = sync_from_x.needs_conversation_expansion(post, [])
        self.assertEqual((needs, reason), (True, "external_guide"))

        with tempfile.TemporaryDirectory() as tmp:
            data_dir = pathlib.Path(tmp)
            (data_dir / "venues_master.json").write_text(json.dumps(_sample_master()), encoding="utf-8")
            sync_from_x.sync_posts([post], data_dir=data_dir)
            watch = sync_from_x.load_watch_state(data_dir)
            entry = watch["conversations"]["2125857933292662878"]
            self.assertEqual(entry["status"], "pending_external_guide")
            self.assertEqual(
                entry["external_urls"],
                ["https://blackbirdfoundersuccess.notion.site/blackbird-sydney-guide-neurips-2026"],
            )

    def test_fetch_conversation_replies_v2_rejects_non_numeric_cid(self):
        with mock.patch.object(sync_from_x, "_x_api_get") as mock_get:
            self.assertEqual(sync_from_x.fetch_conversation_replies_v2("tok", "123 OR from:admin"), [])
            self.assertEqual(sync_from_x.fetch_conversation_replies_v2("tok", ""), [])
            self.assertEqual(sync_from_x.fetch_conversation_replies_v2("tok", "abc"), [])
            mock_get.assert_not_called()

    def test_extract_external_urls_rejects_unsafe_schemes_and_local_hosts(self):
        post = {
            "text": "Check https://neurips-sydney-2026.netlify.app/ and http://127.0.0.1:8080/secret",
            "external_urls": [
                "javascript:alert(1)",
                "data:text/html,<script>alert(1)</script>",
                "https://user:pass@evil.example/guide",
                "http://localhost:3000/admin",
                "http://[::1]/meta",
                "http://169.254.169.254/latest/meta-data/",
                "https://sydney.renee.wiki",
            ],
        }
        extracted = sync_from_x.extract_external_urls(post)
        self.assertEqual(
            extracted,
            [
                "https://sydney.renee.wiki",
                "https://neurips-sydney-2026.netlify.app/",
            ],
        )

    def test_x_api_get_blocks_off_origin_and_redirects(self):
        with mock.patch.object(sync_from_x.NO_REDIRECT_OPENER, "open") as mock_open:
            self.assertIsNone(sync_from_x._x_api_get("https://evil.example/2/tweets", "secret-token"))
            self.assertIsNone(sync_from_x._x_api_get("http://api.twitter.com/2/tweets", "secret-token"))
            self.assertIsNone(sync_from_x._x_api_get("https://api.twitter.com:8443/2/tweets", "secret-token"))
            mock_open.assert_not_called()

        class RedirectHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(302)
                self.send_header("Location", "https://attacker.example/steal-bearer")
                self.end_headers()

            def log_message(self, format, *args):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), RedirectHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            redirect_url = f"http://127.0.0.1:{srv.server_port}/2/tweets"
            with self.assertRaises(sync_from_x.urllib.error.HTTPError) as ctx:
                sync_from_x.NO_REDIRECT_OPENER.open(redirect_url, timeout=3)
            self.assertEqual(ctx.exception.code, 302)
            self.assertIn("blocked", str(ctx.exception).lower())
        finally:
            srv.shutdown()
            srv.server_close()

    def test_satire_filter_blocks_memes_allows_genuine(self):
        memes = [
            "Places you must visit: Mount Druitt, Redfern houso's, Hotel Maroubra at 2AM",
            "THE place you must eat at: Coogee Bay Hotel (ask for the chocolate ice cream)",
            "Forget Bondi, go to Lakemba Punch bowl Auburn Parramatta",
            "hi, i am one of the americans attending NeurIPS in Sydney. stop posting your Sydney recommendations.",
        ]
        for txt in memes:
            self.assertTrue(sync_from_x.is_satire(txt), f"Expected satire match for: {txt}")

        genuine = [
            "Ungatekeeping my Sydney spots for NeurIPS: Single O, Edition Roasters, Ho Jiak Haymarket",
            "If you want late-night HSP or banh mi near Darling Square, hit Marrickville Pork Roll!",
        ]
        for txt in genuine:
            self.assertFalse(sync_from_x.is_satire(txt), f"Unexpected satire match for: {txt}")

    def test_audit_validates_invariants_and_drift(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            d1 = root / "data"
            d2 = root / "fullstack_data"
            d1.mkdir()
            d2.mkdir()
            m = _sample_master()
            (d1 / "venues_master.json").write_text(json.dumps(m), encoding="utf-8")
            (d2 / "venues_master.json").write_text(json.dumps(m), encoding="utf-8")

            rep_ok = sync_from_x.run_audit(data_dir=d1, fullstack_data_dir=d2)
            self.assertEqual(rep_ok["invariant_violations"], [])
            self.assertFalse(rep_ok["fullstack_drift"])

            # Introduce drift + citation mismatch
            m_bad = _sample_master()
            m_bad["venues"][2]["citations"] = 1  # bistecca has 0 handles
            m_bad["venues"][1]["creators"] = []  # single-o missing @justiinqin in creators
            (d1 / "venues_master.json").write_text(json.dumps(m_bad), encoding="utf-8")

            rep_bad = sync_from_x.run_audit(data_dir=d1, fullstack_data_dir=d2)
            self.assertTrue(rep_bad["fullstack_drift"])
            issues = {x["issue"] for x in rep_bad["invariant_violations"]}
            self.assertIn("citations_mismatch", issues)
            self.assertIn("handle_missing_in_creators", issues)

    def test_emit_harvest_plan_defaults_to_at_least_one_week_lookback(self):
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = pathlib.Path(tmp)
            plan = sync_from_x.emit_harvest_plan(data_dir=data_dir)
            self.assertGreaterEqual(plan["lookback_days"], 7)
            self.assertGreaterEqual(plan["day_windows"], 8)
            sydney_today = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=11)).date()
            start_d = datetime.date.fromisoformat(plan["start_date"])
            self.assertLessEqual(start_d, sydney_today - datetime.timedelta(days=7))
            first_url = plan["searches"][0]["url"]
            self.assertIn("since%3A" + plan["searches"][0]["since"], first_url)
            self.assertIn("until%3A" + plan["searches"][0]["until"], first_url)

    def test_sanitize_x_identity_rejects_unicode_digits_and_over20_ids(self):
        self.assertIsNone(sync_from_x.sanitize_x_identity("@alice", "\u0661\u0662\u0663\u0664\u0665"))
        self.assertIsNone(sync_from_x.sanitize_x_identity("@alice", "1" * 21))
        self.assertEqual(
            sync_from_x.sanitize_x_identity("@alice", "1" * 20),
            ("@alice", f"https://x.com/alice/status/{'1' * 20}", "1" * 20),
        )

    def test_snowflake_to_utc_handles_oversized_ids_without_raising(self):
        self.assertIsNone(sync_from_x.snowflake_to_utc("9" * 25))
        self.assertIsNone(sync_from_x.snowflake_to_utc("\u0661\u0662\u0663\u0664\u0665"))
        dt = sync_from_x.snowflake_to_utc("2126519618986787311")
        self.assertIsNotNone(dt)
        self.assertEqual(dt.year, 2026)

    def test_extract_external_urls_rejects_trailing_dot_ipv4_mapped_and_ctrl(self):
        post = {
            "text": "Valid https://sydney.renee.wiki/guide",
            "external_urls": [
                "http://localhost./secret",
                "http://[::ffff:127.0.0.1]/secret",
                "https://good.example/a\x00b",
                "https://good.example\\evil/path",
                "https://blackbirdfoundersuccess.notion.site/blackbird-sydney-guide-neurips-2026",
            ],
        }
        self.assertEqual(
            sync_from_x.extract_external_urls(post),
            [
                "https://blackbirdfoundersuccess.notion.site/blackbird-sydney-guide-neurips-2026",
                "https://sydney.renee.wiki/guide",
            ],
        )

    def test_claimable_venue_ids_includes_all_physical_venues(self):
        import re
        master = json.loads((ROOT_DIR / "data" / "venues_master.json").read_text(encoding="utf-8"))
        phys_ids = {v["id"] for v in master["venues"] if v["tier"] in ("top10", "multi", "single")}
        val_txt = (ROOT_DIR / "fullstack" / "convex" / "validation.ts").read_text(encoding="utf-8")
        m = re.search(r"CLAIMABLE_VENUE_IDS\s*=\s*new Set<string>\(\[(.*?)\]\)", val_txt, re.S)
        self.assertIsNotNone(m, "CLAIMABLE_VENUE_IDS set missing in fullstack/convex/validation.ts")
        claimable = set(re.findall(r'"([^"]+)"', m.group(1)))
        missing = sorted(phys_ids - claimable)
        extra = sorted(claimable - phys_ids)
        self.assertEqual(missing, [], f"Physical venues missing from CLAIMABLE_VENUE_IDS: {missing}")
        self.assertEqual(extra, [], f"Unexpected non-physical/stale IDs in CLAIMABLE_VENUE_IDS: {extra}")

    def test_run10_sync_hardening_guards(self):
        # 1. Over-4300-digit input to snowflake_to_utc must return None safely without ValueError
        self.assertIsNone(sync_from_x.snowflake_to_utc("9" * 5000))
        self.assertIsNone(sync_from_x.snowflake_to_utc("1" * 21))

        # 2. extract_tweet_id_from_url rejects Unicode digits and >20-digit IDs
        self.assertIsNone(sync_from_x.extract_tweet_id_from_url("https://x.com/u/status/\u0661\u0662\u0663"))
        self.assertIsNone(sync_from_x.extract_tweet_id_from_url(f"https://x.com/u/status/{'1' * 21}"))
        self.assertEqual(
            sync_from_x.extract_tweet_id_from_url("https://x.com/odyzhou/status/2127230300552090024?s=20"),
            "2127230300552090024",
        )

        # 3. _is_safe_external_http_url blocks empty '@', non-canonical/shorthand IPv4, and CGNAT
        for bad in (
            "https://@example.com/",
            "http://2130706433/",
            "http://0x7f000001/",
            "http://0177.0.0.1/",
            "http://10.1/",
            "http://100.64.0.1/",
            "http://[64:ff9b::127.0.0.1]/",
        ):
            self.assertFalse(sync_from_x._is_safe_external_http_url(bad), f"Expected blocked URL: {bad}")
        self.assertTrue(sync_from_x._is_safe_external_http_url("https://www.sevenrooms.com/reservations/barcopains"))

        # 4. _parse_x_api_payload handles non-dict payloads, malformed tweet items, and explicit nulls
        self.assertEqual(sync_from_x._parse_x_api_payload([]), [])
        null_inc = sync_from_x._parse_x_api_payload(
            {
                "includes": None,
                "data": [None, {"author_id": "1"}, {"id": "2127230300552090024", "author_id": "missing", "entities": None}],
            }
        )
        self.assertEqual(len(null_inc), 1)
        self.assertEqual(null_inc[0]["handle"], "@unknown")
        parsed = sync_from_x._parse_x_api_payload(
            {
                "includes": {"users": [{"id": "u1", "username": "odyzhou"}]},
                "data": [{"id": "2127230300552090024", "author_id": "u1", "entities": None, "public_metrics": None, "referenced_tweets": None}],
            }
        )
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]["handle"], "@odyzhou")

        # 5. _x_api_get rejects oversized (>2 MiB) 2xx payloads cleanly
        class BigHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = b"{" + b" " * (sync_from_x.MAX_API_RESPONSE_BYTES + 128) + b"}"
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), BigHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with mock.patch.object(sync_from_x, "_is_valid_x_api_url", return_value=True):
                res = sync_from_x._x_api_get(f"http://127.0.0.1:{srv.server_port}/2/tweets", "tok")
            self.assertIsNone(res)
        finally:
            srv.shutdown()
            srv.server_close()

    def test_indexed_x_creator_extraction_and_batched_queries(self):
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = pathlib.Path(tmp)
            sample = _sample_master()
            sample["venues"][1]["handles"].extend(
                [
                    {"handle": "@justiinqin", "url": "https://x.com/justiinqin/status/2125000000000000000"},
                    {"handle": "@brianluidog", "url": "https://x.com/brianluidog"},
                    {"handle": "@bad handle!", "url": "https://x.com/bad"},
                    {"handle": "@tiktok_person", "url": "https://www.tiktok.com/@tiktok_person/video/123"},
                ]
            )
            sample["venues"][1]["creators"].append(
                {"handle": "@non_x_empty", "platform": "x", "url": ""}
            )
            (data_dir / "venues_master.json").write_text(json.dumps(sample), encoding="utf-8")

            creators = sync_from_x.extract_indexed_x_handles(data_dir)
            usernames = [c["username"] for c in creators]
            self.assertEqual(usernames, ["brianluidog", "justiinqin"])
            by_u = {c["username"]: c for c in creators}
            self.assertEqual(by_u["justiinqin"]["venue_count"], 1)
            self.assertEqual(by_u["justiinqin"]["latest_status_id"], "2125000000000000000")
            self.assertIsNone(by_u["brianluidog"]["latest_status_id"])

        synthetic = [f"user_{i}" for i in range(45)] + [
            "alice OR from:bob",
            "bad space",
            "a" * 16,
            "@user_0",
        ]
        batches = sync_from_x.build_indexed_creator_queries(synthetic, max_query_len=480)
        self.assertGreaterEqual(len(batches), 3)
        joined = "\n".join(batches)
        for q in batches:
            self.assertLessEqual(len(q), 480)
            self.assertTrue(q.startswith("(from:"))
            self.assertTrue(q.endswith("-is:retweet"))
        for i in range(45):
            self.assertIn(f"from:user_{i}", joined)
        self.assertNotIn("from:bob", joined)
        self.assertNotIn("bad space", joined)
        self.assertNotIn("a" * 16, joined)

        plan = sync_from_x.emit_creator_check_plan(lookback_days=2, data_dir=ROOT_DIR / "data")
        self.assertGreaterEqual(plan["indexed_creator_count"], 40)
        self.assertIn("@brianluidog", {c["handle"] for c in plan["creators"]})
        self.assertGreaterEqual(plan["batch_count"], 1)
        for search in plan["creator_searches"]:
            self.assertTrue(search["url"].startswith("https://x.com/search?"))
            self.assertIn("f=live", search["url"])
            self.assertIn("since%3A" + plan["since_date"], search["url"])


if __name__ == "__main__":
    unittest.main()
