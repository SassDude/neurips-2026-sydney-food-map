import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import review_lab as lab


class ReviewLabTests(unittest.TestCase):
    def setUp(self):
        self.data = {city: {"master": {"venues": [
            {"id": "ramen", "name": "Moon Ramen"},
            {"id": "pies", "name": "Star Bakery"},
        ]}} for city in ("sydney", "melbourne")}
        self.url = "https://www.instagram.com/reel/ABCde123/"
        self.queue = {}

    def test_offline_dedupe_and_roundup(self):
        row = dict(url=self.url, note="Moon Ramen and Star Bakery $12 #ad", city="sydney")
        with patch.object(lab, "read_url", side_effect=AssertionError):
            lab.stage([row, dict(url=self.url + "?utm_source=test")], self.data, self.queue, 0, 0)
        self.assertEqual(len(self.queue), 1)
        entry = self.queue["instagram:ABCde123"]
        self.assertEqual(entry["status"], "ambiguous")
        self.assertEqual(entry["prices"], ["$12"])
        self.assertTrue(entry["disclosure_signal"])
        self.assertEqual(entry["candidates"], ["sydney:ramen", "sydney:pies"])

    @patch.object(lab, "firecrawl", return_value="Moon Ramen restaurant")
    def test_limits_cache_and_unknown_hosts(self, fetch):
        rows = [{"url": url} for url in ("https://instagram.com.example.org/p/ABCde123/",
                                         self.url, self.url + "?ref=share", self.url + "x")]
        lab.stage(rows, self.data, self.queue, 1, 0)
        fetch.assert_called_once_with(self.url)
        self.assertEqual(self.queue["instagram:ABCde123"]["status"], "ambiguous")

    @patch.object(lab, "firecrawl", return_value="Suggested stories: Moon Ramen restaurant")
    def test_editorial_navigation_is_not_evidence(self, _):
        lab.stage([dict(url="https://secretsydney.com/test", note="New cafe")],
                  self.data, self.queue, 1, 0)
        self.assertEqual(self.queue["secretsydney.com/test"]["status"], "unmatched")

    @patch.object(lab, "firecrawl", side_effect=OSError("quota"))
    def test_stop_on_failure(self, fetch):
        stats = lab.stage([dict(url=self.url), dict(url=self.url.replace("ABC", "DEF"))],
                          self.data, self.queue, 3, 0)
        self.assertEqual(stats["firecrawl_errors"], 1)
        self.assertEqual(fetch.call_count, 1)
        self.assertEqual(len(self.queue), 2)

    @patch.object(lab, "read_url", return_value=b'{"title":"Moon Ramen restaurant"}')
    def test_youtube_aliases(self, fetch):
        lab.stage([dict(url="https://youtu.be/abcdefghijk", city="sydney"),
                   dict(url="https://www.youtube.com/watch?v=abcdefghijk")],
                  self.data, self.queue, 0, 2)
        self.assertEqual(fetch.call_count, 1)
        self.assertEqual(self.queue["youtube:abcdefghijk"]["status"], "candidate")

    def test_public_creator_feed(self):
        feed = b"""<feed xmlns="urn:atom" xmlns:yt="urn:youtube">
          <entry><yt:videoId>abcdefghijk</yt:videoId><title>Moon Ramen</title>
          <published>2026-01-01T00:00:00Z</published></entry>
          <entry><yt:videoId>lmnopqrstuv</yt:videoId><title>Shopping</title></entry>
        </feed>"""
        with TemporaryDirectory() as tmp, patch.object(lab, "read_url", return_value=feed):
            path = Path(tmp) / "creators.json"
            path.write_text(json.dumps({"UC" + "a"*22: {"handle": "@test", "city": "sydney"}}))
            rows = list(lab.monitor_creators(path, {}))
        self.assertEqual(len(rows), 1)
        lab.stage(rows, self.data, self.queue, 0, 0)
        entry = self.queue[lab.identity("https://www.youtube.com/shorts/abcdefghijk")]
        self.assertEqual(entry["publishedAt"], "2026-01-01T00:00:00Z")
        self.assertEqual(entry["author"], "@test")
        self.assertIn("dishes", entry["extraction"])

    def test_private_export_boundary(self):
        with TemporaryDirectory() as tmp, patch.object(lab, "LAB", Path(tmp)):
            path = Path(tmp) / "dashboard.json"
            lab.export_queue(path, {"id": {"author": "@test"}})
            self.assertEqual(json.loads(path.read_text()), [{"author": "@test"}])
            with self.assertRaises(ValueError):
                lab.export_queue(path.parent.parent / "public.json", {})
            with self.assertRaises(ValueError):
                lab.export_queue(path.parent / "queue.json", {})
