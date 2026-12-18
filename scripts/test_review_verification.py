import unittest
from unittest.mock import patch

from scripts import review_verification as verify


class VerificationTests(unittest.TestCase):
    def setUp(self):
        self.target = dict(name="Corner Ramen", neighborhood="Manly", address="12 Test Road, Manly",
                           booking_url="https://cornerramen.com.au/book", instagram_handle="@corner")
        self.row = dict(url="https://news.google.com/rss/abc", city="sydney", author="SMH.com.au",
                        note="Review of Corner Ramen in Manly", candidates=["sydney:corner"])
        fake = patch.object(verify, "_catalog", return_value={"sydney:corner": self.target})
        fake.start()
        self.addCleanup(fake.stop)

    def test_exact_evidence_and_dates(self):
        hits = [
            dict(url="https://cornerramen.com.au/info", title="Corner Ramen",
                 description="Now open at 12 Test Road, Manly", datePublished="2025-09-01"),
            dict(url="https://www.broadsheet.com.au/one", title="Manly welcomes Corner Ramen"),
            dict(url="https://www.instagram.com/corner/", title="Corner Ramen | Manly")
        ]
        with patch.object(verify, "_call", return_value={"web": hits}):
            result = verify.verify([self.row], 1)
        self.assertEqual(result["supported"], 1)
        proof = {i["kind"]: i for i in self.row["evidence"]}
        self.assertEqual(set(proof), {"official", "address", "operating", "independent", "social"})
        self.assertEqual(proof["operating"]["asOf"], "2025-09-01T00:00:00+00:00")
        self.assertEqual(proof["official"]["quote"], "Corner Ramen Now open at 12 Test Road, Manly")

    def test_avoids_syndication_and_wrong_branches(self):
        hits = [
            dict(url="https://www.theage.com.au/test", title="Corner Ramen in Manly"),
            dict(url="https://www.broadsheet.com.au/test", title="Corner Ramen in Bondi"),
            dict(url="https://www.broadsheet.com.au/test2", title="Corner Ramen in Manly closed"),
            dict(url="https://www.broadsheet.com.au/test3", title=self.row["note"]),
            dict(url="https://cornerramen.com.au@attacker.org/", title="Corner Ramen Manly"),
            dict(url="https://www.instagram.com/unrelated", title="Corner Ramen Manly")
        ]
        self.assertEqual(verify._collect(self.row, self.target, hits), [])

    def test_failure_stops_network_and_handles_zero_budget(self):
        social = dict(self.row, url="https://www.instagram.com/p/ABCD123/")
        with patch.object(verify, "_call", side_effect=TimeoutError) as call:
            self.assertEqual(verify.verify([self.row], 0)["calls"], 0)
            self.assertEqual(verify.verify([self.row, social], 3)["errors"], 1)
            self.assertEqual(call.call_count, 1)

    def test_social_dates_only_from_bound_metadata(self):
        row = dict(self.row, url="https://www.instagram.com/p/ABCD123/", candidates=[])
        with patch.object(verify, "_call", return_value={"metadata": {
            "sourceURL":"https://www.instagram.com/p/DEFG456/", "datePublished":"2025-01-01"
        }}):
            verify.verify([row], 1)
        self.assertNotIn("publishedAt", row)
        row["url"] = "https://www.tiktok.com/@test/video/1234567890123"
        with patch.object(verify, "_call", return_value={"markdown":"# Video\n\n**@test** (Test) · 2025-06-01 · 21s"}):
            verify.verify([row], 1)
        self.assertTrue(row["publishedAt"].startswith("2025-06-01"))

    def test_unknown_venue_uses_verified_map_suburb(self):
        row = dict(self.row, candidates=[], venueHints=["Corner Ramen"], place=self.target)
        with patch.object(verify, "_call", return_value={"web": [
            dict(url="https://secretsydney.com/article", title="Manly welcomes Corner Ramen")
        ]}):
            verify.verify([row], 1)
        self.assertEqual(row["evidence"][0]["kind"], "independent")
