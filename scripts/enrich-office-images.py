"""Collect explicitly labelled office photos from existing publishers' own websites."""
import concurrent.futures
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]

class OfficePage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.images, self.links = [], []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a" and attrs.get("href"):
            self.links.append(attrs["href"])
        if tag == "img":
            src = attrs.get("data-src") or attrs.get("data-lazy-src") or attrs.get("src", "")
            label = " ".join([src, attrs.get("alt", ""), attrs.get("title", "")])
            if re.search(r"office|headquarters|reception|workplace", label, re.I) and not re.search(r"logo|icon|map|office-space|office-for-sale", label, re.I):
                self.images.append((src, attrs.get("alt", ""), attrs.get("title", "")))

def domain(url):
    return (urlsplit(url).hostname or "").lower().removeprefix("www.")

def read(url, site):
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=10) as response:
        if domain(response.url) != site or "html" not in response.headers.get("Content-Type", ""):
            raise ValueError("Unexpected page")
        page = OfficePage()
        page.feed(response.read(2000000).decode("utf-8", "replace"))
        return response.url, page

def collect(profile):
    images = []
    site = profile.get("website")
    if not site:
        return profile["id"], images
    try:
        root, page = read(site, domain(site))
        pages = [(root, page)]
        contacts = list(dict.fromkeys(urljoin(root, link) for link in page.links if re.search(r"/(?:contact|about)(?:-us)?/?(?:\.html?)?$", urlsplit(link).path, re.I)))
        for link in contacts[:2]:
            if domain(link) == domain(site):
                try:
                    pages.append(read(link, domain(site)))
                except Exception:
                    pass
        for source, page in pages:
            for src, alt, title in page.images:
                url = urljoin(source, src)
                if urlsplit(url).scheme in ("http", "https") and url not in [image["url"] for image in images]:
                    images.append({"url": url, "source": source, "alt": alt, "title": title})
    except Exception:
        pass
    return profile["id"], images[:8]

if __name__ == "__main__":
    registrations = json.loads((ROOT / "seed-data/registration.json").read_text("utf-8-sig"))
    profiles = [item["profile"] for item in registrations["registrations"] if item["profile"].get("website")]
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        results = dict(pool.map(collect, profiles))
    print(json.dumps({key: images for key, images in results.items() if images}))
