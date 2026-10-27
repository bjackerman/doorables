"""Shared scraper for Disney Doorables fandom figure tables.

Handles: lazy-loaded images (data-src), WebP-served-as-png CDN responses,
chunked tables (same table split across multiple <table> elements),
repeated header rows, and filename collisions for repeated character names.
"""
import csv
import json
import os
import re
import tempfile
import time
import unicodedata
import urllib.request
from pathlib import Path

from bs4 import BeautifulSoup

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")

FIELDNAMES = ["Name", "Group", "Franchise", "Bag#", "Rarity", "Notes", "image_name"]


def cache_path(filename: str) -> Path:
    """Return a shared scraper cache path, overridable for offline snapshots."""
    cache_dir = Path(os.environ.get(
        "DOORABLES_CACHE_DIR",
        str(Path(tempfile.gettempdir()) / "doorables"),
    ))
    return cache_dir / filename


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def load_html(candidates: list[Path], url: str) -> str:
    for p in candidates:
        if p.exists():
            return p.read_text(encoding="utf-8")
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8")


def cell_text(cell) -> str:
    return unicodedata.normalize("NFKC", cell.get_text(" ", strip=True)).strip()


def image_info(cell) -> tuple[str, str]:
    """Return (url, alt) for the first img in a cell, resolving lazy-load."""
    img = cell.find("img")
    if img is None:
        return "", ""
    src = img.get("data-src") or img.get("src") or ""
    if src.startswith("data:"):
        src = img.get("data-src") or ""
    return src, (img.get("alt") or "").strip()


def full_res(url: str) -> str:
    return re.sub(r"/scale-to-width-down/\d+", "", url)


def download_image(url: str, dest: Path) -> bool:
    if dest.exists() and dest.stat().st_size > 0:
        return True
    try:
        req = urllib.request.Request(full_res(url), headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as out:
            out.write(r.read())
        time.sleep(0.15)
    except Exception:
        try:
            thumb = re.sub(r"/revision/latest$", "/revision/latest/scale-to-width-down/300", url)
            req = urllib.request.Request(thumb, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as out:
                out.write(r.read())
        except Exception as e:
            print(f"  ! download failed for {dest.name}: {e}")
            return False
    return dest.exists() and dest.stat().st_size > 0


def parse_tables(html_path: Path, table_indexes: list[int], colmap: dict[str, int],
                 series_label: str = "") -> list[dict]:
    """Parse chunked wikitable(s) into figure dicts per colmap.

    colmap maps logical fields to cell index; 'Photo' cell yields the image URL.
    """
    doc = BeautifulSoup(html_path.read_text(encoding="utf-8"), "html.parser")
    tables = doc.find_all("table", class_=re.compile(r"wikitable"))
    figures, seen = [], set()
    for ti in table_indexes:
        for tr in tables[ti].find_all("tr"):
            cells = tr.find_all(["td", "th"])
            if len(cells) <= max(colmap.values()):
                continue
            first = cell_text(cells[0])
            if first in ("Name", "Character", "Photo"):  # header rows
                continue
            def get(field):
                return cell_text(cells[colmap[field]]) if field in colmap else ""

            name = get("Name")
            if not name:
                continue
            key = (name, get("Group"), get("Bag#"), get("Rarity"))
            if key in seen:
                continue
            seen.add(key)
            url, alt = image_info(cells[colmap["Photo"]])
            notes = get("Notes")
            ncell = cells[colmap["Notes"]] if "Notes" in colmap else None
            if ncell is not None and ncell.find("img"):
                nalt = ncell.find("img").get("alt") or ""
                if nalt and nalt not in notes:
                    notes = (notes + f" [{nalt}]").strip()
            fig = {f: get(f) for f in FIELDNAMES if f not in ("image_name",)}
            fig["Notes"] = notes
            fig["_img_url"] = url
            fig["_img_alt"] = alt
            fig["_series"] = series_label
            figures.append(fig)
    return figures


def assign_filenames(figures: list[dict], img_dir: Path) -> None:
    """Give each figure images/<slug>.png; disambiguate repeats with Bag# then Group."""
    used: dict[str, tuple] = {}  # dest name -> figure identity
    for f in figures:
        base = slug(f["Name"])
        dest = base + ".png"
        ident = (f["Name"], f["Group"], f["Bag#"], f["Rarity"])
        if dest in used and used[dest] != ident:
            dest = slug(f"{f['Name']} {f['Bag#']}") + ".png"
            if dest in used and used[dest] != ident:
                dest = slug(f"{f['Name']} {f['Group']}") + ".png"
        used[dest] = ident
        f["_dest"] = img_dir / dest
        f["image_name"] = dest


def convert_to_true_png(img_dir: Path) -> list[str]:
    """Fandom serves WebP regardless of extension; re-encode so bytes match .png."""
    from PIL import Image
    bad = []
    for p in sorted(img_dir.glob("*.png")):
        img = Image.open(p)
        if img.mode not in ("RGBA", "RGB"):
            img = img.convert("RGBA")
        img.save(p, "PNG")
        if p.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
            bad.append(p.name)
    return bad


def emit(figures: list[dict], out_dir: Path, prefix: str, title: str, source: str,
         extra_cols: tuple[str, ...] = ()) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    cols = list(FIELDNAMES) + (list(extra_cols) if extra_cols else [])
    with open(out_dir / f"{prefix}.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(figures)

    lines = [f"# {title}", "", f"Source: [{source}]({source}) — {len(figures)} figures", "",
             "| Name | Group | Franchise | Bag# | Rarity | Notes | Image |",
             "|---|---|---|---|---|---|---|"]
    for f in figures:
        img = f"![{f['Name']}](images/{f['image_name']})" if f["image_name"] else ""
        lines.append(f"| {f['Name']} | {f['Group']} | {f['Franchise']} | {f['Bag#']} | "
                     f"{f['Rarity']} | {f['Notes']} | {img} |")
    (out_dir / f"{prefix}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    slim = [{k: v for k, v in f.items() if not k.startswith("_")} for f in figures]
    (out_dir / f"{prefix}.json").write_text(json.dumps(slim, indent=2, ensure_ascii=False),
                                            encoding="utf-8")


def run_scraper(prefix: str, title: str, url: str, html_candidates: list[Path],
                table_indexes: list[int], colmap: dict[str, int],
                series_label: str = "", extra_cols: tuple[str, ...] = ()) -> None:
    # Output goes next to the CALLER's script, not this library file.
    import inspect
    caller = Path(inspect.stack()[1].filename).resolve().parent
    here = caller
    img_dir = here / "images"
    img_dir.mkdir(exist_ok=True)

    html_path = html_candidates[0]
    if not html_path.exists():
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(load_html(html_candidates, url), encoding="utf-8")
    figures = parse_tables(html_path, table_indexes, colmap, series_label)
    assign_filenames(figures, img_dir)
    print(f"parsed {len(figures)} figures")

    for i, f in enumerate(figures, 1):
        url_img = f.pop("_img_url")
        f.pop("_img_alt", None)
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
    emit(figures, here, prefix, title, url, extra_cols)
    print(f"wrote {prefix}.csv / {prefix}.md / {prefix}.json")