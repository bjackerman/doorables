"""Download verified figure photos from Disney Doorables main-series and Academy pages."""
import argparse
import hashlib
import json
import re
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "data" / "doorables_data.json"
OUTPUT = ROOT / "data" / "wiki_images.json"
IMAGE_DIR = ROOT / "wiki-images" / "main-series"
USER_AGENT = "DoorablesWikiImageScraper/1.0"
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
IMAGE_SIGNATURES = (
    b"\xff\xd8\xff",
    b"\x89PNG\r\n\x1a\n",
    b"GIF87a",
    b"GIF89a",
)


def normalized(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = value.encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]", "", value)


def fetch_page(page_title):
    params = urllib.parse.urlencode({
        "action": "parse",
        "page": page_title,
        "prop": "text",
        "format": "json",
    })
    request = urllib.request.Request(
        f"https://disney-doorables.fandom.com/api.php?{params}",
        headers={"User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        payload = json.load(response)
    if "error" in payload or "parse" not in payload:
        raise ValueError(f"Wiki API could not parse {page_title}: {payload.get('error')}")
    return BeautifulSoup(payload["parse"]["text"]["*"], "html.parser")


def page_image_rows(document):
    for table in document.select("table.wikitable"):
        table_rows = table.select("tr")
        if not table_rows:
            continue
        headers = [
            cell.get_text(" ", strip=True).lower()
            for cell in table_rows[0].find_all(["th", "td"], recursive=False)
        ]
        bag_index = next((i for i, value in enumerate(headers) if "bag" in value), None)
        rarity_index = next((i for i, value in enumerate(headers) if "rarity" in value), None)

        for row in table_rows[1:]:
            cells = row.find_all(["th", "td"], recursive=False)
            if not cells:
                continue
            name = cells[0].get_text(" ", strip=True)
            image = row.find("img", attrs={"data-src": True})
            if not name or not image:
                continue

            bag = cells[bag_index].get_text(" ", strip=True) if bag_index is not None and bag_index < len(cells) else ""
            rarity = cells[rarity_index].get_text(" ", strip=True) if rarity_index is not None and rarity_index < len(cells) else ""
            url = image.get("data-src", "")
            image_name = image.get("data-image-name", "")
            extension = Path(image_name).suffix.lower()
            if url.startswith("//"):
                url = f"https:{url}"
            url = re.sub(r"/scale-to-width-down/\d+", "", url)
            if extension not in ALLOWED_EXTENSIONS or not url.startswith("https://"):
                continue
            yield {
                "name": name,
                "bag": bag,
                "rarity": rarity,
                "source_image": image_name,
                "url": url,
                "extension": extension,
            }


def unique_image_for(item, candidates):
    item_name = normalized(item.get("name"))
    # Academy has two source spelling differences; keep catalog IDs unchanged.
    aliases = {"charlotta": "charlotte", "stitch": "stich"} if item.get("series") == "Academy: 1" else {}
    item_name = aliases.get(item_name, item_name)
    matches = [row for row in candidates if normalized(row["name"]) == item_name]
    if not matches:
        return None

    def bag_key(value):
        value = normalized(value)
        return str(int(value)) if value.isdigit() else value

    item_bag = bag_key(item.get("code"))
    item_rarity = normalized(item.get("rarity"))
    if item_bag:
        matches = [
            row for row in matches
            if not bag_key(row["bag"]) or bag_key(row["bag"]) == item_bag
        ]
    if item_rarity:
        matches = [
            row for row in matches
            if not normalized(row["rarity"]) or normalized(row["rarity"]) == item_rarity
        ]
    return matches[0] if len(matches) == 1 else None


def valid_image(data):
    if data.startswith(IMAGE_SIGNATURES):
        return True
    return data.startswith(b"RIFF") and data[8:12] == b"WEBP"


def download(url, destination, refresh):
    if destination.exists() and destination.stat().st_size and not refresh:
        data = destination.read_bytes()
        if valid_image(data):
            return
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read()
    if not valid_image(data):
        raise ValueError(f"Wiki returned non-image content for {destination.name}")

    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as temp_file:
            temp_file.write(data)
            temp_path = Path(temp_file.name)
        temp_path.replace(destination)
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="redownload existing images from the wiki",
    )
    parser.add_argument("--academy-only", action="store_true", help="update Academy without scraping other pages")
    args = parser.parse_args()

    items = json.loads(CATALOG.read_text(encoding="utf-8"))
    by_series = {}
    for item in items:
        match = re.fullmatch(r"Main:\s*(\d+)", item.get("series", ""))
        if match and 1 <= int(match.group(1)) <= 12:
            by_series.setdefault(int(match.group(1)), []).append(item)
    by_series["academy"] = [item for item in items if item.get("series") == "Academy: 1"]
    if args.academy_only:
        by_series = {"academy": by_series["academy"]}

    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    image_map = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else []
    image_map = {entry["id"]: entry for entry in image_map}
    failures = []
    downloaded = 0
    matched = 0

    for series_number, series_items in by_series.items():
        page_title = "Academy" if series_number == "academy" else f"Series {series_number}"
        try:
            document = fetch_page(page_title)
            candidates = list(page_image_rows(document))
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            failures.append(f"{page_title}: {error}")
            continue

        used_sources = set()
        for item in series_items:
            candidate = unique_image_for(item, candidates)
            if not candidate:
                continue
            if candidate["source_image"] in used_sources:
                continue

            identifier = hashlib.sha256(item["id"].encode("utf-8")).hexdigest()[:16]
            filename = f"series-{series_number}-{identifier}{candidate['extension']}"
            destination = IMAGE_DIR / filename
            relative_path = destination.relative_to(ROOT).as_posix()
            try:
                existed = destination.exists() and destination.stat().st_size > 0
                download(candidate["url"], destination, args.refresh)
            except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
                failures.append(f"{item['id']}: {error}")
                continue

            used_sources.add(candidate["source_image"])
            matched += 1
            downloaded += not existed or args.refresh
            image_map[item["id"]] = {
                "id": item["id"],
                "series": item["series"],
                "name": item["name"],
                "image": relative_path,
                "source_page": f"https://disney-doorables.fandom.com/wiki/{page_title.replace(' ', '_')}",
                "source_image": candidate["source_image"],
            }
            time.sleep(0.1)
        print(f"{page_title}: {len(candidates)} wiki figure rows")
        time.sleep(0.5)

    image_map = sorted(image_map.values(), key=lambda row: row["id"])
    OUTPUT.write_text(json.dumps(image_map, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"verified image mappings: {matched}")
    print(f"new/refreshed images: {downloaded}")
    print(f"manifest: {OUTPUT.relative_to(ROOT)}")
    if failures:
        print(f"failures: {len(failures)}", file=sys.stderr)
        for failure in failures:
            print(f"  {failure}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
