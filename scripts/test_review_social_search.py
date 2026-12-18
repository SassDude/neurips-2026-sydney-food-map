import json
import unittest
from unittest.mock import patch

from scripts import review_lab as lab
from scripts import review_social_search as search


class SocialSearchTests(unittest.TestCase):
    def test_post_validation(self):
        self.assertEqual(search.post("instagram", "https://instagram.com/taster/reel/abcd123/?ref=1"),
                         ("https://www.instagram.com/reel/abcd123", "@taster"))
        for url in ("https://www.instagram.com.evil.org/reel/abcdef",
                    "https://user@instagram.com/p/abcdef",
                    "https://instagram.com/taster", "https://localhost/reel/abcdef"):
            self.assertIsNone(search.post("instagram", url))

    def test_byline_and_creator_index(self):
        queue = {}
        caption = "# Reel by Sydney Eats (@syd.food)\n\nTry @venue for ramen"
        rows = [{"url": "https://www.instagram.com/reel/abcdef", "discovery": "public_search"},
                {"url": "https://www.tiktok.com/@taster/photo/12345678901234", "discovery": "public_search"},
                {"url": "https://www.tiktok.com/@private/video/12345678901235"}]
        with patch.object(lab, "firecrawl", return_value=caption) as fetch:
            lab.stage(rows, {}, queue, 1, 0)
            fetch.assert_called_once()
        self.assertEqual(queue["instagram:abcdef"]["author"], "@syd.food")
        self.assertEqual(set(search.creator_index(queue)), {"instagram:@syd.food", "tiktok:@taster"})
        self.assertEqual(search.byline("Try @venue for ramen"), "")

    def test_queries_are_bounded_and_scoped(self):
        requests = []

        def read(req):
            self.assertNotIn("Authorization", req.headers)
            self.assertLessEqual(json.loads(req.data)["limit"], 10)
            requests.append(req)
            return json.dumps({"success": True, "data": {"web": [
                {"url": "https://instagram.com/reel/ABC123/", "title": "Sydney dining"},
                {"url": "https://instagram.com/reel/ABC123/?id=1", "title": "Sydney cafe"},
                {"url": "https://instagram.com/reel/xyz123/", "title": "Brisbane cafe"},
                {"url": "https://www.tiktok.com/@foodie/video/12345678901", "title": "Melbourne cafe"}
            ]}})

        rows = list(search.search("all", read, lab.FOOD, {}))
        self.assertEqual(len(requests), 4)
        self.assertEqual([r["city"] for r in rows], ["sydney", "melbourne"])
        self.assertEqual(rows[1]["handle"], "@foodie")

    def test_quota_stops_search(self):
        errors = {}
        self.assertEqual(list(search.search("all", lambda _: "{}", lab.FOOD, errors)), [])
        self.assertEqual(len(errors), 1)
