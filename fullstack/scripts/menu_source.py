"""Review structured MenuItem data from a restaurant's permitted HTML or JSON feed."""

import argparse
from datetime import date
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen


class MenuPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.reading = False
        self.documents = []
        self.links = []
        self.anchor = None

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "script":
            self.reading = (values.get("type") or "").split(";")[0].strip().lower() == "application/ld+json"
        if tag == "a":
            self.anchor = (values.get("href") or "", [values.get("aria-label") or ""])

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor:
            href, label = self.anchor
            self.links.append((href, " ".join(label)))
            self.anchor = None
        if tag == "script":
            self.reading = False

    def handle_data(self, data):
        if self.anchor and not self.reading:
            self.anchor[1].append(data)
        if self.reading:
            try:
                self.documents.append(json.loads(data))
            except json.JSONDecodeError:
                pass


def many(value):
    return value if isinstance(value, list) else [value]


def dishes(node, modified=None):
    if isinstance(node, list):
        for child in node:
            yield from dishes(child, modified)
    if not isinstance(node, dict):
        return
    if isinstance(node.get("dateModified"), str):
        modified = node["dateModified"]
    if "MenuItem" in many(node.get("@type")) and isinstance(node.get("name"), str):
        item = {"name": node["name"].strip(), "sourceModified": modified}
        diets = [diet for diet in many(node.get("suitableForDiet")) if isinstance(diet, str)]
        if diets:
            item["sourceDietaryClaims"] = diets
        offers = many(node.get("offers"))
        if len(offers) == 1 and isinstance(offers[0], dict):
            offer = offers[0]
            price = str(offer.get("price"))
            if offer.get("priceCurrency") == "AUD" and re.fullmatch(r"\d{1,4}(?:\.\d{1,2})?", price):
                item["priceAUD"] = float(price)
        if item["name"]:
            yield item
    for child in node.values():
        yield from dishes(child, modified)


def structured_menus(node):
    if isinstance(node, list):
        for value in node:
            yield from structured_menus(value)
    elif isinstance(node, dict):
        for key, value in node.items():
            if key in ("hasMenu", "menu"):
                for item in many(value):
                    yield item.get("url") or item.get("@id") if isinstance(item, dict) else item
            yield from structured_menus(value)


def review(content, source):
    """List possible menus for manual follow-up. Never request discovered URLs."""
    page = MenuPage()
    if content.lstrip().startswith(("{", "[")):
        documents = json.loads(content)
    else:
        page.feed(content)
        documents = page.documents
    candidates = {}

    def add(raw, reason):
        if not isinstance(raw, str) or not raw.strip() or raw.startswith("#"):
            return
        try:
            link = urlparse(urljoin(source, raw.strip()))._replace(fragment="")
            if (link.scheme != "https" or not link.hostname or link.username is not None
                    or link.password is not None or link.query or "\\" in link.geturl()
                    or re.search(r"[\x00-\x20]", link.geturl())):
                return
            target = link.geturl()
            if target != source.split("#")[0]:
                candidates.setdefault(target, reason)
        except ValueError:
            return

    for url in structured_menus(documents):
        add(url, "Structured menu reference")
    for href, label in page.links:
        if re.search(r"\b(menus?|lunch|dinner|breakfast|à la carte)\b", label + " " + href.replace("_", " "), re.I):
            add(href, "Menu link")
    return list(dishes(documents)), [{"url": k, "reason": v} for k, v in candidates.items()]


def extract(content):
    return review(content, "")[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("venue", help="City and venue ID, e.g. sydney:restaurant-hubert")
    parser.add_argument("source", help="Official HTTPS menu URL")
    parser.add_argument("--file", type=Path, help="Use a saved copy instead of fetching")
    parser.add_argument("--permitted", required=True, action="store_true", help="Confirm permission to collect this menu")
    args = parser.parse_args()
    url = urlparse(args.source)
    if url.scheme != "https" or not url.hostname or url.username or url.password:
        parser.error("Provide a public HTTPS menu URL without credentials")
    source = args.source
    if args.file:
        content = args.file.read_text(encoding="utf-8-sig")
    else:
        with urlopen(args.source, timeout=15) as response:
            source = response.geturl()
            content = response.read(5_000_001)
            if len(content) > 5_000_000:
                parser.error("Source exceeds 5 MB")
            content = content.decode(response.headers.get_content_charset() or "utf-8-sig")
    items, candidates = review(content, source)
    if not items and not candidates:
        parser.error("No structured MenuItem records. Review the original manually.")
    print(json.dumps({"venue": args.venue, "url": args.source, "collected": date.today().isoformat(),
                      "requiresReview": True, "dishes": items, "menuCandidates": candidates},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
