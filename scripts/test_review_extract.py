import unittest
from unittest.mock import patch

from scripts import review_extract as reviews


class ReviewExtractionTests(unittest.TestCase):
    def test_multilingual_dish_aliases(self):
        for caption, dish in [
            ("必点小笼包", "xiao long bao"), ("推薦拉麵", "ramen"),
            ("おすすめ寿司", "sushi"), ("비빔밥 추천", "bibimbap"),
            ("phở ngon", "pho"), ("ผัดไทยอร่อย", "pad thai"),
            ("Must-try fish & chips", "fish and chips"),
        ]:
            with self.subTest(caption=caption):
                result = reviews.extract(caption)
                self.assertEqual(result["recommendedDishes"], [dish])
                self.assertTrue(all(e["quote"] in caption for e in result["evidence"]))

    def test_negatives_and_neutral_mentions(self):
        for caption in ("不推荐拉面", "I wouldn't recommend ramen", "Best ramen?",
                        "Ramen menu", "Skip the ramen", "라멘 추천 안 해"):
            with self.subTest(caption=caption):
                result = reviews.extract(caption)
                self.assertEqual(result["recommendedDishes"], [])
                self.assertEqual(result["dishes"], ["ramen"])

    def test_venues_and_disclosures(self):
        text = "📍Moon Kitchen, Sydney\n店名：小林食堂。広告 #ad\nLoved the ramen at Moon Kitchen."
        with patch.object(reviews, "_model", side_effect=AssertionError):
            result = reviews.extract(text)
        self.assertEqual(result["venueHints"], ["Moon Kitchen", "小林食堂"])
        self.assertTrue(result["disclosureSignal"])
        self.assertEqual(result["extractor"], "rules")

    def test_ollama_rejects_unsupported_claims(self):
        response = {"dishes": ["seared scallops", "pasta", 123], "venues": ["Invented"]}
        with patch.object(reviews, "_model", return_value=response):
            result = reviews.extract("Try the seared scallops", use_ai=True)
        self.assertEqual(result["dishes"], ["seared scallops"])
        self.assertEqual(result["recommendedDishes"], [])
        self.assertEqual(result["venueHints"], [])

    def test_news_headlines(self):
        text = "Try coffee at Canley Vale’s coffee-fuelled Tina & Po"
        self.assertEqual(reviews.extract(text)["venueHints"], ["Tina & Po"])
        self.assertEqual(reviews.extract("Coffee at Sydney cafe")["venueHints"], [])

    def test_ai_unavailable(self):
        with patch.object(reviews, "_model", side_effect=TimeoutError):
            result = reviews.extract("Amazing laksa", use_ai=True)
        self.assertEqual(result["extractor"], "rules-fallback")
        self.assertEqual(result["recommendedDishes"], ["laksa"])
