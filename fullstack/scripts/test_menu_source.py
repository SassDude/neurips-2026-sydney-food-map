import unittest
from menu_source import extract, review


class MenuSourceTests(unittest.TestCase):
    def test_candidates_are_review_only_and_deduplicated(self):
        items, links = review("""<script type="application/ld+json; charset=utf-8">
        {"@graph":[{"hasMenu":{"url":"/food.pdf"}}]}</script>
        <a href="/food.pdf#page=2">Dinner menu</a>
        <a href="today"><b>Lunch</b></a>
        <a href="http://example.org/menu">Menu</a>
        <a href="https://user@example.org/menu">Menu</a>
        <a href="/menu?private=1">Menu</a>""", "https://cafe.example/branch/home")
        self.assertEqual(items, [])
        self.assertEqual(links, [
            {"url": "https://cafe.example/food.pdf", "reason": "Structured menu reference"},
            {"url": "https://cafe.example/branch/today", "reason": "Menu link"}])

    def test_json_menu_reference_without_dishes(self):
        self.assertEqual(review('{"menu":["/a",null]}', "https://example.org")[1][0]["url"],
                         "https://example.org/a")

    def test_nested_items_and_source_claims(self):
        items = extract("""<script type="application/ld+json">
            {"@type":"Menu","dateModified":"2026-03-12","hasMenuItem":[
              {"@type":"MenuItem","name":"Salad","suitableForDiet":"VegetarianDiet",
               "offers":{"priceCurrency":"AUD","price":"12.50"}},
              {"@type":"MenuItem","name":"Tea","offers":{"priceCurrency":"USD","price":7}}
            ]}</script>""")
        self.assertEqual(items, [
            {"name": "Salad", "priceAUD": 12.5, "sourceModified": "2026-03-12",
             "sourceDietaryClaims": ["VegetarianDiet"]},
            {"name": "Tea", "sourceModified": "2026-03-12"}
        ])

    def test_omit_ambiguous_prices_and_unknown_dates(self):
        self.assertEqual(extract('{"@type":"MenuItem","name":"Pie","offers":[{},{}]}'),
                         [{"name": "Pie", "sourceModified": None}])
        self.assertEqual(extract("<p>Unstructured $9</p>"), [])


if __name__ == "__main__":
    unittest.main()
