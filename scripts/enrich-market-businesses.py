"""Fetch public business pages for Maps discovery records. No images are downloaded."""
import concurrent.futures, datetime, html, ipaddress, json, re, socket, sys, urllib.parse, urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / "seed-data" / "professionals-materials"
EMAIL = re.compile(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}")
SKIP_HOSTS = ("indiamart.com", "justdial.com", "facebook.com", "instagram.com", "youtube.com", "asianpaints.com", "jaquar.com")
KEYWORDS = re.compile(r"product|service|catalog|contact|about|material", re.I)

def public_url(url):
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https") or parts.username or parts.password or not parts.hostname:
        raise ValueError("Not a public HTTP URL")
    if parts.port not in (None, 80, 443):
        raise ValueError("Unsupported port")
    for address in socket.getaddrinfo(parts.hostname, parts.port or 443, type=socket.SOCK_STREAM):
        if not ipaddress.ip_address(address[4][0]).is_global:
            raise ValueError("Non-public host")
    return url

class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        public_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)

class Page(HTMLParser):
    def __init__(self, url):
        super().__init__(convert_charrefs=True)
        self.url, self.parts, self.links, self.images, self.metadata = url, [], [], [], {}
        self.blocked, self.ld, self.scripts = [], None, []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("script", "style", "noscript", "svg"):
            self.blocked.append(tag)
            if tag == "script" and a.get("type", "").lower() == "application/ld+json":
                self.ld = []
        if tag == "a" and a.get("href"):
            self.links.append({"url": urllib.parse.urljoin(self.url, a["href"]), "title": a.get("title", "")})
        if tag == "img":
            src = a.get("data-src") or a.get("src")
            if src and not src.startswith("data:"):
                self.images.append({"url": urllib.parse.urljoin(self.url, src), "alt": a.get("alt", "")})
        if tag == "meta":
            self.metadata[a.get("property", a.get("name", ""))] = a.get("content", "")
        if tag in ("h1","h2","h3","h4","p","div","li","br","section"):
            self.parts.append("\n")
    def handle_endtag(self, tag):
        if tag in self.blocked:
            self.blocked.remove(tag)
            if tag == "script" and self.ld is not None:
                try:
                    self.scripts.append(json.loads("".join(self.ld)))
                except (ValueError, TypeError):
                    pass
                self.ld = None
    def handle_data(self, data):
        if self.ld is not None:
            self.ld.append(data)
        if not self.blocked:
            self.parts.append(data)

def fetch(url):
    public_url(url)
    req = urllib.request.Request(url, headers={"User-Agent": "PropertyPillarBusinessCatalogue/1.0 (public business data)"})
    with urllib.request.build_opener(Redirect()).open(req, timeout=16) as response:
        if "html" not in response.headers.get("Content-Type", ""):
            raise ValueError("Not an HTML page")
        url = response.geturl()
        data = response.read(2_000_000).decode(response.headers.get_content_charset() or "utf-8", errors="replace")
    page = Page(url)
    page.feed(data)
    text = "\n".join(re.sub(r"\s+", " ", line).strip() for line in "".join(page.parts).splitlines())
    text = re.sub(r"\n+", "\n", text).strip()
    return {"url": url, "text": text[:70000], "links": page.links[:800], "images": page.images[:100],
            "metadata": page.metadata, "structured": page.scripts}

def enrich(place):
    out = {"placeId": place.get("placeId"), "website": place.get("website"), "pages": [], "errors": []}
    url = place.get("website") or ""
    host = urllib.parse.urlsplit(url).hostname or ""
    if not url or any(host == h or host.endswith("." + h) for h in SKIP_HOSTS):
        return out
    queue, seen = [url], set()
    while queue and len(out["pages"]) + len(out["errors"]) < 4:
        current = queue.pop(0).split("#")[0]
        if current in seen:
            continue
        seen.add(current)
        try:
            page = fetch(current)
            out["pages"].append(page)
            candidates = [l["url"].split("#")[0] for l in page["links"]
                          if KEYWORDS.search(l["url"]) and urllib.parse.urlsplit(l["url"]).hostname == host
                          and not re.search(r"\.(pdf|jpg|png|webp|zip)(\?|$)", l["url"], re.I)]
            candidates.sort(key=lambda u: (0 if re.search("product|catalog|service", u, re.I) else 1, len(u)))
            queue.extend(u for u in dict.fromkeys(candidates) if u not in seen and u not in queue)
        except Exception as error:
            out["errors"].append({"url": current, "message": str(error)[:160]})
    return out

if __name__ == "__main__":
    source = json.loads((FOLDER / "maps-source.json").read_text(encoding="utf-8"))
    extras = FOLDER / "web-discovery.json"
    places = source["places"] + (json.loads(extras.read_text(encoding="utf-8"))["places"] if extras.exists() else [])
    unique = {}
    for place in places:
        if "new york" not in str(place).lower() and place.get("countryCode", "IN") == "IN":
            unique[place.get("placeId") or place["website"]] = place
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        for item in pool.map(enrich, unique.values()):
            results.append(item)
    report = {"capturedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(), "businesses": results}
    (FOLDER / "website-evidence.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"businesses": len(results), "websitesWithPages": sum(bool(r["pages"]) for r in results),
                      "pages": sum(len(r["pages"]) for r in results), "fetchErrors": sum(len(r["errors"]) for r in results)}))

