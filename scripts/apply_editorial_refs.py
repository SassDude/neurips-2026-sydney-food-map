"""Idempotently enrich Sydney & Melbourne dining datasets with verified editorial
food review outlets (Broadsheet, Good Food Guide Hats, Time Out, Concrete Playground,
Gourmet Traveller, Urban List) and global food ranking citations (World's 101 Best
Burger Places, Burgerdudes World's Best Burgers, World's 101 Best Steak Restaurants,
The World's 50 Best Restaurants/Bars, and World's 100 Best Coffee Shops).

Pure Python standard library so it runs deterministically everywhere.
"""
from __future__ import annotations

import json
import pathlib
import urllib.parse
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

WORLDS_101_BURGERS_URL = "https://www.worlds101best.com/burgers/our-list"
BURGERDUDES_URL = "https://www.theworldsbestburgers.com/"
WORLDS_101_STEAKS_URL = "https://www.worlds101best.com/steaks/the-list"
WORLDS_50_BEST_RESTAURANTS_URL = "https://www.theworlds50best.com/list/1-50"
WORLDS_50_BEST_BARS_URL = "https://www.theworlds50best.com/bars/list/1-50"
WORLDS_100_COFFEE_URL = "https://theworlds100bestcoffeeshops.com/top-100-coffee-shops/"


def _ref(
    outlet: str,
    slug: str,
    kind: str,
    badge: str,
    title: str,
    url: str,
    *,
    quote: str | None = None,
    rank: int | None = None,
    year: int | None = 2026,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "outlet": outlet,
        "slug": slug,
        "kind": kind,
        "badge": badge,
        "title": title,
        "url": url,
    }
    if quote:
        out["quote"] = quote
    if rank is not None:
        out["rank"] = int(rank)
    if year is not None:
        out["year"] = int(year)
    return out


def _broadsheet(title: str, url: str, city: str = "sydney", quote: str | None = None) -> dict[str, Any]:
    city_lbl = "Melbourne" if city == "melbourne" else "Sydney"
    return _ref(
        "Broadsheet",
        "broadsheet",
        "review",
        f"Broadsheet {city_lbl}",
        title,
        url,
        quote=quote,
        year=None,
    )


def _goodfood_hats(name: str, hats: int, city: str = "sydney", note: str | None = None) -> dict[str, Any]:
    guide_name = "The Age Good Food Guide" if city == "melbourne" else "SMH Good Food Guide"
    hat_lbl = f"{hats} {'Hat' if hats == 1 else 'Hats'}"
    return _ref(
        guide_name,
        "goodfood",
        "hat",
        f"{hat_lbl} · Good Food Guide 2026",
        note or f"{name} — {hat_lbl} in the 2026 Good Food Guide",
        f"https://www.goodfood.com.au/search?text={urllib.parse.quote(name)}",
        year=2026,
    )


def _burger101(name: str, rank: int, quote: str) -> dict[str, Any]:
    return _ref(
        "World's 101 Best Burgers",
        "worlds_best_burgers",
        "ranking",
        f"#{rank} World's Best Burgers 2026",
        f"{name} — No. {rank} in the World's 101 Best Burger Places 2026",
        WORLDS_101_BURGERS_URL,
        quote=quote,
        rank=rank,
        year=2026,
    )


def _burgerdudes(name: str, rank: int, quote: str) -> dict[str, Any]:
    return _ref(
        "Burgerdudes",
        "burgerdudes",
        "ranking",
        f"#{rank} Burgerdudes 2026",
        f"{name} — No. {rank} on The World's Best Burgers 2026 by Burgerdudes",
        BURGERDUDES_URL,
        quote=quote,
        rank=rank,
        year=2026,
    )


def _burgerdudes_review(name: str, badge: str, title: str, url: str, quote: str) -> dict[str, Any]:
    return _ref(
        "Burgerdudes",
        "burgerdudes",
        "review",
        badge,
        title,
        url,
        quote=quote,
        year=None,
    )


def _steak101(name: str, rank: int, quote: str) -> dict[str, Any]:
    return _ref(
        "World's 101 Best Steaks",
        "worlds_best_steaks",
        "ranking",
        f"#{rank} World's Best Steaks 2026",
        f"{name} — No. {rank} in the World's 101 Best Steak Restaurants 2026",
        WORLDS_101_STEAKS_URL,
        quote=quote,
        rank=rank,
        year=2026,
    )


def _coffee100(name: str, badge: str, title: str, quote: str, rank: int | None = None) -> dict[str, Any]:
    return _ref(
        "World's 100 Best Coffee Shops",
        "worlds_best_coffee",
        "ranking",
        badge,
        title,
        WORLDS_100_COFFEE_URL,
        quote=quote,
        rank=rank,
        year=2026,
    )


def _timeout(name: str, city: str, title: str, quote: str | None = None) -> dict[str, Any]:
    city_lbl = "Melbourne" if city == "melbourne" else "Sydney"
    return _ref(
        f"Time Out {city_lbl}",
        "timeout",
        "guide",
        f"Time Out {city_lbl}",
        title,
        f"https://www.timeout.com/{city}/search?q={urllib.parse.quote(name)}",
        quote=quote,
        year=2026,
    )


def _urban_list(name: str, city: str, title: str, quote: str | None = None) -> dict[str, Any]:
    city_lbl = "Melbourne" if city == "melbourne" else "Sydney"
    return _ref(
        f"Urban List {city_lbl}",
        "urban_list",
        "guide",
        f"Urban List {city_lbl}",
        title,
        f"https://www.theurbanlist.com/{city}/search?q={urllib.parse.quote(name)}",
        quote=quote,
        year=2026,
    )


def _gourmet_traveller(name: str, title: str, quote: str | None = None) -> dict[str, Any]:
    return _ref(
        "Gourmet Traveller",
        "gourmet_traveller",
        "review",
        "Gourmet Traveller",
        title,
        f"https://www.gourmettraveller.com.au/?s={urllib.parse.quote(name)}",
        quote=quote,
        year=2026,
    )


def _concrete_playground(name: str, city: str, title: str, quote: str | None = None) -> dict[str, Any]:
    city_lbl = "Melbourne" if city == "melbourne" else "Sydney"
    return _ref(
        "Concrete Playground",
        "concrete_playground",
        "guide",
        f"Concrete Playground {city_lbl}",
        title,
        f"https://concreteplayground.com/{city}?s={urllib.parse.quote(name)}",
        quote=quote,
        year=2026,
    )


def _place_urls_sydney(name: str, address: str, lat: float, lng: float) -> dict[str, str]:
    dest = urllib.parse.quote(f"{name}, {address}", safe="")
    origin = urllib.parse.quote("ICC Sydney, 14 Darling Dr, Sydney NSW 2000", safe="")
    ig_q = f'site:instagram.com "{name}" Sydney'
    return {
        "google_maps": f"https://www.google.com/maps/search/?api=1&query={dest}",
        "directions_from_icc": f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={dest}&travelmode=walking",
        "directions_from_here": f"https://www.google.com/maps/dir/?api=1&destination={dest}&travelmode=walking",
        "apple_maps": f"https://maps.apple.com/?daddr={lat:.6f},{lng:.6f}&q={urllib.parse.quote(name)}",
        "tiktok_search": f"https://www.tiktok.com/search?q={urllib.parse.quote(f'{name} Sydney')}",
        "instagram_search": f"https://www.google.com/search?q={urllib.parse.quote(ig_q)}",
        "google_reviews": f"https://www.google.com/maps/search/?api=1&query={dest}",
    }


def _place_urls_melbourne(name: str, address: str, lat: float, lng: float) -> dict[str, str]:
    dest = urllib.parse.quote(f"{name}, {address}", safe="")
    origin = urllib.parse.quote("Flinders St Station, Flinders St, Melbourne VIC 3000", safe="")
    return {
        "google_maps": f"https://www.google.com/maps/search/?api=1&query={dest}",
        "directions_from_icc": f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={dest}&travelmode=walking",
        "directions_from_here": f"https://www.google.com/maps/dir/?api=1&destination={dest}&travelmode=walking",
        "apple_maps": f"https://maps.apple.com/?daddr={lat:.6f},{lng:.6f}&q={urllib.parse.quote(name)}",
        "tiktok_search": f"https://www.tiktok.com/search?q={urllib.parse.quote(f'{name} Melbourne')}",
        "google_reviews": f"https://www.google.com/maps/search/?api=1&query={dest}",
    }


NEW_SYDNEY_VENUES: list[dict[str, Any]] = []
NEW_SYDNEY_ENRICHED: dict[str, dict[str, Any]] = {}
NEW_MELBOURNE_VENUES: list[dict[str, Any]] = []
NEW_MELBOURNE_ENRICHED: dict[str, dict[str, Any]] = {}


SYDNEY_EDITORIAL_REFS: dict[str, list[dict[str, Any]]] = {
    "wine-bar-at-the-international": [
        _burger101(
            "The Grill at The International",
            10,
            "180g O'Connor beef patty with Australian cheddar, American cheese & cognac-flambeed onions on a potato milk bun.",
        ),
        _steak101(
            "The Grill at The International",
            33,
            "Martin Place wood-fired grill ranked No. 33 globally for beef provenance and aging.",
        ),
        _broadsheet(
            "The Grill at The International",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/grill-international",
            "sydney",
        ),
    ],
    "restaurant-hubert": [
        _burger101(
            "Hubert",
            16,
            "Subterranean French bistro burger with dry-aged beef & Gruyere on the bar menu.",
        ),
        _burgerdudes_review(
            "Hubert",
            "Burgerdudes · 4/5",
            "Hubert (Bar Pincer) — Burgerdudes Sydney Review",
            "https://www.burgerdudes.se/australia/sydney/hubert/",
            "Rated 4/5 by Burgerdudes for the Normandy Burger served during 5–6 PM happy hour on a sesame bun with thick-cut onions & pickles.",
        ),
        _broadsheet(
            "Hubert | French Restaurant | CBD",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/hubert",
            "sydney",
            "Swillhouse's underground French dining room, live jazz hall, and celebrated bar burger.",
        ),
        _timeout("Restaurant Hubert", "sydney", "Time Out Sydney Restaurant Hubert Review"),
        _gourmet_traveller("Restaurant Hubert", "Gourmet Traveller Dining Guide — Restaurant Hubert"),
    ],
    "the-gidley": [
        _burger101(
            "The Gidley",
            19,
            "Opulent subterranean steakhouse serving its cult double-patty prime-aged cheeseburger.",
        ),
        _burgerdudes_review(
            "The Gidley",
            "Burgerdudes · 4/5",
            "The Gidley — Burgerdudes Sydney Review",
            "https://www.burgerdudes.se/australia/sydney/the-gidley/",
            "Rated 4/5 by Burgerdudes for its tableside-assembled double-patty prime-aged cheeseburger with seared crust & rich egg yolk.",
        ),
        _steak101(
            "The Gidley",
            48,
            "Wood-panelled CBD steakhouse celebrated globally for rib eye cuts and hospitality.",
        ),
        _broadsheet(
            "The Gidley, An Opulent CBD Steakhouse",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
            "sydney",
        ),
        _concrete_playground("The Gidley", "sydney", "Concrete Playground Sydney — The Gidley"),
    ],
    "clam-bar": [
        _burger101(
            "Clam Bar",
            21,
            "NYC-inspired seafood grill and steakhouse whose bar cheeseburger cracked the global top 25.",
        ),
        _broadsheet(
            "Clam, A Seafood Grill and Steakhouse Inspired by NYC",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/clam-bar",
            "sydney",
        ),
    ],
    "belles-hot-chicken-barangaroo": [
        _broadsheet(
            "Belles Hot Chicken | Barangaroo | Broadsheet Sydney",
            "https://www.broadsheet.com.au/sydney/barangaroo/restaurants/belles-hot-chicken-barangaroo",
            "sydney",
            "Morgan McGlone's Nashville-style hot chicken & crispy chicken sandwiches at Barangaroo.",
        ),
        _timeout("Belles Hot Chicken", "sydney", "Time Out Sydney — Belles Hot Chicken Barangaroo"),
    ],
    "bettys-burgers-darling-quarter": [
        _concrete_playground("Betty's Burgers", "sydney", "Concrete Playground Sydney — Betty's Burgers Darling Quarter"),
        _urban_list("Betty's Burgers", "sydney", "Urban List Sydney — Betty's Burgers"),
    ],
    "saint-peter": [
        _ref(
            "The World's 50 Best Restaurants",
            "worlds_50_best",
            "ranking",
            "#50 World's 50 Best 2026",
            "Saint Peter — No. 50 on The World's 50 Best Restaurants 2026 & Best Restaurant in Oceania",
            WORLDS_50_BEST_RESTAURANTS_URL,
            quote="Josh and Julie Niland's fin-to-gill seafood flagship inside Paddington's Grand National Hotel.",
            rank=50,
            year=2026,
        ),
        _goodfood_hats("Saint Peter", 3, "sydney", "Saint Peter — 3 Hats & Restaurant of the Year (SMH Good Food Guide 2026)"),
        _broadsheet(
            "Saint Peter at the Grand National Hotel",
            "https://www.broadsheet.com.au/sydney/paddington/restaurants/saint-peter",
            "sydney",
        ),
        _gourmet_traveller("Saint Peter", "Gourmet Traveller Review — Saint Peter Paddington"),
    ],
    "firedoor": [
        _steak101(
            "Firedoor",
            11,
            "Lennox Hastie's open-fire kitchen cooking exclusively over wood and charcoal with 200-day dry-aged cuts.",
        ),
        _goodfood_hats("Firedoor", 2, "sydney"),
        _broadsheet(
            "Firedoor | Restaurant | Surry Hills",
            "https://www.broadsheet.com.au/sydney/surry-hills/restaurants/firedoor",
            "sydney",
        ),
        _timeout("Firedoor", "sydney", "Time Out Sydney — Firedoor"),
    ],
    "porteño": [
        _steak101(
            "Porteño",
            36,
            "Surry Hills Argentine wood-fire parilla institution ranked No. 36 in the world.",
        ),
        _broadsheet(
            "Porteño, a South American Diner and Wine Bar in Surry Hills",
            "https://www.broadsheet.com.au/sydney/surry-hills/restaurants/porteno",
            "sydney",
        ),
    ],
    "rockpool-bar-grill": [
        _steak101(
            "Rockpool Bar & Grill",
            38,
            "Benchmark Sydney Art Deco steakhouse with custom wood/charcoal grills and dry-aging rooms.",
        ),
        _goodfood_hats("Rockpool Bar & Grill", 2, "sydney"),
        _broadsheet(
            "Rockpool Bar & Grill",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/rockpool-bar-grill",
            "sydney",
        ),
    ],
    "bistecca": [
        _steak101(
            "Bistecca",
            97,
            "Subterranean Tuscan osteria dedicated to charcoal-grilled Bistecca alla Fiorentina.",
        ),
        _broadsheet(
            "Bistecca | Restaurant | CBD",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/bistecca",
            "sydney",
        ),
        _gourmet_traveller("Bistecca", "Gourmet Traveller — Bistecca Sydney"),
    ],
    "pellegrino-2000": [
        _goodfood_hats("Pellegrino 2000", 2, "sydney", "Pellegrino 2000 — Upgraded to 2 Hats in the 2026 SMH Good Food Guide"),
        _broadsheet(
            "Pellegrino 2000",
            "https://www.broadsheet.com.au/sydney/surry-hills/restaurants/pellegrino-2000",
            "sydney",
        ),
    ],
    "king-clarence": [
        _goodfood_hats("King Clarence", 2, "sydney"),
        _broadsheet(
            "King Clarence, the Bentley Group's East Asian Diner in the CBD",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/king-clarence",
            "sydney",
        ),
    ],
    "brasserie-1930": [
        _goodfood_hats("Brasserie 1930", 2, "sydney"),
        _broadsheet(
            "Brasserie 1930",
            "https://www.broadsheet.com.au/sydney/cbd/restaurants/brasserie-1930",
            "sydney",
        ),
    ],
    "bar-copains": [
        _goodfood_hats("Bar Copains", 1, "sydney"),
        _broadsheet(
            "Bar Copains, a Surry Hills Wine Bar by Two Top Sydney Chefs",
            "https://www.broadsheet.com.au/sydney/surry-hills/bars/bar-copains",
            "sydney",
        ),
    ],
    "porkfat-haymarket": [
        _goodfood_hats("Porkfat", 1, "sydney"),
        _broadsheet(
            "Porkfat | Haymarket",
            "https://www.broadsheet.com.au/sydney/haymarket/restaurants/porkfat",
            "sydney",
        ),
    ],
    "cho-cho-san": [
        _goodfood_hats("Cho Cho San", 1, "sydney"),
        _broadsheet(
            "Cho Cho San | Japanese Restaurant | Potts Point",
            "https://www.broadsheet.com.au/sydney/potts-point/restaurants/cho-cho-san",
            "sydney",
        ),
    ],
    "only-coffee-project": [
        _coffee100(
            "Only Coffee Project",
            "#2 APAC Coffee Shop",
            "Only Coffee Project — No. 2 on World's 100 Best Coffee Shops (Asia-Pacific)",
            "Minimalist purist espresso & filter bar in Crows Nest.",
            rank=2,
        ),
    ],
    "beta-coffee": [
        _coffee100(
            "Beta Coffee",
            "#6 APAC Coffee Shop",
            "Beta Coffee — No. 6 on World's 100 Best Coffee Shops (Asia-Pacific)",
            "Surry Hills specialty roastery & brew bar ranked top 10 in APAC.",
            rank=6,
        ),
    ],
    "tobys-estate-chippendale": [
        _coffee100(
            "Toby's Estate Chippendale",
            "#9 APAC · World #1 (2025)",
            "Toby's Estate Flagship — #9 APAC & former #1 World's Best Coffee Shop",
            "Chippendale flagship roastery & espresso bar.",
            rank=9,
        ),
    ],
    "ona-coffee-marrickville": [
        _coffee100(
            "ONA Coffee Marrickville",
            "#40 APAC Coffee Shop",
            "ONA Coffee — No. 40 on World's 100 Best Coffee Shops (Asia-Pacific)",
            "Award-winning Marrickville specialty coffee cellar door.",
            rank=40,
        ),
    ],
    "single-o": [
        _coffee100(
            "Single O",
            "#94 APAC Coffee Shop",
            "Single O — No. 94 on World's 100 Best Coffee Shops (Asia-Pacific)",
            "Surry Hills roastery flagship & pioneer of Australian specialty coffee.",
            rank=94,
        ),
        _broadsheet(
            "Single O — Broadsheet Sydney Coverage",
            "https://www.broadsheet.com.au/sydney/search?q=Single%20O",
            "sydney",
        ),
        _timeout("Single O", "sydney", "Time Out Sydney — Single O Surry Hills"),
    ],
    "the-apollo": [
        _broadsheet("The Apollo | Greek Restaurant | Potts Point", "https://www.broadsheet.com.au/sydney/potts-point/restaurants/apollo", "sydney"),
    ],
    "ho-jiak-haymarket": [
        _broadsheet("Ho Jiak Haymarket Is a Love Letter to Malaysian Home-Style Cooking", "https://www.broadsheet.com.au/sydney/haymarket/restaurants/ho-jiak-haymarket", "sydney"),
        _timeout("Ho Jiak Haymarket", "sydney", "Time Out Sydney — Ho Jiak Haymarket"),
    ],
    "cantina-ok": [
        _broadsheet("Cantina OK! | Bar | Sydney", "https://www.broadsheet.com.au/sydney/cbd/bars/cantina-ok", "sydney"),
        _timeout("Cantina OK!", "sydney", "Time Out Sydney — Cantina OK!"),
    ],
    "ramblin-rascal-tavern": [
        _broadsheet("Ramblin' Rascal Tavern | Bar | CBD", "https://www.broadsheet.com.au/sydney/cbd/bars/ramblin-rascal-tavern", "sydney"),
    ],
    "reuben-hills": [
        _broadsheet("Reuben Hills | Cafe & Roastery | Surry Hills", "https://www.broadsheet.com.au/sydney/surry-hills/cafes/reuben-hills", "sydney"),
    ],
    "paramount-coffee-project": [
        _broadsheet("Paramount Coffee Project | Cafe | Surry Hills", "https://www.broadsheet.com.au/sydney/surry-hills/cafes/paramount-coffee-project", "sydney"),
    ],
    "ragazzi-wine-pasta": [
        _broadsheet("Ragazzi | Italian Restaurant | Sydney", "https://www.broadsheet.com.au/sydney/cbd/restaurants/ragazzi", "sydney"),
    ],
    "bar-totti-s-cbd": [
        _broadsheet("Bar Totti's in the CBD", "https://www.broadsheet.com.au/sydney/cbd/restaurants/bar-tottis", "sydney"),
    ],
    "neptunes-grotto": [
        _broadsheet("Neptune's Grotto, the Clam Bar Team's Love Letter to Northern Italy", "https://www.broadsheet.com.au/sydney/cbd/restaurants/neptunes-grotto", "sydney"),
    ],
    "babas-place": [
        _broadsheet("Baba's Place Is a Celebration of Suburban Sydney", "https://www.broadsheet.com.au/sydney/marrickville/restaurants/babas-place", "sydney"),
    ],
    "humble-bakery": [
        _broadsheet("Humble Bakery | Surry Hills", "https://www.broadsheet.com.au/sydney/surry-hills/cafes/humble-bakery", "sydney"),
    ],
    "chat-thai-haymarket": [
        _broadsheet("Chat Thai Haymarket | Restaurant | Sydney", "https://www.broadsheet.com.au/sydney/haymarket/restaurants/chat-thai", "sydney"),
    ],
    "gumshara-ramen": [
        _broadsheet("Chinatown's Gumshara Is a Ramen Shop Like No Other", "https://www.broadsheet.com.au/sydney/haymarket/restaurants/gumshara-ramen", "sydney"),
    ],
    "shadow-baking": [
        _broadsheet("Why Darlinghurst's Shadow Baking Is A TikTok Sensation", "https://www.broadsheet.com.au/sydney/darlinghurst/cafes/shadow-baking", "sydney"),
    ],
    "lode-pies-pastries": [
        _broadsheet("Lode Pies and Pastries | Surry Hills", "https://www.broadsheet.com.au/sydney/surry-hills/cafes/lode-pies-and-pastries", "sydney"),
    ],
    "jimmys-falafel": [
        _broadsheet("Jimmy's Falafel | CBD", "https://www.broadsheet.com.au/sydney/cbd/restaurants/jimmys-falafel", "sydney"),
    ],
    "good-ways-deli": [
        _broadsheet("Good Ways Deli | Redfern", "https://www.broadsheet.com.au/sydney/redfern/cafes/good-ways-deli", "sydney"),
    ],
    "edition-roasters": [
        _broadsheet("Edition Coffee Roasters | Haymarket", "https://www.broadsheet.com.au/sydney/haymarket/cafes/edition-coffee-roasters", "sydney"),
    ],
    "lune-croissanterie": [
        _broadsheet("Lune Croissanterie | Sydney", "https://www.broadsheet.com.au/sydney/cbd/cafes/lune-croissanterie", "sydney"),
    ],
}


MELBOURNE_EDITORIAL_REFS: dict[str, list[dict[str, Any]]] = {
    "caretakers-cottage": [
        _ref(
            "The World's 50 Best Bars",
            "worlds_50_best",
            "ranking",
            "#45 World's 50 Best Bars 2026",
            "Caretaker's Cottage — No. 45 on The World's 50 Best Bars 2026 & Best Bar in Australasia",
            WORLDS_50_BEST_BARS_URL,
            quote="Tiny heritage bluestone cottage bar behind Wesley Place known for freezer martinis, Guinness & vinyl.",
            rank=45,
            year=2026,
        ),
        _broadsheet(
            "Caretaker's Cottage, One of the World's 50 Best Bars",
            "https://www.broadsheet.com.au/melbourne/city/bars/caretakers-cottage",
            "melbourne",
        ),
    ],
    "gimlet-cavendish-house": [
        _steak101(
            "Gimlet at Cavendish House",
            62,
            "Andrew McConnell's grand Flinders Lane dining room ranked No. 62 in the World's 101 Best Steak Restaurants 2026.",
        ),
        _goodfood_hats("Gimlet at Cavendish House", 2, "melbourne"),
        _broadsheet(
            "Gimlet, a Sharp Fine Diner With Euro Dishes and Old-World Charm",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/gimlet",
            "melbourne",
        ),
        _gourmet_traveller("Gimlet at Cavendish House", "Gourmet Traveller — Gimlet Melbourne"),
    ],
    "grill-americano": [
        _steak101(
            "Grill Americano",
            95,
            "Flinders Lane wood-fired Italian steakhouse ranked No. 95 in the World's 101 Best Steak Restaurants 2026.",
        ),
        _broadsheet(
            "Grill Americano, a Glamorous Italian-American Steakhouse in Melbourne",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/grill-americano",
            "melbourne",
        ),
    ],
    "rockpool-melbourne": [
        _broadsheet(
            "Rockpool Bar & Grill | Southbank",
            "https://www.broadsheet.com.au/melbourne/southbank/restaurants/rockpool-bar-and-grill",
            "melbourne",
        ),
    ],
    "embla-melbourne": [
        _goodfood_hats("Embla", 1, "melbourne"),
        _broadsheet(
            "Embla | Wine Bar | CBD",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/embla",
            "melbourne",
        ),
    ],
    "tipo-00": [
        _goodfood_hats("Tipo 00", 1, "melbourne"),
        _broadsheet(
            "Tipo 00 | Italian Restaurant",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/tipo-00",
            "melbourne",
        ),
    ],
    "cutler-and-co": [
        _goodfood_hats("Cutler & Co.", 2, "melbourne"),
        _broadsheet(
            "Cutler, Andrew McConnell's Flagship Fitzroy Diner",
            "https://www.broadsheet.com.au/melbourne/fitzroy/restaurants/cutler",
            "melbourne",
        ),
    ],
    "flower-drum": [
        _goodfood_hats("Flower Drum", 2, "melbourne"),
        _broadsheet(
            "Flower Drum | CBD",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/flower-drum",
            "melbourne",
        ),
    ],
    "lee-ho-fook": [
        _goodfood_hats("Lee Ho Fook", 2, "melbourne"),
        _broadsheet(
            "Lee Ho Fook, Victor Liong's Outstanding Chinese Restaurant in Melbourne",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/lee-ho-fook",
            "melbourne",
        ),
    ],
    "di-stasio-citta": [
        _goodfood_hats("Di Stasio Città", 2, "melbourne"),
        _broadsheet(
            "Di Stasio Citta | Italian Restaurant | CBD",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/di-stasio-citta",
            "melbourne",
        ),
    ],
    "di-stasio-carlton": [
        _goodfood_hats("Di Stasio Carlton", 1, "melbourne"),
        _broadsheet(
            "Cafe Di Stasio | Carlton",
            "https://www.broadsheet.com.au/melbourne/carlton/restaurants/cafe-di-stasio",
            "melbourne",
        ),
    ],
    "supernormal-melbourne": [
        _goodfood_hats("Supernormal", 1, "melbourne"),
        _broadsheet(
            "Supernormal | Flinders Lane",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/supernormal",
            "melbourne",
        ),
    ],
    "cumulus-inc": [
        _goodfood_hats("Cumulus Inc.", 1, "melbourne"),
        _broadsheet(
            "Cumulus Inc. | Flinders Lane",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/cumulus-inc",
            "melbourne",
        ),
    ],
    "sunda-melbourne": [
        _goodfood_hats("Sunda", 1, "melbourne"),
        _broadsheet(
            "Sunda, A CBD Diner Taking Cues From Indonesia, Malaysia and Singapore",
            "https://www.broadsheet.com.au/melbourne/city/restaurants/sunda",
            "melbourne",
        ),
    ],
    "bar-lourinha": [
        _goodfood_hats("Bar Lourinhã", 1, "melbourne"),
        _broadsheet(
            "Bar Lourinha | Bar | CBD",
            "https://www.broadsheet.com.au/melbourne/city/bars/bar-lourinha",
            "melbourne",
        ),
    ],
    "bar-liberty": [
        _goodfood_hats("Bar Liberty", 1, "melbourne"),
        _broadsheet(
            "Bar Liberty | Wine Bar | Fitzroy",
            "https://www.broadsheet.com.au/melbourne/fitzroy/bars/bar-liberty",
            "melbourne",
        ),
    ],
    "marion-wine-bar": [
        _goodfood_hats("Marion Wine Bar", 1, "melbourne"),
        _broadsheet(
            "Marion, a Sophisticated Fitzroy Wine Bar by Andrew McConnell",
            "https://www.broadsheet.com.au/melbourne/fitzroy/bars/marion",
            "melbourne",
        ),
    ],
    "proud-mary": [
        _coffee100(
            "Proud Mary",
            "#14 APAC Coffee Shop",
            "Proud Mary — No. 14 on World's 100 Best Coffee Shops (Asia-Pacific)",
            "Highest-ranking Melbourne cafe on the World's 100 Best Coffee Shops APAC list.",
            rank=14,
        ),
        _broadsheet(
            "Proud Mary — Broadsheet Melbourne Coverage",
            "https://www.broadsheet.com.au/melbourne/search?q=Proud%20Mary",
            "melbourne",
        ),
    ],
    "seven-seeds-carlton": [
        _coffee100(
            "Seven Seeds",
            "#65 APAC Coffee Shop",
            "Seven Seeds — No. 65 on World's 100 Best Coffee Shops (Asia-Pacific)",
            "Carlton specialty coffee pioneer.",
            rank=65,
        ),
        _broadsheet(
            "Seven Seeds | Cafe | Carlton",
            "https://www.broadsheet.com.au/melbourne/carlton/cafes/seven-seeds",
            "melbourne",
        ),
    ],
    "soi-38": [
        _broadsheet("Soi 38, a Beloved Thai Street Food Spot in Melbourne", "https://www.broadsheet.com.au/melbourne/city/restaurants/soi-38", "melbourne"),
    ],
    "patricia-coffee": [
        _broadsheet("Patricia | Cafe | CBD", "https://www.broadsheet.com.au/melbourne/city/cafes/patricia", "melbourne"),
    ],
    "lune-fitzroy": [
        _broadsheet("Lune Croissanterie | Bakery | Fitzroy", "https://www.broadsheet.com.au/melbourne/fitzroy/cafes/lune-croissanterie", "melbourne"),
    ],
    "hectors-deli": [
        _broadsheet("Hector's Deli | Sandwich Shop | Melbourne", "https://www.broadsheet.com.au/melbourne/south-melbourne/cafes/hectors-deli", "melbourne"),
    ],
    "easeys-collingwood": [
        _burgerdudes_review(
            "Easey's",
            "Burgerdudes Melbourne",
            "Easey's — Burgerdudes Melbourne Review",
            "https://www.burgerdudes.se/australia/melbourne/easeys/",
            "Reviewed by Burgerdudes for its double cheeseburger on a fluffy potato roll served inside vintage rooftop train carriages.",
        ),
        _timeout("Easey's", "melbourne", "Time Out Melbourne — Easey's Collingwood Rooftop Train Burgers"),
        _urban_list("Easey's", "melbourne", "Urban List Melbourne — Easey's Rooftop Train Burgers"),
    ],
    "maison-batard": [
        _broadsheet("Maison Batard, a Love-Letter to France by Chris Lucas", "https://www.broadsheet.com.au/melbourne/city/restaurants/maison-batard", "melbourne"),
    ],
    "bar-margaux": [
        _broadsheet("Bar Margaux | CBD", "https://www.broadsheet.com.au/melbourne/city/restaurants/bar-margaux", "melbourne"),
        _gourmet_traveller(
            "Bar Margaux",
            "Gourmet Traveller — Bar Margaux Melbourne",
            "Late-night subterranean French brasserie famed for its M.G.X. cheeseburger & martinis.",
        ),
    ],
    "juanita-peaches": [
        _broadsheet(
            "Juanita Peaches | Brunswick | Melbourne",
            "https://www.broadsheet.com.au/melbourne/collingwood/restaurants/juanita-peaches",
            "melbourne",
            "Cult Melbourne burger & fried-chicken institution from the Raph Rashid team.",
        ),
        _timeout("Juanita Peaches", "melbourne", "Time Out Melbourne — Juanita Peaches"),
        _urban_list("Juanita Peaches", "melbourne", "Urban List Melbourne — Juanita Peaches"),
    ],
    "leonards-house-of-love": [
        _timeout("Leonard's House of Love", "melbourne", "Time Out Melbourne — Leonard's House of Love"),
        _concrete_playground("Leonard's House of Love", "melbourne", "Concrete Playground Melbourne — Leonard's House of Love"),
        _urban_list("Leonard's House of Love", "melbourne", "Urban List Melbourne — Leonard's House of Love"),
    ],
    "smith-st-bistrot": [
        _broadsheet("Smith St Bistrot | Collingwood", "https://www.broadsheet.com.au/melbourne/collingwood/restaurants/smith-st-bistrot", "melbourne"),
    ],
    "kisume-melbourne": [
        _broadsheet("Kisume | Japanese Restaurant | Flinders Lane", "https://www.broadsheet.com.au/melbourne/city/restaurants/kisume", "melbourne"),
    ],
    "chin-chin-melbourne": [
        _broadsheet("Chin Chin | Flinders Lane", "https://www.broadsheet.com.au/melbourne/city/restaurants/chin-chin", "melbourne"),
    ],
    "smith-and-deli": [
        _broadsheet("Smith & Deli, a Pioneering Plant-Based Cafe in Collingwood", "https://www.broadsheet.com.au/melbourne/fitzroy/cafes/smith-deli", "melbourne"),
    ],
    "baker-bleu-cremorne": [
        _broadsheet("Baker Bleu Cremorne, the Cult Bread Shop's Biggest Spot Yet", "https://www.broadsheet.com.au/melbourne/cremorne/shops/baker-bleu-cremorne", "melbourne"),
    ],
    "nomad-melbourne": [
        _broadsheet("Nomad | Melbourne CBD", "https://www.broadsheet.com.au/melbourne/city/restaurants/nomad", "melbourne"),
    ],
    "market-lane-cbd": [
        _broadsheet("Market Lane Coffee | Melbourne", "https://www.broadsheet.com.au/melbourne/city/cafes/market-lane-coffee", "melbourne"),
    ],
    "auction-rooms": [
        _broadsheet("Auction Rooms | Cafe | North Melbourne", "https://www.broadsheet.com.au/melbourne/north-melbourne/cafes/auction-rooms", "melbourne"),
    ],
    "brother-baba-budan": [
        _broadsheet("Brother Baba Budan | Cafe | CBD", "https://www.broadsheet.com.au/melbourne/city/cafes/brother-baba-budan", "melbourne"),
    ],
    "siglo-bar": [
        _broadsheet("Siglo, a Charming European Rooftop and Cocktail Bar in Melbourne", "https://www.broadsheet.com.au/melbourne/city/bars/siglo", "melbourne"),
    ],
    "eau-de-vie-melbourne": [
        _broadsheet("Eau De Vie | Melbourne CBD", "https://www.broadsheet.com.au/melbourne/city/bars/eau-de-vie", "melbourne"),
    ],
}


def _merge_editorial_refs(existing: list[dict[str, Any]] | None, incoming: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for item in (incoming or []) + (existing or []):
        if not isinstance(item, dict):
            continue
        slug = str(item.get("slug") or "").strip()
        url = str(item.get("url") or "").strip()
        if not slug or not url:
            continue
        key = (slug, url)
        if key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def _apply_master(path: pathlib.Path, new_venues: list[dict[str, Any]]) -> int:
    data = json.loads(path.read_text(encoding="utf-8"))
    venues = data.get("venues") or []
    by_id = {v["id"]: v for v in venues if isinstance(v, dict) and v.get("id")}
    added = 0
    for nv in new_venues:
        if nv["id"] not in by_id:
            venues.append(nv)
            added += 1
    data["venues"] = venues
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    return added


def _apply_enriched(
    path: pathlib.Path,
    new_enriched: dict[str, dict[str, Any]],
    refs_map: dict[str, list[dict[str, Any]]],
) -> int:
    data = json.loads(path.read_text(encoding="utf-8"))
    venues_map = data.setdefault("venues", {})
    for vid, entry in new_enriched.items():
        cur = venues_map.setdefault(vid, {})
        for k, val in entry.items():
            if k not in cur or cur[k] in (None, [], {}):
                cur[k] = val
    updated = 0
    for vid, refs in refs_map.items():
        cur = venues_map.setdefault(vid, {})
        cur["editorial_refs"] = _merge_editorial_refs(cur.get("editorial_refs"), refs)
        updated += 1
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    return updated


def main() -> None:
    syd_added = _apply_master(DATA_DIR / "venues_master.json", NEW_SYDNEY_VENUES)
    mel_added = _apply_master(DATA_DIR / "melbourne_venues_master.json", NEW_MELBOURNE_VENUES)
    syd_refs = _apply_enriched(
        DATA_DIR / "enriched_media_and_events.json",
        NEW_SYDNEY_ENRICHED,
        SYDNEY_EDITORIAL_REFS,
    )
    mel_refs = _apply_enriched(
        DATA_DIR / "melbourne_enriched_media.json",
        NEW_MELBOURNE_ENRICHED,
        MELBOURNE_EDITORIAL_REFS,
    )
    print(
        f"Applied editorial refs: Sydney +{syd_added} venues, {syd_refs} refs; "
        f"Melbourne +{mel_added} venues, {mel_refs} refs."
    )


if __name__ == "__main__":
    main()
