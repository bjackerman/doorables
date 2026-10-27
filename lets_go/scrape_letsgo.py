"""Let's Go (Disney Doorables) scraper: Series 1 getaways (tables 3+4) and Series 2 (tables 6+7)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "_lib"))
from doorables_scraper import (parse_tables, assign_filenames, convert_to_true_png,
                               emit, load_html, download_image, cache_path)
import urllib.request

URL = "https://disney-doorables.fandom.com/wiki/Lets_Go"
html_candidates = [cache_path("letsgo.html")]
here = Path(__file__).resolve().parent
img_dir = here / "images"
img_dir.mkdir(exist_ok=True)

html_path = html_candidates[0]
if not html_path.exists():
    html_path.parent.mkdir(parents=True, exist_ok=True)
    html_path.write_text(load_html(html_candidates, URL), encoding="utf-8")

# Series 1: Name Photo Group Bag# Rarity Notes (Group = getaway; no franchise column)
s1 = parse_tables(html_path, [3, 4],
                  {"Name": 0, "Photo": 1, "Group": 2, "Bag#": 3, "Rarity": 4, "Notes": 5},
                  series_label="Lets Go S1")
for f in s1:
    f["Franchise"] = ""

# Series 2: Character Photo Debut Bag# Rarity Notes (Debut = sub-series/getaway; no franchise)
s2 = parse_tables(html_path, [6, 7],
                  {"Name": 0, "Photo": 1, "Group": 2, "Bag#": 3, "Rarity": 4, "Notes": 5},
                  series_label="Lets Go S2")
for f in s2:
    f["Franchise"] = ""

figures = s1 + s2
for f in figures:
    f["series"] = f.pop("_series")
assign_filenames(figures, img_dir)
print(f"parsed {len(s1)} S1 + {len(s2)} S2 = {len(figures)} figures")
for i, f in enumerate(figures, 1):
    url_img = f.pop("_img_url"); f.pop("_img_alt", None)
    if url_img:
        ok = download_image(url_img, f["_dest"])
        f.pop("_dest", None)
        status = f"{f['image_name']} ({(img_dir / f['image_name']).stat().st_size // 1024} KB)" if ok else "MISSING"
    else:
        f.pop("_dest", None)
        status = "no image on page"
    print(f"  [{i:2d}] [{f['series']}] {f['Name']:<24s} -> {status}")

bad = convert_to_true_png(img_dir)
print("webp->png conversion issues:", bad or "none")
emit(figures, here, "letsgo", "Disney Doorables — Let's Go (Series 1 + 2)", URL,
     extra_cols=("series",))
print("wrote letsgo.csv / letsgo.md / letsgo.json")