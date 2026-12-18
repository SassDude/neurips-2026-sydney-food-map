import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from scripts import review_articles as articles

ENTRY = {"url":"https://news.google.com/rss/articles/example", "city":"sydney", "author":"Urban List",
         "note":"The Best Ramen Restaurants in Sydney - Urban List", "publishedAt":"2026-12-01"}
URL = "https://www.theurbanlist.com/sydney/a-list/best-ramen"
ARTICLE = """# Best Ramen Restaurants in Sydney
## 1. [Ocean Kitchen](https://example.org), Manly
Try their signature ramen.
## Harbour House
### 12 Common Street, Newtown
The menu includes gyoza.
## Related posts
## Another Restaurant, Sydney
A ramen restaurant.
"""


class ArticlesTest(unittest.TestCase):
    @patch.object(articles, "_call")
    def test_split_and_isolate(self, call):
        call.side_effect = [
            {"web":[{"url":"https://evil.example/test", "title":ENTRY["note"]},
                    {"url":URL+"?ref=feed", "title":ENTRY["note"]}]},
            {"markdown":"Sponsored by XYZ\n" + ARTICLE, "metadata":{"url":URL}}]
        result = articles.enrich_articles([ENTRY], 2)
        self.assertEqual([x["extraction"]["venueHints"] for x in result], [["Ocean Kitchen"],["Harbour House"]])
        self.assertNotIn("gyoza", result[0]["note"])
        self.assertEqual(len({x["section"] for x in result}), 2)
        self.assertTrue(all(x["disclosure_signal"] and x["parentUrl"] == ENTRY["url"] and x["url"] == URL for x in result))
        self.assertEqual(call.call_args_list[1].args[1]["url"], URL)

    @patch.object(articles, "_call")
    def test_no_spend_or_untrusted(self, call):
        self.assertFalse(articles.enrich_articles([ENTRY], 1))
        for url in ("https://www.theurbanlist.com.evil.test/x", "https://www.theurbanlist.com@evil.test/x",
                    "http://www.theurbanlist.com/x", "https://www.theurbanlist.com:8080/x"):
            self.assertFalse(articles.enrich_articles([{**ENTRY,"url":url}], 3))
        call.assert_not_called()

    @patch.object(articles, "_call")
    def test_redirect_and_mismatch(self, call):
        call.side_effect = [{"web":[{"url":URL,"title":"Best Burgers Melbourne"}]},
                            {"markdown":ARTICLE,"metadata":{"url":"https://untrusted.test/"}}]
        self.assertFalse(articles.enrich_articles([ENTRY], 2))
        self.assertFalse(articles.enrich_articles([{**ENTRY,"url":URL}], 1))
        self.assertEqual(call.call_count, 2)

    @patch.object(articles, "_call")
    def test_rate_limit(self, call):
        call.side_effect = HTTPError(URL,429,"quota",{},None)
        self.assertFalse(articles.enrich_articles([ENTRY,ENTRY], 10))
        self.assertEqual(call.call_count, 1)

    def test_ambiguous_heading_only(self):
        self.assertEqual(list(articles._sections("## Our favourites\nA food guide in Sydney\n## Blue Room\nMore info")), [])

    def test_single_article_needs_branch_address(self):
        entry = dict(ENTRY, note="Ocean Kitchen opens in Manly")
        self.assertFalse(list(articles._single(entry, "Ocean Kitchen serves ramen")))
        results = list(articles._single(entry, "Ocean Kitchen serves ramen at 10 Ocean Street, Manly."))
        self.assertEqual(results[0][0], "Ocean Kitchen")

    @patch.object(articles, "_call")
    def test_branch_disambiguation(self, call):
        call.return_value = {"markdown":"## Ocean Kitchen\n10 Sea Street, Manly\nTry the ramen.\n## Ocean Kitchen\n22 Fish Street, Newport\nTry the ramen."}
        rows = articles.enrich_articles([dict(ENTRY, url=URL)], 1)
        self.assertEqual(len({r["section"] for r in rows}), 2)
