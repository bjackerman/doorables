"""Scrape the Series 16 'Ticket to Fun' figure table from disney-doorables.fandom.com.

Outputs (into this script's directory):
  - series16.csv      one row per figure (Name, Photo, Group, Franchise, Bag#, Rarity, Notes)
  - series16.md       markdown table mirroring the wiki
  - images/<slug>.<ext>  full-resolution figure image per figure
"""
import csv
import json
import re
import sys
import time
import unicodedata
import urllib.request
from pathlib import Path

from bs4 import BeautifulSoup

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "_lib"))
from doorables_scraper import cache_path

HTML_CANDIDATES = [cache_path("series16.html")]
URL = "https://disney-doorables.fandom.com/wiki/Series_16_Ticket_to_Fun"
IMG_DIR = HERE / "images"
IMG_DIR.mkdir(exist_ok=True)

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")


def load_html() -> str:
    for p in HTML_CANDIDATES:
        if p.exists():
            return p.read_text(encoding="utf-8")
    req = urllib.request.Request(URL, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8")


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def cell_text(cell) -> str:
    return unicodedata.normalize("NFKC", cell.get_text(" ", strip=True)).strip()


def image_url(cell) -> str | None:
    img = cell.find("img")
    if img is None:
        return None
    src = img.get("data-src") or img.get("src") or ""
    if src.startswith("data:"):  # lazy-load placeholder
        src = img.get("data-src") or ""
    return src or None


def full_res(url: str) -> str:
    # .../Ttf-alice.png/revision/latest/scale-to-width-down/167?cb=... -> keep original
    return re.sub(r"/scale-to-width-down/\d+", "", url)


def main() -> None:
    doc = BeautifulSoup(load_html(), "html.parser")
    tables = doc.find_all("table", class_=re.compile(r"wikitable"))
    figures, seen = [], set()

    for table in tables:
        for tr in table.find_all("tr"):
            cells = tr.find_all(["td", "th"])
            if len(cells) < 6:
                continue
            if cell_text(cells[0]) == "Name":  # repeated header rows
                continue
            name = cell_text(cells[0])
            if not name or name in seen:
                continue
            seen.add(name)
            figures.append({
                "Name": name,
                "Photo": image_url(cells[1]),
                "Group": cell_text(cells[2]),
                "Franchise": cell_text(cells[3]),
                "Bag#": cell_text(cells[4]).replace("Bag#", "").strip(),
                "Rarity": cell_text(cells[5]),
                "Notes": cell_text(cells[6]) if len(cells) > 6 else "",
                "image_name": "",
            })

    print(f"parsed {len(figures)} figures")
    for i, f in enumerate(figures, 1):
        url = f.pop("Photo")
        ext = ".png"
        if url:
            url = full_res(url)
            m = re.search(r"/([A-Za-z0-9._%+-]+\.(?:png|jpe?g|gif|webp))/revision", url)
            if m:
                ext = "." + m.group(1).rsplit(".", 1)[1].lower()
            dest = IMG_DIR / (slug(f["Name"]) + ext)
            if not dest.exists() or dest.stat().st_size == 0:
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as out:
                        out.write(r.read())
                    time.sleep(0.2)
                except Exception as e:  # keep thumb as fallback
                    print(f"  ! {f['Name']}: full-res failed ({e}); trying thumb")
                    thumb = re.sub(r"/revision/latest$", "/revision/latest/scale-to-width-down/300", url)
                    req = urllib.request.Request(thumb, headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as out:
                        out.write(r.read())
            if dest.exists() and dest.stat().st_size > 0:
                f["image_name"] = dest.name
                print(f"  [{i:2d}] {f['Name']:<20s} -> {dest.name} ({dest.stat().st_size//1024} KB)")
            else:
                print(f"  [{i:2d}] {f['Name']:<20s} -> MISSING")
        else:
            print(f"  [{i:2d}] {f['Name']:<20s} -> no image on page")

    # CSV
    with open(HERE / "series16.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["Name", "Group", "Franchise", "Bag#", "Rarity", "Notes", "image_name"])
        w.writeheader()
        w.writerows(figures)

    # Markdown
    lines = ["# Disney Doorables — Series 16: Ticket to Fun", "",
             f"Source: [{URL}]({URL}) — {len(figures)} figures", "",
             "| Name | Group | Franchise | Bag# | Rarity | Notes | Image |",
             "|---|---|---|---|---|---|---|"]
    for f in figures:
        img = f"![{f['Name']}](images/{f['image_name']})" if f["image_name"] else ""
        lines.append(f"| {f['Name']} | {f['Group']} | {f['Franchise']} | {f['Bag#']} | {f['Rarity']} | {f['Notes']} | {img} |")
    (HERE / "series16.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    with open(HERE / "series16.json", "w", encoding="utf-8") as fh:
        json.dump(figures, fh, indent=2, ensure_ascii=False)
    print("wrote series16.csv / series16.md / series16.json")


if __name__ == "__main__":
    main()