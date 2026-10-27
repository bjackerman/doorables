"""Normalize all scraped Disney Doorables series into one canonical dataset.

Input : ../{series16,series15,series12,series11,lets_go}/*.csv
Output: doorables_master.csv (+ .json, .md index, images/)
        normalization_log.csv (every changed value, row-traceable)
"""
import csv
import json
import re
import shutil
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "magicdata"
IMG = OUT / "images"
IMG.mkdir(parents=True, exist_ok=True)

SOURCES = [
    ("Series 16", ROOT / "series16/series16.csv"),
    ("Series 15", ROOT / "series15/series15.csv"),
    ("Series 12", ROOT / "series12/series12.csv"),
    ("Series 11", ROOT / "series11/series11.csv"),
]
LETS_GO = ROOT / "lets_go/letsgo.csv"

MASTER_FIELDS = ["figure_id", "series", "series_sort", "group", "franchise", "name",
                 "bag_number", "bag_number_sort", "rarity", "rarity_rank",
                 "notes", "image_file", "source_csv", "image_relpath"]

# ---------- alias maps (built from the 2026-09-13 scrape; every entry traceable) ----------
FRANCHISE_ALIAS = {
    "101 Dalmations": "101 Dalmatians",              # S11 typo (5 rows)
    "A Bug's Life": "A Bug's Life",                  # canonical (apostrophe)
    "The Aristocats": "Aristocats",                  # S16 'Aristocats' = 5x more common
    "The Frog Prince": "The Princess and the Frog",  # S12 Tiana; 8 vs 1 occurrences
    "The Princes and the Frog": "The Princess and the Frog",  # S11 typo
    "The Hunch Back of Notre Dame": "The Hunchback of Notre Dame",  # S12 group typo
}
RARITY_ALIAS = {
    "Ultra Rare >": "Ultra Rare",                    # S15(lets_go S1) Tinker Bell wiki typo
}
RARITY_RANK = {"Common": 1, "Rare": 2, "Ultra Rare": 3, "Special Edition": 4,
               "Limited Edition": 5, "Exclusive": 5}

GROUP_ALIAS = {
    # S16: single 'Enchanted Entertainment' vs 9 'Enchanted Entertainers'
    "Enchanted Entertainment": "Enchanted Entertainers",
    # S12: 'The Hunch Back of Notre Dame' (1) vs canonical 6
    "The Hunch Back of Notre Dame": "The Hunchback of Notre Dame",
    # S12: Tigger only; 7 '8-Bit' vs 1 '8-bit'
    "8-bit": "8-Bit",
    # S11: collection-name typos used as group labels
    "The Princes and the Frog": "The Princess and the Frog",
    "101 Dalmations": "101 Dalmatians",
    # Lets Go S2: apostrophe/space variants of the same getaways (S1 uses 'Lets Go ...')
    "Let's Go Cruise": "Lets Go Cruise",
    "Let's Go Explore": "Lets Go Explore",
    "Let's Go International Getaway": "Lets Go International Getaway",
    "Let's Go Dude Ranch": "Lets Go Dude Ranch",
    "Let's Go Round The World": "Lets Go Round The World",
    "Let's Go Around The World": "Lets Go Round The World",
}
NAME_ALIAS = {
    "Mickey mouse": "Mickey Mouse",                  # Lets Go S2
    "Winnie The Pooh": "Winnie the Pooh",            # Lets Go S2
    "TinkerBell": "Tinker Bell",                     # S15 spelling; all others spaced
    "Sully": "Sulley",                               # Lets Go S1; Monsters Inc. canonical
}

# ---------- helpers ----------
def norm_ws(s: str) -> str:
    return unicodedata.normalize("NFKC", s or "").strip()


def bag_sort(v: str):
    """Numeric sort key for bag numbers; EX stays sortable via (0,''), numbers (1,int)."""
    v = norm_ws(v)
    if not v or v.lower() == "bag":
        return (0, 0)
    if v == "??":
        return (0, 1)
    m = re.match(r"^(\d+)", v)
    return (1, int(m.group(1))) if m else (0, 2)


def log_change(log: list, row_id: str, field: str, old: str, new: str, rule: str) -> None:
    if old != new:
        log.append({"figure_id": row_id, "field": field, "original": old,
                    "normalized": new, "rule": rule})


# ---------- load ----------
figures, nlog = [], []
seen_ids = Counter()

def load_series(label: str, path: Path, series_sort: int, s2_split: bool = False):
    for r in csv.DictReader(open(path, encoding="utf-8")):
        fig = {k: norm_ws(r.get(k, "")) for k in
               ("Name", "Group", "Franchise", "Bag#", "Rarity", "Notes", "image_name")}
        fig["_series_raw"] = r.get("series", label) if s2_split else label
        fig["_source"] = path.relative_to(ROOT).as_posix()
        fig["_orig"] = dict(fig)
        figures.append(fig)

for label, path in SOURCES:
    load_series(label, path, 0)
for r in csv.DictReader(open(LETS_GO, encoding="utf-8")):
    fig = {k: norm_ws(r.get(k, "")) for k in
           ("Name", "Group", "Franchise", "Bag#", "Rarity", "Notes", "image_name")}
    fig["_series_raw"] = r["series"]
    fig["_source"] = LETS_GO.relative_to(ROOT).as_posix()
    fig["_orig"] = dict(fig)
    figures.append(fig)

print(f"loaded {len(figures)} rows")

# provisional ids during normalization (log traces use these)
prov_of = {}  # index -> provisional id

# ---------- normalize ----------
for idx, f in enumerate(figures):
    series_raw = f["_series_raw"]
    series = "Let's Go Series 2" if series_raw == "Lets Go S2" else (
             "Let's Go Series 1" if series_raw == "Lets Go S1" else series_raw)
    f["series"] = series
    f["series_sort"] = {"Series 11": 1, "Series 12": 2, "Series 15": 3, "Series 16": 4,
                        "Let's Go Series 1": 10, "Let's Go Series 2": 11}[series]

    fid_src = f"tmp{idx:03d}"
    prov_of[idx] = fid_src
    f["figure_id"] = fid_src
    rid = f["figure_id"]

    # name
    new = NAME_ALIAS.get(f["Name"], f["Name"])
    log_change(nlog, rid, "name", f["Name"], new, "name_alias")
    f["name"] = new

    # rarity
    new = RARITY_ALIAS.get(f["Rarity"], f["Rarity"])
    log_change(nlog, rid, "rarity", f["Rarity"], new, "rarity_alias")
    f["rarity"] = new
    f["rarity_rank"] = RARITY_RANK.get(new, 99)

    # group
    new = GROUP_ALIAS.get(f["Group"], f["Group"])
    log_change(nlog, rid, "group", f["Group"], new, "group_alias")
    f["group"] = new

    # franchise (alias + fill-from-group ONLY for Series 11, where the wiki's
    # single column carries the franchise for non-special rows).
    # Let's Go rows keep franchise blank: the getaway is a theme, not a franchise,
    # and the wiki provides no movie name there.
    old = f["Franchise"]
    new = FRANCHISE_ALIAS.get(old, old)
    rule = "franchise_alias"
    if not new and series == "Series 11" and f["group"] and f["group"] not in RARITY_RANK:
        new = GROUP_ALIAS.get(f["group"], f["group"])
        rule = "franchise_fill_from_group"
    log_change(nlog, rid, "franchise", old, new, rule)
    f["franchise"] = new

    # bag number: drop bare 'Bag', keep digits/EX/?? as-is
    old = f["Bag#"]
    new = "" if old.lower() == "bag" else old
    log_change(nlog, rid, "bag_number", old, new, "drop_bare_bag_placeholder")
    f["bag_number"] = new
    f["bag_number_sort"] = bag_sort(new)[1] if bag_sort(new)[0] == 1 else -1

    f["notes"] = f["Notes"]
    f["image_file"] = f["image_name"]
    f["source_csv"] = f["_source"]
    f["image_relpath"] = f"images/{f['image_name']}" if f["image_name"] else ""

# ---------- final ids from NORMALIZED values, then re-key the log ----------
final_of = {}
for idx, f in enumerate(figures):
    fid = f"{f['series']}|{f['name']}|{f['group']}|{f['bag_number']}|{f['rarity']}"
    seen_ids[fid] += 1
    final_of[prov_of[idx]] = (fid if seen_ids[fid] == 1 else f"{fid}#{seen_ids[fid]}")
for f in figures:
    f["figure_id"] = final_of[f["figure_id"]]
for e in nlog:
    e["figure_id"] = final_of.get(e["figure_id"], e["figure_id"])

# ---------- group-level franchise fallback for Let's Go ----------
# getaways map to franchises only where unambiguous; unknown -> blank (not invented)
LG_FRANCHISE = {}  # intentionally empty: getaway -> franchise is NOT 1:1 (documented)

# ---------- copy images (idempotent; dedupe identical files by hash) ----------
import hashlib
import shutil

IMG.mkdir(parents=True, exist_ok=True)

# names used by more than one series need a series prefix to coexist
name_series = {}
for f in figures:
    if f["image_file"]:
        name_series.setdefault(f["image_file"], set()).add(f["series"])
COLLIDING = {n for n, ss in name_series.items() if len(ss) > 1}

hash_map: dict[str, str] = {}   # sha256 -> dest file name
copied, deduped = 0, 0
for f in sorted(figures, key=lambda x: x["figure_id"]):
    src = ROOT / Path(f["_source"]).parent / "images" / f["image_file"]
    if not f["image_file"] or not src.exists():
        f["image_relpath"] = ""
        continue
    h = hashlib.sha256(src.read_bytes()).hexdigest()
    if h in hash_map:                      # identical bytes already stored
        f["image_relpath"] = f"images/{hash_map[h]}"
        deduped += 1
        continue
    series_slug = f["series"].lower().replace(" ", "_").replace("'", "")
    dest_name = f"{series_slug}_{f['image_file']}" if f["image_file"] in COLLIDING else f["image_file"]
    shutil.copy2(src, IMG / dest_name)
    hash_map[h] = dest_name
    f["image_relpath"] = f"images/{dest_name}"
    copied += 1

# ---------- write master CSV ----------
OUT.mkdir(exist_ok=True)
with open(OUT / "doorables_master.csv", "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=MASTER_FIELDS, extrasaction="ignore")
    w.writeheader()
    for f in sorted(figures, key=lambda x: (x["series_sort"], x["group"], x["bag_number_sort"], x["name"])):
        w.writerow({k: f[k] for k in MASTER_FIELDS})

# JSON twin
out_rows = [{k: f[k] for k in MASTER_FIELDS} for f in
            sorted(figures, key=lambda x: (x["series_sort"], x["group"], x["bag_number_sort"], x["name"]))]
(OUT / "doorables_master.json").write_text(json.dumps(out_rows, indent=2, ensure_ascii=False), encoding="utf-8")

# normalization log
with open(OUT / "normalization_log.csv", "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=["figure_id", "field", "original", "normalized", "rule"])
    w.writeheader()
    w.writerows(nlog)

# markdown index
lines = ["# Disney Doorables — Master Dataset (normalized)", "",
         f"{len(out_rows)} figures across 6 series (Series 11, 12, 15, 16, Let's Go 1 & 2). "
         f"Canonical fields; every changed value is traceable in normalization_log.csv.", "",
         "| series | name | group | franchise | bag | rarity | notes | image |",
         "|---|---|---|---|---|---|---|---|"]
for f in sorted(figures, key=lambda x: (x["series_sort"], x["group"], x["bag_number_sort"], x["name"])):
    img = f"![{f['name']}](images/{Path(f['image_relpath']).name})" if f["image_relpath"] else ""
    lines.append(f"| {f['series']} | {f['name']} | {f['group']} | {f['franchise']} | "
                 f"{f['bag_number']} | {f['rarity']} | {f['notes']} | {img} |")
(OUT / "doorables_master.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

print(f"master csv: {len(out_rows)} rows")
print(f"normalization changes logged: {len(nlog)}")
print(f"images: {copied} copied, {deduped} deduped (identical bytes)")
print(f"distinct images: {len(hash_map)}")