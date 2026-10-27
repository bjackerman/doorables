"""Series 11 (Disney Doorables) figure table scraper. Columns: Photo Series(Group) Group(Franchise) Bag# Rarity Notes — name lives in the link text of the Series cell."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "_lib"))
from doorables_scraper import parse_tables, assign_filenames, convert_to_true_png, emit
from doorables_scraper import load_html, FIELDNAMES, slug, cache_path
import urllib.request

URL = "https://disney-doorables.fandom.com/wiki/Series_11"
html_candidates = [cache_path("series11.html")]
here = P(__file__).resolve().parent
img_dir = here / "images"
img_dir.mkdir(exist_ok=True)

html_path = html_candidates[0]
if not html_path.exists():
    html_path.parent.mkdir(parents=True, exist_ok=True)
    html_path.write_text(load_html(html_candidates, URL), encoding="utf-8")

# colmap per raw layout: cell0=Name(link text), cell1=Photo, cell2=Group, cell3=Bag#, cell4=Rarity, cell5=Notes
figures = parse_tables(html_path, [0, 1],
                       {"Name": 0, "Photo": 1, "Group": 2, "Bag#": 3, "Rarity": 4, "Notes": 5},
                       series_label="Series 11")

# S11 quirk: cell labeled 'Group' actually holds the FRANCHISE for normal rows
# ('Special Edition' for the 5 special rows), and there is no separate franchise column.
# Fill Franchise from Group, but blank it where Group is a rarity-ish label.
RARITY_LABELS = {"Special Edition", "Limited Edition", "Common", "Rare", "Ultra Rare"}
for f in figures:
    if f["Group"] in RARITY_LABELS:
        f["Franchise"] = ""
    else:
        f["Franchise"] = f["Group"]

assign_filenames(figures, img_dir)
print(f"parsed {len(figures)} figures")
from doorables_scraper import download_image, full_res
for i, f in enumerate(figures, 1):
    url_img = f.pop("_img_url"); f.pop("_img_alt", None)
    if url_img:
        ok = download_image(url_img, f["_dest"])
        f.pop("_dest", None)
        status = f"{f['image_name']} ({(img_dir / f['image_name']).stat().st_size // 1024} KB)" if ok else "MISSING"
    else:
        f.pop("_dest", None)
        status = "no image on page"
    print(f"  [{i:2d}] {f['Name']:<24s} -> {status}")

bad = convert_to_true_png(img_dir)
print("webp->png conversion issues:", bad or "none")
emit(figures, here, "series11", "Disney Doorables — Series 11 (Technicolor)", URL)
print("wrote series11.csv / series11.md / series11.json")