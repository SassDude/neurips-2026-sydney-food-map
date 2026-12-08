import csv
import json
import pathlib
import re
import tempfile
import unittest
from unittest import mock
import zipfile

import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import build_site
import sync_from_social
import sync_from_x


class SecurityRegressionTests(unittest.TestCase):
    def test_single_pass_placeholder_prevents_reexpansion(self):
        tpl = (
            '<div class="kicker">__SYNCED_LABEL__</div>'
            '<script>const VENUES = __VENUES_JSON__; const TRAILS = __TRAILS_JSON__; '
            'const EVENTS_SEED = __EVENTS_JSON__;</script>'
        )
        venues = [{"id": "single-o", "handles": [{"handle": "@__EVENTS_JSON__", "url": "https://x.com/__EVENTS_JSON__/status/123"}]}]
        trails = [{"id": "t1", "stops": ["single-o"]}]
        events = [{"id": "ev1", "title": "__TRAILS_JSON__ Dinner"}]

        rendered = build_site.render_template_single_pass(
            tpl,
            {
                "__SYNCED_LABEL__": "Dec <6>, 2026",
                "__VENUES_JSON__": json.dumps(venues).replace("</", "<\\/"),
                "__TRAILS_JSON__": json.dumps(trails).replace("</", "<\\/"),
                "__EVENTS_JSON__": json.dumps(events).replace("</", "<\\/"),
            },
        )
        self.assertIn("Dec <6>, 2026", rendered)
        self.assertIn('"@__EVENTS_JSON__"', rendered)
        self.assertIn('"__TRAILS_JSON__ Dinner"', rendered)
        # Ensure __VENUES_JSON__ literal contains raw "@__EVENTS_JSON__" and NOT expanded events JSON
        venues_segment = rendered.split("const VENUES = ", 1)[1].split("; const TRAILS =", 1)[0]
        parsed_venues = json.loads(venues_segment)
        self.assertEqual(parsed_venues[0]["handles"][0]["handle"], "@__EVENTS_JSON__")

    def test_csv_formula_neutralization_preserves_numbers(self):
        self.assertEqual(build_site.neutralize_csv_cell("@SUM(1)"), "'@SUM(1)")
        self.assertEqual(build_site.neutralize_csv_cell("=HYPERLINK(\"a\",\"b\")"), "'=HYPERLINK(\"a\",\"b\")")
        self.assertEqual(build_site.neutralize_csv_cell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0")
        self.assertEqual(build_site.neutralize_csv_cell("-1+1"), "'-1+1")
        self.assertEqual(build_site.neutralize_csv_cell("\t1+1"), "'\t1+1")
        self.assertEqual(build_site.neutralize_csv_cell("\r=1"), "'\r=1")
        self.assertEqual(build_site.neutralize_csv_cell("\n=1+1"), "'\n=1+1")
        self.assertEqual(build_site.neutralize_csv_cell(-33.8752), -33.8752)
        self.assertEqual(build_site.neutralize_csv_cell(42), 42)
        self.assertEqual(build_site.neutralize_csv_cell("Single O"), "Single O")
        self.assertEqual(build_site.safe_csv_number("=1+1"), "'=1+1")
        self.assertEqual(build_site.safe_csv_number(float("nan")), "")
        self.assertEqual(build_site.safe_csv_number(-33.8752), -33.8752)

        csv_file = ROOT / "neurips_2026_sydney_food.csv"
        with csv_file.open("r", encoding="utf-8-sig", newline="") as f:
            rows = list(csv.reader(f))
        self.assertGreater(len(rows), 100)
        for row in rows[1:]:
            for col_idx, cell in enumerate(row):
                if not cell:
                    continue
                if cell[0] == "-" and col_idx in (7, 8, 9):
                    float(cell)
                    continue
                self.assertNotIn(
                    cell[0],
                    build_site.FORMULA_PREFIXES,
                    f"Unneutralized formula prefix in col {col_idx}: {cell!r}",
                )

    def test_safe_x_status_url_blocks_non_x_and_script_schemes(self):
        self.assertEqual(
            build_site.safe_x_status_url("@alice", "javascript:alert(1)"),
            "",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@alice", "https://phishing.example/post"),
            "",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@alice", "https://x.com/other/status/12345"),
            "",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@alice", "https://x.com/alice/likes"),
            "",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@alice", "https://twitter.com/Alice/status/12345?s=20"),
            "https://x.com/Alice/status/12345",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@alice", "https://x.com/alice/status/12345"),
            "https://x.com/alice/status/12345",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@p0stmanpat_", "https://x.com/p0stmanpat_"),
            "https://x.com/p0stmanpat_",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@p0stmanpat_", "https://twitter.com/p0stmanpat_/?s=20"),
            "https://x.com/p0stmanpat_",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@p0stmanpat_", "https://x.com/otheruser"),
            "",
        )
        self.assertEqual(
            build_site.safe_x_status_url("@p0stmanpat_", "https://x.com/p0stmanpat_/following"),
            "",
        )

    def test_kml_cdata_breakout_escaped(self):
        fake_venue = {
            "id": "v1",
            "name": "Test Spot",
            "tier": "single",
            "rank": None,
            "citations": 1,
            "category": "Coffee & Cafes",
            "neighborhood": "CBD",
            "address": "1 Test St ]]> <script>alert(1)</script>",
            "transit_label": "5m walk",
            "dist_km": 0.4,
            "tips": "Great coffee ]]>",
            "handles": [],
            "lat": -33.87,
            "lng": 151.20,
            "urls": {
                "directions_from_icc": "https://www.google.com/maps",
                "directions_from_here": "https://www.google.com/maps",
                "google_maps": "https://www.google.com/maps",
            },
        }
        pm = build_site.placemark_xml(fake_venue)
        self.assertNotIn("]]><script>", pm)
        self.assertIn("]]&gt; &lt;script&gt;", pm)

    def test_sync_from_x_validates_handles_canonicalizes_urls_and_queues_by_default(self):
        self.assertIsNone(sync_from_x.sanitize_x_identity("@=SUM(1)", "12345"))
        self.assertIsNone(sync_from_x.sanitize_x_identity("@too_long_username_16", "12345"))
        self.assertIsNone(sync_from_x.sanitize_x_identity("@alice", "not_a_tweet_id"))
        self.assertEqual(
            sync_from_x.sanitize_x_identity("@alice", "987654321"),
            ("@alice", "https://x.com/alice/status/987654321", "987654321"),
        )

        with tempfile.TemporaryDirectory() as tmp:
            tmp_data = pathlib.Path(tmp)
            master_fixture = {
                "thread_count": 1,
                "seen_tweet_ids": [],
                "venues": [
                    {
                        "id": "single-o",
                        "name": "Single O",
                        "canonical_name": "Single O",
                        "tier": "single",
                        "citations": 1,
                        "handles": [{"handle": "@orig", "url": "https://x.com/orig/status/1"}],
                        "match_terms": ["Single O"],
                    }
                ],
            }
            (tmp_data / "venues_master.json").write_text(
                json.dumps(master_fixture), encoding="utf-8"
            )
            posts = [
                {
                    "id": "111222333",
                    "handle": "@alice",
                    "url": "javascript:alert(1)",
                    "text": "Single O coffee was great",
                },
                {
                    "id": "444555666",
                    "handle": "@=CMD()",
                    "url": "https://evil.example/",
                    "text": "Single O",
                },
            ]
            with mock.patch.object(sync_from_x, "DATA_DIR", tmp_data):
                res = sync_from_x.sync_posts(posts)
            self.assertEqual(res["new_mentions"], 0)
            self.assertEqual(res["queued_for_review"], 1)
            self.assertEqual(res["skipped_invalid"], 1)

            updated_master = json.loads((tmp_data / "venues_master.json").read_text(encoding="utf-8"))
            self.assertEqual(len(updated_master["venues"][0]["handles"]), 1)
            self.assertNotIn("111222333", updated_master["seen_tweet_ids"])

            pending = json.loads((tmp_data / "pending_review.json").read_text(encoding="utf-8"))
            self.assertEqual(len(pending), 1)
            self.assertEqual(pending[0]["url"], "https://x.com/alice/status/111222333")
            self.assertEqual(pending[0]["matched_venue_ids"], ["single-o"])

            # Duplicate default ingest should neither duplicate pending nor mark seen
            with mock.patch.object(sync_from_x, "DATA_DIR", tmp_data):
                res_dup = sync_from_x.sync_posts([posts[0]])
            self.assertEqual(res_dup["queued_for_review"], 0)
            self.assertEqual(len(json.loads((tmp_data / "pending_review.json").read_text(encoding="utf-8"))), 1)

            # Seed >100 pending entries to ensure queue is never silently truncated
            many_pending = pending + [
                {"id": str(9000 + i), "handle": "@other", "url": f"https://x.com/other/status/{9000 + i}", "text": "x", "matched_venue_ids": [], "status": "pending_review"}
                for i in range(105)
            ]
            (tmp_data / "pending_review.json").write_text(json.dumps(many_pending), encoding="utf-8")

            # Explicit --approve-direct consumes the queued post once and marks seen
            with mock.patch.object(sync_from_x, "DATA_DIR", tmp_data):
                res_app = sync_from_x.sync_posts([posts[0]], approve_direct=True)
            self.assertEqual(res_app["new_mentions"], 1)
            updated_after = json.loads((tmp_data / "venues_master.json").read_text(encoding="utf-8"))
            self.assertEqual(len(updated_after["venues"][0]["handles"]), 2)
            self.assertIn("111222333", updated_after["seen_tweet_ids"])
            remaining_pending = json.loads((tmp_data / "pending_review.json").read_text(encoding="utf-8"))
            self.assertEqual(len(remaining_pending), 105)
            self.assertNotIn("111222333", {p["id"] for p in remaining_pending})

            # Second --approve-direct is a no-op
            with mock.patch.object(sync_from_x, "DATA_DIR", tmp_data):
                res_again = sync_from_x.sync_posts([posts[0]], approve_direct=True)
            self.assertEqual(res_again["new_mentions"], 0)

    def test_sync_from_x_approves_queued_long_post_and_validated_matched_venue_ids(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_data = pathlib.Path(tmp)
            master_fixture = {
                "thread_count": 1,
                "seen_tweet_ids": [],
                "venues": [
                    {
                        "id": "single-o",
                        "name": "Single O",
                        "canonical_name": "Single O",
                        "tier": "single",
                        "citations": 1,
                        "handles": [],
                        "match_terms": ["Single O"],
                    },
                    {
                        "id": "bistecca",
                        "name": "Bistecca",
                        "canonical_name": "Bistecca",
                        "tier": "single",
                        "citations": 0,
                        "handles": [],
                        "match_terms": ["Bistecca"],
                    },
                    {
                        "id": "icc-sydney",
                        "name": "ICC Sydney",
                        "canonical_name": "ICC Sydney",
                        "tier": "hq",
                        "citations": 0,
                        "handles": [],
                        "match_terms": ["ICC Sydney"],
                    },
                    {
                        "id": "spice-alley",
                        "name": "Spice Alley",
                        "canonical_name": "Spice Alley",
                        "tier": "precinct",
                        "citations": 0,
                        "handles": [],
                        "match_terms": ["Spice Alley"],
                    },
                ],
            }
            (tmp_data / "venues_master.json").write_text(
                json.dumps(master_fixture), encoding="utf-8"
            )
            # 1. Queue a long post where venue mention starts after char 450,
            #    and verify approve_direct=False ignores untrusted matched_venue_ids on input
            long_text = ("Great NeurIPS week notes " * 20) + " and definitely hit Single O for morning coffee!"
            self.assertGreater(len(long_text), 460)
            posts = [
                {
                    "id": "555666777",
                    "handle": "@alice",
                    "url": "https://x.com/alice/status/555666777",
                    "text": long_text,
                    "matched_venue_ids": ["bistecca", "spice-alley", "injected-fake-id"],
                }
            ]
            with mock.patch.object(sync_from_x, "DATA_DIR", tmp_data):
                res_q = sync_from_x.sync_posts(posts, approve_direct=False)
            self.assertEqual(res_q["queued_for_review"], 1)

            queued = json.loads((tmp_data / "pending_review.json").read_text(encoding="utf-8"))
            self.assertEqual(len(queued), 1)
            self.assertIn("Single O", queued[0]["text"])
            self.assertEqual(queued[0]["matched_venue_ids"], ["single-o"])

            # 2. Also simulate a legacy 400-char truncated pending record with pre-matched IDs
            # plus untrusted/ineligible hq & precinct IDs that must be rejected on approval
            queued.append({
                "id": "888999000",
                "handle": "@bob",
                "url": "https://x.com/bob/status/888999000",
                "text": "Truncated summary without venue text...",
                "matched_venue_ids": ["single-o", "icc-sydney", "spice-alley", "injected-fake-id"],
                "status": "pending_review",
            })
            (tmp_data / "pending_review.json").write_text(
                json.dumps(queued), encoding="utf-8"
            )

            records_from_queue = json.loads(
                (tmp_data / "pending_review.json").read_text(encoding="utf-8")
            )
            with mock.patch.object(sync_from_x, "DATA_DIR", tmp_data):
                res_app = sync_from_x.sync_posts(records_from_queue, approve_direct=True)
            self.assertEqual(res_app["new_mentions"], 2)

            updated_master = json.loads(
                (tmp_data / "venues_master.json").read_text(encoding="utf-8")
            )
            single_o = next(v for v in updated_master["venues"] if v["id"] == "single-o")
            bistecca = next(v for v in updated_master["venues"] if v["id"] == "bistecca")
            icc = next(v for v in updated_master["venues"] if v["id"] == "icc-sydney")
            spice = next(v for v in updated_master["venues"] if v["id"] == "spice-alley")
            self.assertEqual(len(single_o["handles"]), 2)
            self.assertEqual(len(bistecca["handles"]), 0)
            self.assertEqual(len(icc["handles"]), 0)
            self.assertEqual(len(spice["handles"]), 0)
            self.assertIn("555666777", updated_master["seen_tweet_ids"])
            self.assertIn("888999000", updated_master["seen_tweet_ids"])
            remaining_pending = json.loads(
                (tmp_data / "pending_review.json").read_text(encoding="utf-8")
            )
            self.assertEqual(remaining_pending, [])

    def test_atlas_template_security_hardening(self):
        tpl = (ROOT / "scripts" / "atlas_template.html").read_text(encoding="utf-8")
        built_html = (ROOT / "index.html").read_text(encoding="utf-8")
        for doc in (tpl, built_html):
            self.assertIn('<meta http-equiv="Content-Security-Policy"', doc)
            self.assertIn('<meta name="referrer" content="strict-origin-when-cross-origin"', doc)
        self.assertNotIn("<!-- Curated Walking Trails (from __TRAILS_JSON__) -->", tpl)
        self.assertIn("maplibre-gl@5.24.1/dist/maplibre-gl.css", tpl)
        self.assertIn("maplibre-gl@5.24.1/dist/maplibre-gl.js", tpl)
        self.assertIn('integrity="sha384-', tpl)
        self.assertIn("function safeHttpUrl(", tpl)
        self.assertIn("function safeEmbedUrl(", tpl)
        self.assertIn("function safePhotoSrc(", tpl)
        self.assertIn('referrerpolicy="strict-origin-when-cross-origin"', tpl)

    def test_sync_x_workflow_hardening(self):
        import re
        tpl_path = ROOT / "scripts" / "sync-x.workflow.yml"
        active_path = ROOT / ".github" / "workflows" / "sync-x.yml"
        self.assertTrue(tpl_path.exists(), "sync-x.workflow.yml template is missing")
        self.assertTrue(active_path.exists(), ".github/workflows/sync-x.yml must be enabled")
        self.assertEqual(
            active_path.read_text(encoding="utf-8").replace("\r\n", "\n"),
            tpl_path.read_text(encoding="utf-8").replace("\r\n", "\n"),
            ".github/workflows/sync-x.yml must match scripts/sync-x.workflow.yml",
        )
        for path in (tpl_path, active_path):
            wf = path.read_text(encoding="utf-8")
            self.assertIn("permissions: {}", wf)
            self.assertIn("persist-credentials: false", wf)
            self.assertIn("sync_from_x.py --audit --strict", wf)
            self.assertNotIn("git push", wf)
            self.assertIn("peter-evans/create-pull-request@", wf)
            self.assertNotRegex(
                wf,
                r"^\s+data/pending_review\.json\s*$",
                "pending_review.json must not be staged automatically",
            )
            uses_lines = [line.strip() for line in wf.splitlines() if "uses:" in line]
            self.assertGreaterEqual(len(uses_lines), 3)
            for line in uses_lines:
                self.assertRegex(
                    line,
                    r"uses:\s+[^\s]+@[0-9a-f]{40}\b",
                    f"GitHub Action must be pinned to 40-char commit SHA: {line}",
                )

    def test_build_site_inline_json_and_url_hardening(self):
        payload = {"note": "</script><!--evil-->\u2028\u2029"}
        rendered = build_site.safe_inline_json(payload)
        self.assertNotIn("</", rendered)
        self.assertNotIn("<!--", rendered)
        self.assertNotIn("\u2028", rendered)
        self.assertNotIn("\u2029", rendered)
        self.assertIsNone(build_site.safe_http_url("javascript:alert(1)"))
        self.assertIsNone(build_site.safe_http_url("https://user:pass@example.com/"))
        self.assertIsNone(build_site.safe_http_url("https://@example.com/"))
        self.assertIsNone(build_site.safe_http_url("https://example.com\\evil"))
        self.assertIsNone(build_site.safe_http_url("https://example.com/\x00bad"))
        self.assertEqual(
            build_site.safe_http_url("https://www.sevenrooms.com/reservations/barcopains"),
            "https://www.sevenrooms.com/reservations/barcopains",
        )

    def test_daily_review_indexer_no_redirect_and_url_checks(self):
        import http.server
        import threading
        import urllib.error

        sys.path.insert(0, str(ROOT / "fullstack" / "scripts"))
        import daily_review_indexer

        self.assertEqual(
            daily_review_indexer.validate_supabase_url("https://abc.supabase.co/"),
            "https://abc.supabase.co",
        )
        with self.assertRaises(ValueError):
            daily_review_indexer.validate_supabase_url("http://abc.supabase.co")
        with self.assertRaises(ValueError):
            daily_review_indexer.validate_supabase_url("https://user:pass@abc.supabase.co")

        class RedirectHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(302)
                self.send_header("Location", "http://127.0.0.1:9/secret")
                self.end_headers()

            def log_message(self, format, *args):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), RedirectHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            url = f"http://127.0.0.1:{srv.server_port}/test"
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                daily_review_indexer.NO_REDIRECT_OPENER.open(url, timeout=3)
            self.assertEqual(ctx.exception.code, 302)
            self.assertIn("blocked", str(ctx.exception).lower())
        finally:
            srv.shutdown()
            srv.server_close()

    def test_security_ci_workflow_hardening(self):
        import re
        ci_path = ROOT / ".github" / "workflows" / "security-ci.yml"
        if not ci_path.exists():
            ci_path = ROOT / "scripts" / "security-ci.workflow.yml"
        self.assertTrue(ci_path.exists(), "Security CI workflow file is missing")
        wf = ci_path.read_text(encoding="utf-8")
        self.assertIn("permissions: {}", wf)
        self.assertIn("persist-credentials: false", wf)
        self.assertIn("audit --audit-level=moderate", wf)
        uses_lines = [line.strip() for line in wf.splitlines() if "uses:" in line]
        self.assertGreaterEqual(len(uses_lines), 3)
        for line in uses_lines:
            self.assertRegex(
                line,
                r"uses:\s+[^\s]+@[0-9a-f]{40}\b",
                f"GitHub Action must be pinned to 40-char commit SHA: {line}",
            )

    def test_place_based_google_maps_and_tiktok_place_links(self):
        import re
        import urllib.parse

        # Google Maps place query helpers clean parenthetical qualifiers & avoid duplicate names
        self.assertEqual(
            build_site.build_google_maps_place_query(
                "Marrickville Pork Roll (Darling Sq)",
                "16 Steam Mill Ln, Darling Square, Haymarket NSW 2000",
                "Darling Square / Haymarket",
            ),
            "Marrickville Pork Roll, 16 Steam Mill Ln, Darling Square, Haymarket NSW 2000",
        )
        self.assertEqual(
            build_site.build_google_maps_place_query(
                "Artificer",
                "547 Bourke St (cnr Phelps St), Surry Hills NSW 2010",
                "Surry Hills",
            ),
            "Artificer, 547 Bourke St, Surry Hills NSW 2010",
        )
        self.assertEqual(
            build_site.build_google_maps_place_query(
                "Bar Totti's (CBD)",
                "Bar Totti's, 330A George St, Sydney NSW 2000",
                "CBD / Bondi / Rozelle",
            ),
            "Bar Totti's, 330A George St, Sydney NSW 2000",
        )

        # Google Maps URLs use place queries (and place_id when provided), falling back to coords only if empty
        gmaps_url = build_site.build_google_maps_place_url(
            "Single O",
            "60-64 Reservoir St, Surry Hills NSW 2010",
            "Surry Hills",
            -33.88118,
            151.209681,
            place_id="ChIJ123PlaceId",
        )
        self.assertEqual(
            urllib.parse.unquote(gmaps_url),
            "https://www.google.com/maps/search/?api=1&query=Single O, 60-64 Reservoir St, Surry Hills NSW 2010&query_place_id=ChIJ123PlaceId",
        )
        self.assertEqual(
            build_site.build_google_maps_place_url("", "", "", -33.88118, 151.209681),
            "https://www.google.com/maps/search/?api=1&query=-33.881180,151.209681",
        )

        dir_icc = build_site.build_google_maps_directions_url(
            "Bistecca",
            "3 Dalley St, Sydney NSW 2000",
            "CBD",
            -33.8634,
            151.2089,
            origin_query=build_site.ICC_SYDNEY_PLACE_QUERY,
            place_id="ChIJBistecca",
        )
        self.assertEqual(
            urllib.parse.unquote(dir_icc),
            "https://www.google.com/maps/dir/?api=1&origin=ICC Sydney, 14 Darling Dr, Sydney NSW 2000&destination=Bistecca, 3 Dalley St, Sydney NSW 2000&destination_place_id=ChIJBistecca&travelmode=walking",
        )

        # TikTok tagged-place URL validation and fallback discovery
        self.assertEqual(
            build_site.safe_tiktok_place_url("https://www.tiktok.com/place/Single-O-22535796481554958/"),
            "https://www.tiktok.com/place/Single-O-22535796481554958",
        )
        for bad_url in (
            "http://www.tiktok.com/place/Single-O-22535796481554958",
            "https://evil.com/place/Single-O-22535796481554958",
            "https://www.tiktok.com/place/Single-O",
            "https://www.tiktok.com/place/Single-O-22535796481554958?foo=1",
            "https://www.tiktok.com/place/Single-O-22535796481554958#frag",
            "https://user:pass@www.tiktok.com/place/Single-O-22535796481554958",
            "https://www.tiktok.com/tag/singleosydney",
        ):
            self.assertEqual(build_site.safe_tiktok_place_url(bad_url), "", f"Expected rejection for {bad_url}")

        self.assertEqual(
            build_site.build_tiktok_place_url(
                "Single O",
                "Surry Hills",
                tiktok_place_url="https://www.tiktok.com/place/Single-O-22535796481554958",
            ),
            "https://www.tiktok.com/place/Single-O-22535796481554958",
        )
        self.assertEqual(
            build_site.build_tiktok_place_url(
                "Single O",
                "Surry Hills",
                tiktok_place_id="22535796481554958",
            ),
            "https://www.tiktok.com/place/Single-O-22535796481554958",
        )
        self.assertEqual(
            urllib.parse.unquote(build_site.build_tiktok_place_url("Single O", "Surry Hills")),
            "https://www.tiktok.com/search?q=Single O Surry Hills Sydney",
        )
        self.assertEqual(
            urllib.parse.unquote(build_site.build_tiktok_place_url("Bistecca", "CBD")),
            "https://www.tiktok.com/search?q=Bistecca Sydney",
        )
        self.assertEqual(
            urllib.parse.unquote(
                build_site.build_tiktok_place_url(
                    "Marrickville Pork Roll (Darling Sq)", "Darling Square / Haymarket"
                )
            ),
            "https://www.tiktok.com/search?q=Marrickville Pork Roll Darling Square Sydney",
        )
        self.assertEqual(
            urllib.parse.unquote(
                build_site.build_tiktok_place_url("Sydney Fish Market", "Pyrmont / Blackwattle Bay")
            ),
            "https://www.tiktok.com/search?q=Sydney Fish Market",
        )
        self.assertEqual(
            build_site.build_google_maps_place_query(
                "Soi 38",
                "38 McIlwraith Pl, Melbourne VIC 3000",
                "Melbourne CBD",
                "melbourne",
            ),
            "Soi 38, 38 McIlwraith Pl, Melbourne VIC 3000",
        )
        self.assertEqual(
            urllib.parse.unquote(
                build_site.build_google_maps_directions_url(
                    "Soi 38",
                    "38 McIlwraith Pl, Melbourne VIC 3000",
                    "Melbourne CBD",
                    -37.813,
                    144.971,
                    origin_query=build_site.CITY_HUB_PLACE_QUERIES["melbourne"],
                    place_id="ChIJSoi38Melb",
                    city="melbourne",
                )
            ),
            "https://www.google.com/maps/dir/?api=1&origin=Flinders St Station, Flinders St, Melbourne VIC 3000&destination=Soi 38, 38 McIlwraith Pl, Melbourne VIC 3000&destination_place_id=ChIJSoi38Melb&travelmode=walking",
        )
        self.assertEqual(
            urllib.parse.unquote(
                build_site.build_tiktok_place_url("Soi 38", "Melbourne CBD", "melbourne")
            ),
            "https://www.tiktok.com/search?q=Soi 38 Melbourne",
        )
        self.assertEqual(
            urllib.parse.unquote(
                build_site.build_tiktok_place_url("Flinders St Station", "Melbourne CBD", "melbourne")
            ),
            "https://www.tiktok.com/search?q=Flinders St Station Melbourne",
        )

        # Ensure all built artifacts & templates contain zero coordinate Google Maps links or /tag/ TikTok links
        tpl = (ROOT / "scripts" / "atlas_template.html").read_text(encoding="utf-8")
        self.assertIn("Open in Google Maps", tpl)
        self.assertIn("TikTok Places", tpl)
        self.assertNotIn("Exact Pin (Google Maps)", tpl)
        self.assertNotIn("TikTok #Tag Videos", tpl)

        coord_re = re.compile(
            r"maps/(?:search|dir)/\?api=1&(?:[^\"'\s]*&)?(?:query|destination|origin)=-?\d+\.\d+,-?\d+\.\d+"
        )
        tag_re = re.compile(r"tiktok\.com/tag/")
        bad_tt_route_re = re.compile(r"tiktok\.com/search/places?(?:\?|/|$)")
        artifacts = [
            ROOT / "data" / "venues_master.json",
            ROOT / "fullstack" / "data" / "venues_master.json",
            ROOT / "data" / "melbourne_venues_master.json",
            ROOT / "fullstack" / "data" / "melbourne_venues_master.json",
            ROOT / "data" / "enriched_media_and_events.json",
            ROOT / "fullstack" / "data" / "enriched_media_and_events.json",
            ROOT / "data" / "melbourne_enriched_media.json",
            ROOT / "fullstack" / "data" / "melbourne_enriched_media.json",
            ROOT / "index.html",
            ROOT / "neurips_2026_sydney_food.csv",
            ROOT / "neurips_2026_sydney_food.geojson",
            ROOT / "neurips_2026_sydney_food_google_mymaps.kml",
            ROOT / "neurips_2026_sydney_food_top10.kml",
            ROOT / "melbourne_food_atlas.csv",
            ROOT / "melbourne_food_atlas.geojson",
            ROOT / "melbourne_food_atlas_google_mymaps.kml",
            ROOT / "melbourne_food_atlas_top10.kml",
        ]
        for art in artifacts:
            text = art.read_text(encoding="utf-8")
            self.assertEqual(coord_re.findall(text), [], f"Coordinate Google Maps URL found in {art}")
            self.assertEqual(tag_re.findall(text), [], f"TikTok /tag/ URL found in {art}")
            self.assertEqual(bad_tt_route_re.findall(text), [], f"Invalid TikTok /search/place URL found in {art}")

        import backfill_place_ids

        for master_path in (
            ROOT / "data" / "venues_master.json",
            ROOT / "data" / "melbourne_venues_master.json",
        ):
            master = json.loads(master_path.read_text(encoding="utf-8"))
            seen_place_ids: set[str] = set()
            for venue in master["venues"]:
                pid = venue.get("google_place_id")
                if venue.get("tier") != "precinct":
                    self.assertTrue(
                        backfill_place_ids.is_valid_place_id(pid),
                        f"Missing or invalid google_place_id for {venue['id']} in {master_path.name}: {pid!r}",
                    )
                if pid:
                    self.assertNotIn(
                        pid,
                        seen_place_ids,
                        f"Duplicate google_place_id {pid!r} on {venue['id']} in {master_path.name}",
                    )
                    seen_place_ids.add(pid)
                    encoded_pid = urllib.parse.quote(pid, safe="")
                    self.assertIn(f"query_place_id={encoded_pid}", venue["urls"]["google_maps"])
                    self.assertIn(f"destination_place_id={encoded_pid}", venue["urls"]["directions_from_here"])
                    self.assertIn(f"destination_place_id={encoded_pid}", venue["urls"]["directions_from_icc"])

    def test_backfill_place_ids_free_sku_validation_and_no_redirect(self):
        import http.server
        import threading
        import urllib.error
        import urllib.request

        import backfill_place_ids

        self.assertEqual(backfill_place_ids.FIELD_MASK, "places.id")
        self.assertTrue(backfill_place_ids.is_valid_place_id("ChIJl6zJc8muEmsR00-33N8P_U4"))
        self.assertFalse(backfill_place_ids.is_valid_place_id(""))
        self.assertFalse(backfill_place_ids.is_valid_place_id("short"))
        self.assertFalse(backfill_place_ids.is_valid_place_id("ChIJ bad space"))
        self.assertFalse(backfill_place_ids.is_valid_place_id("ChIJ<script>12345"))

        class RedirectHandler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                self.send_response(302)
                self.send_header("Location", "http://127.0.0.1:9/leak")
                self.end_headers()

            def log_message(self, format, *args):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), RedirectHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            req = urllib.request.Request(
                f"http://127.0.0.1:{srv.server_port}/v1/places:searchText",
                data=b"{}",
                method="POST",
                headers={"X-Goog-Api-Key": "dummy"},
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                backfill_place_ids.NO_REDIRECT_OPENER.open(req, timeout=3)
            self.assertEqual(ctx.exception.code, 302)
            self.assertIn("blocked", str(ctx.exception).lower())
        finally:
            srv.shutdown()
            srv.server_close()

    def test_multi_platform_integrations_and_safe_links(self):
        tpl = (ROOT / "scripts" / "atlas_template.html").read_text(encoding="utf-8")
        built_html = (ROOT / "index.html").read_text(encoding="utf-8")
        for doc in (tpl, built_html):
            for label in ("Yelp AU", "OpenTable", "Zomato", "Foursquare", "TripAdvisor", "Resy", "Uber Eats", "DoorDash", "Uber Ride", "Broadsheet"):
                self.assertIn(label, doc)

        urls = build_site.build_platform_urls({
            "name": "Single O",
            "neighborhood": "Surry Hills",
            "address": "60-64 Reservoir St, Surry Hills NSW 2010",
            "lat": -33.88118,
            "lng": 151.209681,
        })
        self.assertTrue(urls["opentable_search"].startswith("https://www.opentable.com.au/s/?"))
        self.assertTrue(urls["yelp_search"].startswith("https://www.yelp.com.au/search?"))
        self.assertTrue(urls["zomato_search"].startswith("https://www.zomato.com/sydney/restaurants?"))
        self.assertTrue(urls["tripadvisor_search"].startswith("https://www.tripadvisor.com.au/Search?"))
        self.assertTrue(urls["foursquare_search"].startswith("https://foursquare.com/explore?"))
        self.assertTrue(urls["resy_search"].startswith("https://resy.com/cities/sydney-nsw?"))
        self.assertTrue(urls["ubereats_search"].startswith("https://www.ubereats.com/au/search?"))
        self.assertTrue(urls["doordash_search"].startswith("https://www.doordash.com/en-AU/search/store/"))
        self.assertTrue(urls["uber_ride"].startswith("https://m.uber.com/ul/?action=setPickup"))
        self.assertTrue(urls["osm_map"].startswith("https://www.openstreetmap.org/?mlat="))
        self.assertEqual(build_site.safe_https_provider_url("https://evil.example/zomato.com/x", ("zomato.com",)), "")
        self.assertEqual(build_site.safe_https_provider_url("javascript:alert(1)", ("zomato.com",)), "")
        self.assertEqual(build_site.safe_https_provider_url("https://www.zomato.com/sydney/bistecca", ("zomato.com",)), "https://www.zomato.com/sydney/bistecca")

        # Slashes in venue names (e.g. Paramount Coffee Project / Paramount House) must encode as %2F in DoorDash path
        slash_urls = build_site.build_platform_urls({
            "name": "Paramount Coffee Project / Paramount House",
            "neighborhood": "Surry Hills",
            "address": "80 Commonwealth St, Surry Hills NSW",
            "lat": -33.879463,
            "lng": 151.211107,
        })
        self.assertNotIn("/store/Paramount Coffee Project /", slash_urls["doordash_search"])
        self.assertIn("%2F", slash_urls["doordash_search"])

    def test_python_indexer_run8_hardening(self):
        sys.path.insert(0, str(ROOT / "fullstack" / "scripts"))
        import daily_review_indexer

        # Spoof rejections and real matches
        for spoof in ("(x)", " (Cafe)", "o", "Cafe", "Bar", "Haymarket", "Ichiban Ramen", "Hotel Sydney"):
            target = "Hotel CBD" if spoof == "Hotel Sydney" else ("Gumshara Ramen" if spoof == "Ichiban Ramen" else "Single O")
            self.assertFalse(
                daily_review_indexer.is_likely_venue_match(target, spoof),
                f"Spoof matched unexpectedly: {target} vs {spoof}",
            )
        self.assertTrue(daily_review_indexer.is_likely_venue_match("Single O", "Single O Surry Hills"))
        self.assertFalse(daily_review_indexer.is_likely_venue_match("Ho Jiak Haymarket", "Ho Jiak Town Hall"))

        # Self-match check across all curated venues
        master = json.loads((ROOT / "data" / "venues_master.json").read_text(encoding="utf-8"))
        for v in master["venues"]:
            if v.get("tier") in ("hq", "precinct"):
                continue
            self.assertTrue(
                daily_review_indexer.is_likely_venue_match(v["name"], v["name"]),
                f"Self-match failed for {v['name']}",
            )

        # OSM scorer rejects invalid ids, http/javascript urls, and spoofed nodes
        parsed_osm = daily_review_indexer.parse_osm_elements(
            [
                {"type": "node", "id": True, "lat": -33.88118, "lon": 151.209681, "tags": {"name": "Single O", "website": "https://evil.com"}},
                {"type": "node", "id": 1001, "lat": -33.88118, "lon": 151.209681, "tags": {"name": "(x)", "opening_hours": "24/7", "website": "https://phish.example/", "phone": "+61 2 9999 0000"}},
                {"type": "node", "id": 2002, "lat": -33.88118, "lon": 151.209681, "tags": {"name": "Single O", "website": "http://cleartext.example/", "phone": "javascript:alert(1)"}},
            ],
            "Single O",
            -33.88118,
            151.209681,
        )
        self.assertIsNotNone(parsed_osm)
        self.assertEqual(parsed_osm["osmId"], "node/2002")
        self.assertIsNone(parsed_osm["website"])
        self.assertIsNone(parsed_osm["phone"])

        # SSRF env checks and ID traversal sanitization
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://localhost./api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://100.64.0.1/api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://[::1]/api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://api.example.com/v1?x=1"))
        self.assertEqual(daily_review_indexer.is_safe_env_https_base("https://api.example.com/v1/"), "https://api.example.com/v1")
        self.assertIsNone(daily_review_indexer.sanitize_path_segment_id(".."))
        self.assertIsNone(daily_review_indexer.sanitize_path_segment_id("a/b"))
        self.assertEqual(daily_review_indexer.sanitize_path_segment_id("abc_123-xyz"), "abc_123-xyz")

        # Malformed URLs, backslash authority confusion, obfuscated IPv4, and control chars must be rejected
        self.assertIsNone(daily_review_indexer.validate_https_url("https://[bad"))
        self.assertIsNone(daily_review_indexer.validate_https_url("https://evil.com\nfoo"))
        self.assertIsNone(daily_review_indexer.validate_https_url(r"https://evil.com\@singleo.com.au"))
        self.assertIsNone(daily_review_indexer.validate_https_url(r"https://evil.com\@www.yelp.com/biz/x"))
        self.assertEqual(
            daily_review_indexer.safe_provider_url(r"https://evil.com\@www.yelp.com/biz/x", ("yelp.com",), "fallback"),
            "fallback",
        )
        self.assertEqual(
            daily_review_indexer.safe_provider_url(r"https://evil.com\@singleo.com.au", ("singleo.com.au",), "fallback"),
            "fallback",
        )
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://2130706433/api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://0x7f000001/api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://0177.0.0.1/api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://0x7f.0.0.1/api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base("https://127.1/api"))
        self.assertIsNone(daily_review_indexer.is_safe_env_https_base(r"https://evil.com\@api.example.com/v1"))
        self.assertEqual(daily_review_indexer.is_safe_env_https_base("https://api.example.com/v1/"), "https://api.example.com/v1")
        self.assertIsNone(daily_review_indexer.clean_phone_number("+61 2\n9999 0000"))
        malformed_osm = daily_review_indexer.parse_osm_elements(
            [
                {"type": "node", "id": 3003, "center": "bad-center", "tags": {"name": "Single O", "website": "https://[bad"}}
            ],
            "Single O",
            -33.88118,
            151.209681,
        )
        self.assertIsNotNone(malformed_osm)
        self.assertEqual(malformed_osm["osmId"], "node/3003")
        self.assertIsNone(malformed_osm["website"])

        # build_site.sanitize_integrations drops unpinned provider hosts & bad OSM URLs cleanly
        self.assertEqual(
            build_site.safe_https_provider_url(r"https://evil.com\@www.yelp.com/biz/x", ("yelp.com",)),
            "",
        )
        self.assertIsNone(build_site._safe_osm_https_url(r"https://evil.com\@singleo.com.au"))
        self.assertIsNone(build_site._safe_osm_https_url(r"https://evil.com\@www.yelp.com/biz/x"))
        self.assertEqual(
            build_site.safe_https_provider_url(r"https://evil.com\@singleo.com.au", ("singleo.com.au",)),
            "",
        )
        self.assertEqual(
            build_site.sanitize_integrations({"yelp": {"url": "https://evil.example/fake"}}),
            {},
        )
        self.assertEqual(
            build_site.sanitize_integrations({"osm": {"osmUrl": "https://evil.com/n/1", "website": "https://[bad"}}),
            {},
        )
        self.assertEqual(
            build_site.sanitize_integrations({"osm": {"website": "https://evil.com\nfoo"}}),
            {},
        )
        kept = build_site.sanitize_integrations({
            "yelp": {"url": "https://www.yelp.com.au/biz/single-o"},
            "osm": {"osmUrl": "https://www.openstreetmap.org/node/2002", "website": "https://singleo.com.au/"},
        })
        self.assertEqual(kept["yelp"]["url"], "https://www.yelp.com.au/biz/single-o")
        self.assertEqual(kept["osm"]["website"], "https://singleo.com.au/")

    def test_sanitize_embed_videos_rejects_query_hash_and_bad_hosts(self):
        tt = build_site.sanitize_embed_videos(
            [
                {"embedUrl": "https://www.tiktok.com/embed/v2/7456123456789012345", "author": "@p0stman.pat", "url": "https://www.tiktok.com/@p0stman.pat/video/7456123456789012345"},
                {"embedUrl": "https://evil.example/embed/v2/7456123456789012345"},
                {"embedUrl": "javascript:alert(1)"},
                {"embedUrl": "https://www.tiktok.com/embed/v2/notdigits"},
            ],
            "tiktok",
        )
        self.assertEqual(len(tt), 1)
        self.assertEqual(tt[0]["videoId"], "7456123456789012345")
        self.assertEqual(
            tt[0]["embedUrl"],
            "https://www.tiktok.com/player/v1/7456123456789012345?description=1&music_info=1",
        )

        ig = build_site.sanitize_embed_videos(
            [
                {"embedUrl": "https://www.instagram.com/reel/C5YyXcuxKHM/embed/", "author": "@melb"},
                {"embedUrl": "https://www.instagram.com/p/D1PostCode9/embed/", "author": "@post_author"},
                {"embedUrl": "https://evil.example/reel/C5YyXcuxKHM/embed/"},
                {"embedUrl": "https://www.instagram.com/p/C5YyXcuxKHM/"},
            ],
            "instagram",
        )
        self.assertEqual(len(ig), 2)
        self.assertEqual(ig[0]["shortcode"], "C5YyXcuxKHM")
        self.assertEqual(ig[0]["kind"], "reel")
        self.assertEqual(ig[1]["shortcode"], "D1PostCode9")
        self.assertEqual(ig[1]["kind"], "post")
        self.assertEqual(ig[1]["embedUrl"], "https://www.instagram.com/p/D1PostCode9/embed/")

    def test_multicity_build_outputs_and_melbourne_csv_neutralization(self):
        melb_csv = ROOT / "melbourne_food_atlas.csv"
        self.assertTrue(melb_csv.exists(), "melbourne_food_atlas.csv must be generated")
        with melb_csv.open("r", encoding="utf-8-sig", newline="") as f:
            rows = list(csv.reader(f))
        self.assertGreater(len(rows), 100)
        for row in rows[1:]:
            for idx, cell in enumerate(row):
                if cell:
                    self.assertNotIn(
                        cell[0],
                        ("=", "+", "@", "\t", "\r", "\n"),
                        f"Unsafe leading char in CSV col {idx}: {cell!r}",
                    )
                    if cell[0] == "-" and idx not in (7, 8):
                        self.fail(f"Unneutralized leading '-' in non-coord CSV col {idx}: {cell!r}")

        index_html = ROOT / "index.html"
        content = index_html.read_text(encoding="utf-8")
        self.assertIn("MEL//26", content)
        self.assertIn("u.port || u.hash", content)
        self.assertIn("!u.search", content)
        self.assertIn("?description=1&music_info=1", content)
        self.assertIn("^\\/(?:reel|p)\\/", content)
        self.assertNotIn("__MELBOURNE_VENUES_JSON__", content)
        self.assertNotIn("__VENUES_JSON__", content)

    def test_sync_social_workflow_two_job_and_hash_pinned_ytdlp(self):
        wf_path = ROOT / ".github" / "workflows" / "sync-social.yml"
        wf = wf_path.read_text(encoding="utf-8")
        self.assertIn("permissions: {}", wf)
        self.assertIn("extract-and-build:", wf)
        self.assertIn("open-pr:", wf)
        self.assertIn("needs: extract-and-build", wf)
        self.assertIn("persist-credentials: false", wf)
        self.assertRegex(
            wf,
            r"run:\s*\|\s*\n\s+python\s+-m\s+pip\s+install\s+--no-cache-dir\s+--require-hashes\s+--only-binary\s+:all:\s+--no-deps\s+-r\s+scripts/requirements-sync\.txt",
            "pip --only-binary :all: must use a YAML block scalar (run: |) so ': ' does not break workflow YAML parsing",
        )
        self.assertIsNone(
            re.search(r"^\s*(?:-\s*)?run:\s+python\b.*--only-binary\s+:all:", wf, re.M),
            "sync-social.yml must not place --only-binary :all: inside an unquoted single-line run scalar",
        )

        # Validate every workflow file avoids unquoted plain scalars containing ': ' or trailing ':'
        for yml_path in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
            block_indent = None
            for lineno, raw_line in enumerate(
                yml_path.read_text(encoding="utf-8").splitlines(),
                start=1,
            ):
                if not raw_line.strip():
                    continue
                indent = len(raw_line) - len(raw_line.lstrip(" "))
                stripped = raw_line.strip()
                if block_indent is not None:
                    if indent > block_indent:
                        continue
                    block_indent = None
                if stripped.startswith("#"):
                    continue
                m = re.match(r"^(?:-\s+)?[A-Za-z0-9_.-]+\s*:\s*(.*)$", stripped)
                if not m:
                    continue
                raw_val = m.group(1).strip()
                if not raw_val or raw_val.startswith("#"):
                    continue
                if re.match(r"^[|>][+-]?\d*(?:\s+#.*)?$", raw_val):
                    block_indent = indent
                    continue
                if raw_val.startswith(("'", '"', "[", "{")):
                    continue
                cleaned_val = re.split(r"\s+#", raw_val, maxsplit=1)[0].strip()
                self.assertFalse(
                    ": " in cleaned_val or cleaned_val.endswith(":"),
                    f"{yml_path.name}:{lineno} has unsafe unquoted YAML plain scalar with ': ': {raw_line!r}",
                )

        req = (ROOT / "scripts" / "requirements-sync.txt").read_text(encoding="utf-8")
        self.assertIn("yt-dlp==", req)
        self.assertIn("--hash=sha256:", req)
        uses_lines = [line.strip() for line in wf.splitlines() if "uses:" in line]
        self.assertGreaterEqual(len(uses_lines), 6)
        for line in uses_lines:
            self.assertRegex(
                line,
                r"uses:\s+[^\s]+@[0-9a-f]{40}\b",
                f"GitHub Action must be pinned to 40-char commit SHA: {line}",
            )

    def test_sync_from_social_url_scheme_subprocess_separator_and_cycle_guard(self):
        from unittest import mock

        import sync_from_social

        self.assertEqual(sync_from_social.detect_platform("-o://www.tiktok.com/@u/collection/c-1"), "unknown")
        self.assertEqual(sync_from_social.detect_platform("http://www.tiktok.com/@u/collection/c-1"), "unknown")
        self.assertEqual(sync_from_social.detect_platform("https://user:pass@www.tiktok.com/@u/collection/c-1"), "unknown")
        self.assertEqual(sync_from_social.detect_platform("https://www.tiktok.com/@u/collection/c-1"), "tiktok")
        self.assertIsNone(sync_from_social.parse_tiktok_collection_url("-://www.tiktok.com/@u/collection/c-1"))

        seen_cmds = []

        def fake_run(cmd, **kwargs):
            seen_cmds.append(cmd)
            return mock.Mock(returncode=0, stdout='{"entries": []}')

        with (
            mock.patch.object(sync_from_social.shutil, "which", side_effect=lambda name: "/usr/bin/yt-dlp" if name == "yt-dlp" else None),
            mock.patch.object(sync_from_social.subprocess, "run", side_effect=fake_run),
        ):
            self.assertEqual(
                sync_from_social.fetch_public_tiktok_collection("-o://www.tiktok.com/@u/collection/c-1"),
                [],
            )
            self.assertEqual(len(seen_cmds), 0)
            sync_from_social.fetch_public_tiktok_collection("https://www.tiktok.com/@u/collection/c-1")
            self.assertEqual(len(seen_cmds), 1)
            self.assertIn("--", seen_cmds[0])
            sep_idx = seen_cmds[0].index("--")
            self.assertEqual(seen_cmds[0][sep_idx + 1], "https://www.tiktok.com/@u/collection/c-1")

        # Cyclic collection entries must terminate after the first expansion via seen_collections
        col_url = "https://www.tiktok.com/@p0stman.pat/collection/melb-ideas-7120565635372944129"
        calls = 0

        def cyclic_fetch(url):
            nonlocal calls
            calls += 1
            return [{"url": col_url, "note": "", "handle": "@p0stman.pat", "video_id": ""}]

        import tempfile
        dummy_datasets = {"sydney": {"master": [], "enriched": {"venues": {}}}, "melbourne": {"master": [], "enriched": {"venues": {}}}}
        with tempfile.TemporaryDirectory() as tmpdir:
            with (
                mock.patch.object(sync_from_social, "DATA_DIR", pathlib.Path(tmpdir)),
                mock.patch.object(sync_from_social, "load_city_datasets", return_value=dummy_datasets),
                mock.patch.object(sync_from_social, "fetch_public_tiktok_collection", side_effect=cyclic_fetch),
            ):
                summary = sync_from_social.ingest_items([{"url": col_url, "city": "melbourne"}], dry_run=True)
                self.assertEqual(calls, 1)
                self.assertEqual(len(summary["collections_expanded"]), 1)

    def test_sync_social_media_validation_caps_and_workflow_pins(self):
        import sync_social_media

        # parse_social_url supports TikTok, IG /reel/ & /p/, YouTube, and blocks spoofs
        tt = sync_social_media.parse_social_url("https://www.tiktok.com/@food/video/7456123456789012345?foo=1")
        self.assertEqual(tt["platform"], "tiktok")
        self.assertEqual(tt["videoId"], "7456123456789012345")
        ig_post = sync_social_media.parse_social_url("https://www.instagram.com/p/D1PostCode9/")
        self.assertEqual(ig_post["platform"], "instagram")
        self.assertEqual(ig_post["kind"], "post")
        self.assertEqual(ig_post["embedUrl"], "https://www.instagram.com/p/D1PostCode9/embed/")
        ig_reel = sync_social_media.parse_social_url("https://www.instagram.com/reel/C5YyXcuxKHM/")
        self.assertEqual(ig_reel["kind"], "reel")
        yt = sync_social_media.parse_social_url("https://youtu.be/dQw4w9WgXcQ")
        self.assertEqual(yt["platform"], "youtube")
        self.assertIsNone(sync_social_media.parse_social_url("javascript:alert(1)"))
        self.assertIsNone(sync_social_media.parse_social_url("https://evil.example/@food/video/7456123456789012345"))

        # validate_enriched_media accepts canonical player/v1, legacy embed/v2, and IG post, rejects bad hosts/IDs
        ok_data = {
            "venues": {
                "single-o": {
                    "tiktok_videos": [
                        {
                            "videoId": "7456123456789012345",
                            "url": "https://www.tiktok.com/@a/video/7456123456789012345",
                            "embedUrl": "https://www.tiktok.com/player/v1/7456123456789012345?description=1&music_info=1",
                        },
                        {
                            "videoId": "7456123456789012346",
                            "url": "https://www.tiktok.com/@b/video/7456123456789012346",
                            "embedUrl": "https://www.tiktok.com/embed/v2/7456123456789012346",
                        },
                    ],
                    "instagram_reels": [
                        {
                            "shortcode": "D1PostCode9",
                            "kind": "post",
                            "url": "https://www.instagram.com/p/D1PostCode9/",
                            "embedUrl": "https://www.instagram.com/p/D1PostCode9/embed/",
                        }
                    ],
                }
            }
        }
        self.assertEqual(sync_social_media.validate_enriched_media(ok_data, {"single-o"}), [])
        bad_data = {
            "venues": {
                "unknown-venue": {
                    "tiktok_videos": [
                        {
                            "videoId": "7456123456789012345",
                            "url": "https://evil.example/@a/video/7456123456789012345",
                            "embedUrl": "https://www.tiktok.com/player/v1/7456123456789012345?autoplay=1",
                        }
                    ]
                }
            }
        }
        errs = sync_social_media.validate_enriched_media(bad_data, {"single-o"})
        self.assertGreaterEqual(len(errs), 3)

        # load_ingest_file enforces MAX_INGEST_BYTES on bounded handle read
        with tempfile.TemporaryDirectory() as tmpdir:
            oversized = pathlib.Path(tmpdir) / "big.json"
            oversized.write_bytes(b"[" + b" " * (sync_social_media.MAX_INGEST_BYTES + 10) + b"]")
            with self.assertRaises(ValueError):
                sync_social_media.load_ingest_file(oversized)

        # cmd_discover invokes validate_enriched_media before writing and sync-media.workflow.yml uses 40-char SHAs
        ssm_src = (ROOT / "scripts" / "sync_social_media.py").read_text(encoding="utf-8")
        self.assertRegex(ssm_src, r"def cmd_discover[\s\S]*validate_enriched_media\(")

        wf_path = ROOT / "scripts" / "sync-media.workflow.yml"
        wf = wf_path.read_text(encoding="utf-8")
        self.assertIn("permissions: {}", wf)
        self.assertIn("persist-credentials: false", wf)
        uses_lines = [line.strip() for line in wf.splitlines() if "uses:" in line]
        self.assertGreaterEqual(len(uses_lines), 3)
        for line in uses_lines:
            self.assertRegex(
                line,
                r"uses:\s+[^\s]+@[0-9a-f]{40}\b",
                f"GitHub Action must be pinned to 40-char commit SHA: {line}",
            )

    def test_booking_and_deal_urls_integrity(self):
        import re

        required_hosts = (
            "https://www.sevenrooms.com",
            "https://bookings.nowbookit.com",
            "https://www.opentable.com.au",
        )
        for html_path in (
            ROOT / "scripts" / "atlas_template.html",
            ROOT / "index.html",
        ):
            html_src = html_path.read_text(encoding="utf-8")
            m = re.search(
                r'<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"',
                html_src,
            )
            self.assertIsNotNone(m, f"Missing CSP meta tag in {html_path}")
            csp = m.group(1)
            for host in required_hosts:
                self.assertIn(host, csp, f"CSP frame-src must allow {host} in {html_path}")

        dead_ec_paths = ("eatclub.com.au/sydney", "eatclub.com.au/melbourne")
        dead_ft_suffixes = ("firsttable.com.au/sydney/haymarket", "firsttable.com.au/melbourne/cbd")

        data_pairs = [
            ("venues_master.json", "enriched_media_and_events.json"),
            ("melbourne_venues_master.json", "melbourne_enriched_media.json"),
        ]
        for master_rel, enriched_rel in data_pairs:
            root_master = ROOT / "data" / master_rel
            fs_master = ROOT / "fullstack" / "data" / master_rel
            root_enriched = ROOT / "data" / enriched_rel
            fs_enriched = ROOT / "fullstack" / "data" / enriched_rel
            self.assertEqual(
                root_master.read_bytes(),
                fs_master.read_bytes(),
                f"{master_rel} must match fullstack/data/{master_rel}",
            )
            self.assertEqual(
                root_enriched.read_bytes(),
                fs_enriched.read_bytes(),
                f"{enriched_rel} must match fullstack/data/{enriched_rel}",
            )

            master = json.loads(root_master.read_text(encoding="utf-8"))
            enriched = json.loads(root_enriched.read_text(encoding="utf-8")).get("venues", {})
            for v in master.get("venues", []):
                vid = v["id"]
                ex = enriched.get(vid, {})
                for src_label, obj in (("master", v), ("enriched", ex)):
                    bu = str(obj.get("booking_url") or "")
                    self.assertNotIn(
                        "google.com/maps",
                        bu,
                        f"{vid} [{src_label}] booking_url must never be a Google Maps URL",
                    )
                    mode = obj.get("booking_mode")
                    if mode == "walk_in":
                        self.assertFalse(
                            bu,
                            f"{vid} [{src_label}] walk_in venue must have null/empty booking_url",
                        )
                    elif mode == "embedded":
                        et = obj.get("booking_embed_type")
                        self.assertIn(
                            et,
                            ("sevenrooms", "nowbookit", "opentable"),
                            f"{vid} [{src_label}] invalid booking_embed_type={et!r}",
                        )
                        if et == "sevenrooms":
                            self.assertRegex(
                                str(obj.get("booking_embed_id") or ""),
                                r"^[a-z0-9_-]{2,64}$",
                                f"{vid} [{src_label}] invalid SevenRooms slug",
                            )
                        elif et == "opentable":
                            self.assertRegex(
                                str(obj.get("booking_embed_id") or obj.get("opentable_rid") or ""),
                                r"^\d{1,12}$",
                                f"{vid} [{src_label}] invalid OpenTable RID",
                            )
                        elif et == "nowbookit":
                            eu = str(obj.get("booking_embed_url") or "")
                            self.assertIn("bookings.nowbookit.com/?accountid=", eu)
                            self.assertRegex(eu, r"[?&]venueid=\d{1,12}\b")

                deal = v.get("deal")
                if isinstance(deal, dict):
                    urls_to_check = [deal.get("url") or ""] + list(
                        (deal.get("platform_urls") or {}).values()
                    )
                    for u in urls_to_check:
                        for bad in dead_ec_paths + dead_ft_suffixes:
                            self.assertFalse(
                                u.rstrip("/").endswith(bad),
                                f"{vid} deal URL points to dead page {bad}: {u}",
                            )

    def test_autopost_creators_workflow_hardening(self):
        wf_path = ROOT / ".github" / "workflows" / "autopost-creators.yml"
        self.assertTrue(wf_path.exists(), "autopost-creators.yml workflow is missing")
        wf = wf_path.read_text(encoding="utf-8")
        self.assertIn("permissions: {}", wf)
        self.assertIn("persist-credentials: false", wf)
        self.assertNotIn("github.event.inputs.spotlight_handle", wf)
        # Ensure no run: line or block contains raw ${{ inputs.* }} / ${{ github.event.inputs.* }} interpolation
        in_run_block = False
        run_indent = 0
        for line in wf.splitlines():
            if not line.strip():
                continue
            indent = len(line) - len(line.lstrip(" "))
            if in_run_block:
                if indent > run_indent:
                    self.assertNotRegex(
                        line,
                        r"\$\{\{\s*(?:github\.event\.)?inputs\.",
                        f"Workflow run: block must not interpolate inputs directly: {line!r}",
                    )
                    continue
                in_run_block = False
            if re.match(r"^\s*run:\s*\|", line):
                in_run_block = True
                run_indent = indent
            elif re.match(r"^\s*run:\s+", line):
                self.assertNotRegex(
                    line,
                    r"\$\{\{\s*(?:github\.event\.)?inputs\.",
                    f"Workflow run: must not interpolate inputs directly: {line!r}",
                )
        uses_lines = [line.strip() for line in wf.splitlines() if "uses:" in line]
        self.assertGreaterEqual(len(uses_lines), 2)
        for line in uses_lines:
            self.assertRegex(
                line,
                r"uses:\s+[^\s]+@[0-9a-f]{40}\b",
                f"GitHub Action must be pinned to 40-char commit SHA: {line}",
            )

        state_path = ROOT / "data" / "autopost_state.json"
        self.assertTrue(state_path.exists(), "data/autopost_state.json baseline file must exist")
        state = json.loads(state_path.read_text(encoding="utf-8"))
        self.assertIsInstance(state.get("creators"), dict)
        self.assertGreaterEqual(len(state["creators"]), 30)
        self.assertIsInstance(state.get("post_history"), list)

    def test_autopost_releases_workflow_hardening(self):
        wf_path = ROOT / ".github" / "workflows" / "autopost-releases.yml"
        self.assertTrue(wf_path.exists(), "autopost-releases.yml workflow is missing")
        wf = wf_path.read_text(encoding="utf-8")
        self.assertIn("permissions: {}", wf)
        self.assertIn("persist-credentials: false", wf)
        in_run_block = False
        run_indent = 0
        for line in wf.splitlines():
            if not line.strip():
                continue
            indent = len(line) - len(line.lstrip(" "))
            if in_run_block:
                if indent > run_indent:
                    self.assertNotRegex(
                        line,
                        r"\$\{\{\s*(?:github\.event\.)?inputs\.",
                        f"Workflow run: block must not interpolate inputs directly: {line!r}",
                    )
                    continue
                in_run_block = False
            if re.match(r"^\s*run:\s*\|", line):
                in_run_block = True
                run_indent = indent
            elif re.match(r"^\s*run:\s+", line):
                self.assertNotRegex(
                    line,
                    r"\$\{\{\s*(?:github\.event\.)?inputs\.",
                    f"Workflow run: must not interpolate inputs directly: {line!r}",
                )
        uses_lines = [line.strip() for line in wf.splitlines() if "uses:" in line]
        self.assertGreaterEqual(len(uses_lines), 2)
        for line in uses_lines:
            self.assertRegex(
                line,
                r"uses:\s+[^\s]+@[0-9a-f]{40}\b",
                f"GitHub Action must be pinned to 40-char commit SHA: {line}",
            )

        state_path = ROOT / "data" / "release_autopost_state.json"
        self.assertTrue(state_path.exists(), "data/release_autopost_state.json baseline file must exist")
        state = json.loads(state_path.read_text(encoding="utf-8"))
        self.assertIsInstance(state.get("posted_commits"), list)
        self.assertGreaterEqual(len(state["posted_commits"]), 1)
        self.assertIsInstance(state.get("posted_prs"), list)
        self.assertIsInstance(state.get("post_history"), list)

    def test_booking_link_audit_script_and_weekly_workflow(self):
        import check_booking_links

        # SSRF & credential blocking
        for unsafe_url in (
            "http://example.com/book",
            "https://localhost/book",
            "https://127.0.0.1/book",
            "https://169.254.169.254/latest/meta-data",
            "https://10.0.0.1/internal",
            "https://100.64.0.1/book",
            "https://2130706433/book",
            "https://0x7f000001/book",
            "https://0177.0.0.1/book",
            "https://127.1/book",
            "https://sevenrooms.com:8443/reservations/xopp",
            "https://sevenrooms.com\\@127.0.0.1/book",
            "https://[::1]/book",
            "https://[::ffff:127.0.0.1]/book",
            "https://[64:ff9b::127.0.0.1]/book",
            "https://[2002:7f00:0001::]/book",
            "https://user:pass@sevenrooms.com/reservations/bistecca",
            "javascript:alert(1)",
        ):
            self.assertFalse(
                check_booking_links.is_safe_public_audit_url(unsafe_url),
                f"Expected unsafe URL to be blocked: {unsafe_url}",
            )
        self.assertTrue(
            check_booking_links.is_safe_public_audit_url(
                "https://www.sevenrooms.com/reservations/xopp"
            )
        )

        # DNS resolution rejects private/CGNAT targets & lookup failures
        for bad_ip in ("127.0.0.1", "100.64.1.2"):
            with mock.patch(
                "socket.getaddrinfo",
                return_value=[(2, 1, 6, "", (bad_ip, 443))],
            ):
                self.assertFalse(
                    check_booking_links.is_safe_public_audit_url(
                        "https://rebind.example.com/book", resolve_dns=True
                    )
                )
        with mock.patch("socket.getaddrinfo", side_effect=OSError("nxdomain")):
            self.assertFalse(
                check_booking_links.is_safe_public_audit_url(
                    "https://rebind.example.com/book", resolve_dns=True
                )
            )
        with mock.patch(
            "socket.getaddrinfo",
            return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
        ):
            self.assertTrue(
                check_booking_links.is_safe_public_audit_url(
                    "https://rebind.example.com/book", resolve_dns=True
                )
            )

        # Static audit must pass with 0 issues across expanded Sydney + Melbourne datasets
        report = check_booking_links.run_audit(static_only=True)
        self.assertEqual(report["summary"]["staticIssues"], 0, report["staticIssues"])
        self.assertIn("sydney", report["datasets"])
        self.assertIn("melbourne", report["datasets"])

        # Markdown summary helper & CLI --markdown-summary output
        md_static = check_booking_links.render_markdown_summary(report)
        self.assertIn("## Booking & Deal Link Audit — ✅ PASS", md_static)
        self.assertIn("| Sydney |", md_static)
        self.assertIn("| Melbourne |", md_static)
        sample_broken = {
            "checkedAt": "2026-12-07T00:00:00Z",
            "staticOnly": False,
            "summary": {
                "staticIssues": 0,
                "liveChecked": 3,
                "ok": 2,
                "broken": 1,
                "warnings": 0,
                "skipped": 0,
            },
            "datasets": report["datasets"],
            "byKind": {
                "sevenrooms": {"checked": 3, "ok": 2, "broken": 1, "warnings": 0, "skipped": 0}
            },
            "staticIssues": [],
            "broken": [
                {
                    "city": "sydney",
                    "venueId": "broken-test",
                    "kind": "sevenrooms",
                    "httpStatus": 404,
                    "error": "Not Found",
                    "target": "https://www.sevenrooms.com/reservations/broken",
                }
            ],
            "warnings": [],
        }
        md_broken = check_booking_links.render_markdown_summary(sample_broken)
        self.assertIn("❌ ISSUES FOUND", md_broken)
        self.assertIn("Live Checks Breakdown", md_broken)
        self.assertIn("sydney:broken-test", md_broken)

        import tempfile

        with tempfile.TemporaryDirectory() as tmpdir:
            md_path = pathlib.Path(tmpdir) / "summary.md"
            rc = check_booking_links.main(
                ["--static-only", "--strict", "--markdown-summary", str(md_path)]
            )
            self.assertEqual(rc, 0)
            self.assertIn("## Booking & Deal Link Audit", md_path.read_text(encoding="utf-8"))

        # Expanded coverage check (>= 65 embedded venues across Sydney + Melbourne)
        total_embedded = 0
        for _, dpath in check_booking_links.DATASETS:
            venues = check_booking_links.load_venues(dpath)
            total_embedded += sum(
                1 for v in venues if v.get("booking_mode") == "embedded"
            )
        self.assertGreaterEqual(total_embedded, 65)

        # Weekly audit workflow uses permissions: {}, persist-credentials: false, step summary, 40-char SHAs
        wf_path = ROOT / ".github" / "workflows" / "booking-link-audit.yml"
        self.assertTrue(wf_path.exists(), "Missing booking-link-audit.yml workflow")
        wf_src = wf_path.read_text(encoding="utf-8")
        self.assertRegex(wf_src, r"(?m)^permissions:\s*\{\}$")
        self.assertIn("persist-credentials: false", wf_src)
        self.assertIn("--markdown-summary booking-audit-summary.md", wf_src)
        self.assertIn("GITHUB_STEP_SUMMARY", wf_src)
        uses_refs = re.findall(r"uses:\s*([^\s#]+)", wf_src)
        self.assertGreaterEqual(len(uses_refs), 3)
        for ref in uses_refs:
            self.assertRegex(
                ref,
                r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+@[0-9a-f]{40}$",
                f"Workflow action must be pinned to 40-char commit SHA: {ref}",
            )

    def test_thumbnail_canonicalization_port_safety_and_static_dedupe(self):
        import sync_social_media

        for fn in (build_site.safe_tiktok_thumbnail, sync_social_media.sanitize_tiktok_thumbnail):
            # Rejects backslash spoofs, control chars, queries, fragments, non-default ports, and out-of-range ports
            self.assertFalse(fn("https://evil.com\\.tiktokcdn.com/img.jpg"))
            self.assertFalse(fn("https://p16-sign-sg.tiktokcdn.com/img.jpg?x=1"))
            self.assertFalse(fn("https://p16-sign-sg.tiktokcdn.com/img.jpg#frag"))
            self.assertFalse(fn("https://p16-sign-sg.tiktokcdn.com:443/img.jpg"))
            self.assertFalse(fn("https://p16-sign-sg.tiktokcdn.com:8443/img.jpg"))
            self.assertFalse(fn("https://p16-sign-sg.tiktokcdn.com:99999/img.jpg"))
            self.assertFalse(fn("https://p16-sign-sg.tiktokcdn.com/"))
            self.assertFalse(fn("https://p16-sign-sg.tiktokcdn.com/\x00bad"))
            self.assertEqual(
                fn("  HTTPS://P16-Sign-SG.tiktokcdn.com/obj/img.jpg  "),
                "https://p16-sign-sg.tiktokcdn.com/obj/img.jpg",
            )

        # parse_social_url must reject malformed/out-of-range ports cleanly without raising ValueError
        self.assertIsNone(
            sync_social_media.parse_social_url(
                "https://www.tiktok.com:99999/@food/video/7456123456789012345"
            )
        )
        self.assertIsNone(
            sync_social_media.parse_social_url(
                "https://evil.com\\.tiktok.com/@food/video/7456123456789012345"
            )
        )

        # Static atlas template & rebuilt index.html include cross-list & cross-format deduplication
        tpl_src = (ROOT / "scripts" / "atlas_template.html").read_text(encoding="utf-8")
        idx_src = (ROOT / "index.html").read_text(encoding="utf-8")
        for doc in (tpl_src, idx_src):
            self.assertIn("function mediaIdentityKey(", doc)
            self.assertIn("function collectVenueMedia(", doc)
            self.assertIn("function upsertUserMedia(", doc)
            self.assertIn("collectVenueMedia(v).totalVids", doc)

    def test_editorial_refs_sanitization_and_city_aware_guides(self):
        # sanitize_editorial_refs preserves allowlisted press/rankings, deduplicates, and drops unsafe/unknown entries
        raw_refs = [
            {
                "outlet": "Broadsheet",
                "slug": "broadsheet",
                "kind": "review",
                "badge": "Broadsheet Sydney",
                "title": "The Gidley, An Opulent CBD Steakhouse",
                "url": "https://www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
                "quote": "Cellar steakhouse & cult cheeseburger.",
            },
            {
                "outlet": "Broadsheet",
                "slug": "broadsheet",
                "kind": "review",
                "badge": "Broadsheet Sydney",
                "title": "Duplicate should collapse",
                "url": "https://www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
            },
            {
                "outlet": "World's 101 Best Burgers",
                "slug": "worlds_best_burgers",
                "kind": "ranking",
                "badge": "#19 World's Best Burgers 2026",
                "title": "The Gidley — No. 19",
                "url": "https://www.worlds101best.com/burgers/our-list",
                "rank": 19,
                "year": 2026,
            },
            {
                "outlet": "Burgerdudes",
                "slug": "burgerdudes",
                "kind": "review",
                "badge": "Burgerdudes · 4/5",
                "title": "The Gidley — Burgerdudes Sydney Review",
                "url": "https://www.burgerdudes.se/australia/sydney/the-gidley/",
            },
            {
                "outlet": "Evil",
                "slug": "broadsheet",
                "kind": "review",
                "badge": "Evil",
                "title": "Unallowlisted host",
                "url": "https://evil.example/broadsheet.com.au/gidley",
            },
            {
                "outlet": "Broadsheet",
                "slug": "broadsheet",
                "kind": "review",
                "badge": "Insecure",
                "title": "HTTP scheme",
                "url": "http://www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
            },
            {
                "outlet": "XSS",
                "slug": "editorial",
                "kind": "review",
                "badge": "XSS",
                "title": "JS URI",
                "url": "javascript:alert(1)",
            },
            {
                "outlet": "Creds",
                "slug": "broadsheet",
                "kind": "review",
                "badge": "Creds",
                "title": "Credentialed URL",
                "url": "https://user:pass@www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
            },
            {
                "outlet": "UnknownSlug",
                "slug": "unknown_slug",
                "kind": "review",
                "badge": "UnknownSlug",
                "title": "Slug rejected",
                "url": "https://www.broadsheet.com.au/sydney/cbd/restaurants/hubert",
            },
        ]
        cleaned = build_site.sanitize_editorial_refs(raw_refs)
        self.assertEqual(len(cleaned), 3)
        self.assertEqual([r["slug"] for r in cleaned], ["broadsheet", "worlds_best_burgers", "burgerdudes"])
        self.assertEqual(cleaned[1]["rank"], 19)
        self.assertEqual(cleaned[1]["year"], 2026)

        # build_platform_urls produces city-aware guide URLs, fixed Concrete Playground ?s=, and prefers verified direct Broadsheet URL
        melb_urls = build_site.build_platform_urls(
            {
                "name": "Bar Margaux",
                "neighborhood": "Melbourne CBD",
                "address": "111 Lonsdale St, Melbourne VIC 3000",
                "lat": -37.8109,
                "lng": 144.9679,
                "editorial_refs": [
                    {
                        "outlet": "Broadsheet",
                        "slug": "broadsheet",
                        "kind": "review",
                        "badge": "Broadsheet Melbourne",
                        "title": "Bar Margaux | CBD",
                        "url": "https://www.broadsheet.com.au/melbourne/city/restaurants/bar-margaux",
                    }
                ],
            },
            city="melbourne",
        )
        self.assertEqual(melb_urls["broadsheet_search"], "https://www.broadsheet.com.au/melbourne/city/restaurants/bar-margaux")
        self.assertTrue(melb_urls["timeout_search"].startswith("https://www.timeout.com/melbourne/search?"))
        self.assertTrue(melb_urls["concrete_playground_search"].startswith("https://concreteplayground.com/melbourne?s="))
        self.assertNotIn("/search?q=", melb_urls["concrete_playground_search"])
        self.assertTrue(melb_urls["urban_list_search"].startswith("https://www.theurbanlist.com/melbourne/search?"))
        self.assertTrue(melb_urls["gourmet_traveller_search"].startswith("https://www.gourmettraveller.com.au/?s="))
        self.assertTrue(melb_urls["sitchu_search"].startswith("https://sitchu.com.au/?s="))
        self.assertEqual(melb_urls["worlds_best_burgers_url"], "https://www.worlds101best.com/burgers/our-list")
        self.assertEqual(melb_urls["burgerdudes_url"], "https://www.theworldsbestburgers.com/")

        syd_urls = build_site.build_platform_urls(
            {
                "name": "Single O",
                "neighborhood": "Surry Hills",
                "address": "60-64 Reservoir St, Surry Hills NSW 2010",
                "lat": -33.88118,
                "lng": 151.209681,
            },
            city="sydney",
        )
        self.assertTrue(syd_urls["broadsheet_search"].startswith("https://www.broadsheet.com.au/sydney/search?"))
        self.assertTrue(syd_urls["timeout_search"].startswith("https://www.timeout.com/sydney/search?"))
        self.assertTrue(syd_urls["concrete_playground_search"].startswith("https://concreteplayground.com/sydney?s="))
        self.assertTrue(syd_urls["urban_list_search"].startswith("https://www.theurbanlist.com/sydney/search?"))

        tpl_src = (ROOT / "scripts" / "atlas_template.html").read_text(encoding="utf-8")
        idx_src = (ROOT / "index.html").read_text(encoding="utf-8")
        for doc in (tpl_src, idx_src):
            for needle in (
                "Concrete Playground",
                "Gourmet Traveller",
                "Urban List",
                "Sitchu",
                "World's 101 Best Burgers",
                "Press, Guides &amp; Global Rankings",
                "function safeEditorialUrl(",
                "seed-sydney-worlds-best-burgers",
            ):
                self.assertIn(needle, doc)

    def test_sync_venue_creators_does_not_synthesize_bogus_x_for_non_x_creators(self):
        venues = [
            {
                "id": "embla-melbourne",
                "name": "Embla",
                "lat": -37.812,
                "lng": 144.968,
                "handles": [{"handle": "@broadsheet_melb", "url": ""}],
                "creators": [{"handle": "@broadsheet_melb", "platform": "instagram", "url": ""}],
                "sources": ["instagram"],
            },
            {
                "id": "single-o",
                "name": "Single O",
                "lat": -33.881,
                "lng": 151.209,
                "handles": [{"handle": "@justiinqin", "url": "https://x.com/justiinqin/status/123"}],
                "creators": [],
                "sources": [],
            },
        ]
        build_site._sync_venue_creators_and_urls(venues, city="melbourne")
        embla = venues[0]
        self.assertEqual(
            embla["creators"],
            [{"handle": "@broadsheet_melb", "platform": "instagram", "url": ""}],
        )
        self.assertNotIn("x", embla["sources"])

        single_o = venues[1]
        self.assertEqual(
            single_o["creators"],
            [{"handle": "@justiinqin", "platform": "x", "url": "https://x.com/justiinqin/status/123"}],
        )
        self.assertIn("x", single_o["sources"])

    def test_instagram_2026_label_values_zip_mojibake_and_privacy_isolation(self):
        # 1. Meta UTF-8-as-Latin-1 mojibake decoder (full & mixed fallback)
        self.assertEqual(
            sync_from_social._fix_meta_mojibake("Entrec\u00c3\u00b4te"),
            "Entrecôte",
        )
        self.assertEqual(
            sync_from_social._fix_meta_mojibake("I\u00e2\u0080\u0099ll queue \U0001faf6"),
            "I’ll queue \U0001faf6",
        )

        # 2. Collection-filtered .zip parsing does not inject collection names into note
        collections_payload = [
            {
                "timestamp": 1796500000,
                "label_values": [
                    {"label": "Name", "value": "Melb"},
                    {
                        "dict": [
                            {
                                "dict": [
                                    {
                                        "label": "URL",
                                        "href": "https://www.instagram.com/reel/DZbXlHrTTdM/",
                                    },
                                    {
                                        "label": "Caption",
                                        "value": "Dinner at @entrecote_melbourne Entrec\u00c3\u00b4te",
                                    },
                                ]
                            }
                        ]
                    },
                ],
            },
            {
                "timestamp": 1796500001,
                "label_values": [
                    {"label": "Name", "value": "PrivateNonFood"},
                    {
                        "dict": [
                            {
                                "dict": [
                                    {"label": "URL", "href": "https://www.instagram.com/p/PRIVATE123/"},
                                    {"label": "Caption", "value": "Private meme"},
                                ]
                            }
                        ]
                    },
                ],
            },
        ]
        saved_posts_payload = [
            {
                "timestamp": 1796500002,
                "label_values": [
                    {"label": "URL", "href": "https://www.instagram.com/p/POST123/"},
                    {"label": "Caption", "value": "General saved post"},
                ],
            }
        ]

        with tempfile.TemporaryDirectory() as tmpdir:
            zip_path = pathlib.Path(tmpdir) / "instagram-export.zip"
            with zipfile.ZipFile(zip_path, "w") as zf:
                zf.writestr(
                    "your_instagram_activity/saved/saved_collections.json",
                    json.dumps(collections_payload),
                )
                zf.writestr(
                    "your_instagram_activity/saved/saved_posts.json",
                    json.dumps(saved_posts_payload),
                )

            filtered = sync_from_social.parse_ingest_file(zip_path, collections=["Melb"])
            self.assertEqual(len(filtered), 1)
            self.assertEqual(filtered[0]["city"], "melbourne")
            self.assertEqual(filtered[0]["strict_city"], "1")
            self.assertEqual(filtered[0]["collection"], "Melb")
            self.assertIn("Entrecôte", filtered[0]["note"])
            self.assertNotIn("PrivateNonFood", json.dumps(filtered))
            # Public caption/note stays clean of private collection folder names
            self.assertFalse(filtered[0]["note"].endswith("Melb"))


if __name__ == "__main__":
    unittest.main()
