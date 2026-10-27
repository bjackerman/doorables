"""Build app data for the collection tracker from the canonical magicdata master.

Reads : ../magicdata/doorables_master.csv
Writes: data/doorables_data.json           (app items, relative image paths)
        images/<base>.webp                 (display copies, max 800px)
Originals are NOT modified; magicdata/ stays canonical.
"""
import csv
import json
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
MASTER = ROOT / "magicdata" / "doorables_master.csv"
SRC_IMG = ROOT / "magicdata" / "images"
IMG = HERE / "images"
DATA = HERE / "data"
IMG.mkdir(exist_ok=True)
DATA.mkdir(exist_ok=True)

items = []
missing_thumb = []
with MASTER.open(encoding="utf-8", newline="") as fh:
    for r in csv.DictReader(fh):
        base = Path(r["image_file"]).stem if r["image_file"] else ""
        src = SRC_IMG / Path(r["image_relpath"]).name if base else None
        # Master image names are unique across series; reuse the stem for thumbnails.
        thumb_stem = Path(r["image_relpath"]).stem if base else ""
        dest = IMG / f"{thumb_stem}.webp" if base else None
        if base and src.exists() and not dest.exists():
            with Image.open(src) as im:
                im.thumbnail((800, 800))
                im.save(dest, "WEBP", quality=82)
        thumb = f"images/{thumb_stem}.webp" if (base and dest and dest.exists()) else ""
        if base and not thumb:
            missing_thumb.append(base)
        items.append({
            "id": r["figure_id"],
            "series": r["series"],
            "seriesSort": int(r["series_sort"]),
            "group": r["group"],
            "franchise": r["franchise"],
            "name": r["name"],
            "bag": r["bag_number"],
            "bagSort": int(r["bag_number_sort"]),
            "rarity": r["rarity"],
            "rarityRank": int(r["rarity_rank"]),
            "notes": r["notes"],
            "img": thumb,
        })

(DATA / "doorables_data.json").write_text(json.dumps(items, indent=1, ensure_ascii=False),
                                          encoding="utf-8")
print(f"items: {len(items)}")
print(f"thumbs on disk: {len(list(IMG.glob('*.webp')))}")
print(f"missing thumbs: {missing_thumb or 'none'}")
print("sample:", json.dumps(items[0], indent=1))