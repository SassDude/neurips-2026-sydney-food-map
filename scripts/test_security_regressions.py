import csv
import json
import pathlib
import tempfile
import unittest
from unittest import mock

import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import build_site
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
                    "matched_venue_ids": ["spice-alley", "injected-fake-id"],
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
            icc = next(v for v in updated_master["venues"] if v["id"] == "icc-sydney")
            spice = next(v for v in updated_master["venues"] if v["id"] == "spice-alley")
            self.assertEqual(len(single_o["handles"]), 2)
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
        self.assertEqual(tt[0]["embedUrl"], "https://www.tiktok.com/embed/v2/7456123456789012345")

        ig = build_site.sanitize_embed_videos(
            [
                {"embedUrl": "https://www.instagram.com/reel/C5YyXcuxKHM/embed/", "author": "@melb"},
                {"embedUrl": "https://evil.example/reel/C5YyXcuxKHM/embed/"},
                {"embedUrl": "https://www.instagram.com/p/C5YyXcuxKHM/"},
            ],
            "instagram",
        )
        self.assertEqual(len(ig), 1)
        self.assertEqual(ig[0]["shortcode"], "C5YyXcuxKHM")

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
        self.assertIn("u.search || u.hash", content)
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
        self.assertIn(
            "--require-hashes --only-binary :all: --no-deps -r scripts/requirements-sync.txt",
            wf,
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


if __name__ == "__main__":
    unittest.main()
