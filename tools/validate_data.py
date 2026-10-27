"""Validate catalog and generated data paths without changing repository files."""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def safe_file(root: Path, relative: str) -> bool:
    if not relative:
        return False
    target = (root / Path(relative)).resolve()
    try:
        target.relative_to(root.resolve())
    except ValueError:
        return False
    return target.is_file()


def validate_catalog(records: list, root: Path) -> list[str]:
    errors = []
    if not isinstance(records, list):
        return ["data/doorables_data.json must contain a JSON array."]

    ids = set()
    uids = set()
    required = {"id", "series", "name", "rarity", "uid", "image", "group"}
    for index, item in enumerate(records):
        label = f"catalog record {index + 1}"
        if not isinstance(item, dict):
            errors.append(f"{label} must be an object.")
            continue
        missing = sorted(required - item.keys())
        if missing:
            errors.append(f"{label} is missing fields: {', '.join(missing)}.")
            continue

        item_id = item["id"]
        if item_id in ids:
            errors.append(f"Duplicate catalog id: {item_id}.")
        ids.add(item_id)
        base_id = f'{item["series"]}::{item["name"]}'
        if item_id != base_id and not item_id.startswith(base_id + "::"):
            errors.append(f"Catalog id does not match series/name: {item_id}.")
        if item_id != base_id and item_id.rsplit("::", 1)[-1] != item["rarity"]:
            errors.append(f"Variant ID suffix must match rarity: {item_id}.")

        uid = str(item["uid"])
        if uid in uids:
            errors.append(f"Duplicate catalog uid: {uid}.")
        uids.add(uid)
        image = item["image"]
        image_target = None
        if isinstance(image, str) and image.startswith("images/"):
            image_target = (root / "images", image[len("images/"):])
        elif isinstance(image, str) and image.startswith("crops/"):
            image_target = (root / "crops", image[len("crops/"):])
        elif (item.get("source_tracker_id") and isinstance(image, str) and
              image.startswith("collection-tracker/images/")):
            image_target = (root / "collection-tracker" / "images",
                            image[len("collection-tracker/images/"):])
        if image_target is None or not safe_file(*image_target):
            errors.append(f"Catalog image does not resolve beneath an approved image folder: {image!r}.")

    return errors


def validate_collected_series(catalog: list, root: Path) -> list[str]:
    from sync_collected_series import COLLECTIONS, sync_catalog

    tracker_path = root / "collection-tracker" / "data" / "doorables_data.json"
    try:
        tracker = json.loads(tracker_path.read_text(encoding="utf-8"))
        expected = sync_catalog(catalog, tracker)
    except (OSError, json.JSONDecodeError, ValueError) as error:
        return [f"Could not validate collected series: {error}"]
    if expected != catalog:
        return ["Collected series are out of date; run python tools\\sync_collected_series.py."]
    for _, (number, title, _) in COLLECTIONS.items():
        if not any(item.get("series") == f"Main: {number}" for item in catalog):
            return [f"Collected series is missing: {title}."]
    return []


def validate_image_index(entries: list, root: Path) -> list[str]:
    errors = []
    if not isinstance(entries, list):
        return ["data/images.json must contain a JSON array."]
    for entry in entries:
        if not isinstance(entry, str):
            errors.append(f"Image index entry must be a string: {entry!r}.")
            continue
        if "/" not in entry:
            asset_root, relative = root / "images", entry
        elif entry.startswith("images/"):
            asset_root, relative = root / "images", entry[len("images/"):]
        elif entry.startswith("crops/"):
            asset_root, relative = root / "crops", entry[len("crops/"):]
        else:
            asset_root, relative = root / "__invalid_image_index_root__", entry
        if not safe_file(asset_root, relative):
            errors.append(f"Image index path does not resolve: {entry}.")
    return errors


def validate_wiki_image_map(entries: list, catalog: list, root: Path) -> list[str]:
    errors = []
    if not isinstance(entries, list):
        return ["data/wiki_images.json must contain a JSON array."]

    catalog_by_id = {item.get("id"): item for item in catalog if isinstance(item, dict)}
    mapped_ids = set()
    for index, entry in enumerate(entries):
        label = f"wiki image entry {index + 1}"
        if not isinstance(entry, dict):
            errors.append(f"{label} must be an object.")
            continue
        required = {"id", "series", "name", "image", "source_page", "source_image"}
        missing = sorted(required - entry.keys())
        if missing:
            errors.append(f"{label} is missing fields: {', '.join(missing)}.")
            continue

        item_id = entry["id"]
        if item_id in mapped_ids:
            errors.append(f"Duplicate wiki image mapping: {item_id}.")
        mapped_ids.add(item_id)
        item = catalog_by_id.get(item_id)
        if item is None:
            errors.append(f"Wiki image references unknown catalog ID: {item_id}.")
        elif item.get("series") != entry["series"] or item.get("name") != entry["name"]:
            errors.append(f"Wiki image identity does not match catalog ID: {item_id}.")

        series_match = re.fullmatch(r"Main:\s*(\d+)", str(entry["series"]))
        page_match = re.fullmatch(
            r"https://disney-doorables\.fandom\.com/wiki/Series_(\d+)",
            str(entry["source_page"]),
        )
        academy_match = (
            entry["series"] == "Academy: 1" and
            entry["source_page"] == "https://disney-doorables.fandom.com/wiki/Academy"
        )
        if not academy_match and (
            not series_match or not page_match or series_match.group(1) != page_match.group(1)
        ):
            errors.append(f"Wiki source page does not match collection for {item_id}.")
        if not entry["source_image"]:
            errors.append(f"Wiki source image title is empty for {item_id}.")

        image = entry["image"]
        prefix = "wiki-images/main-series/"
        if (not isinstance(image, str) or not image.startswith(prefix) or
                not safe_file(root, image)):
            errors.append(f"Wiki image path does not resolve beneath {prefix}: {image!r}.")
    return errors


def validate_master_and_tracker(root: Path) -> list[str]:
    errors = []
    master_csv_path = root / "magicdata" / "doorables_master.csv"
    master_json_path = root / "magicdata" / "doorables_master.json"
    tracker_path = root / "collection-tracker" / "data" / "doorables_data.json"
    if not all(path.is_file() for path in (master_csv_path, master_json_path, tracker_path)):
        return ["Master CSV/JSON or collection-tracker data file is missing."]

    with master_csv_path.open(encoding="utf-8", newline="") as fh:
        master_csv = list(csv.DictReader(fh))
    master_json = json.loads(master_json_path.read_text(encoding="utf-8"))
    tracker = json.loads(tracker_path.read_text(encoding="utf-8"))
    if not isinstance(master_json, list) or not isinstance(tracker, list):
        return ["Master JSON and collection-tracker data must be arrays."]

    csv_by_id = {row.get("figure_id"): row for row in master_csv}
    json_by_id = {row.get("figure_id"): row for row in master_json}
    tracker_by_id = {row.get("id"): row for row in tracker}
    if len(csv_by_id) != len(master_csv):
        errors.append("Master CSV contains duplicate or empty figure_id values.")
    if len(json_by_id) != len(master_json):
        errors.append("Master JSON contains duplicate or empty figure_id values.")
    if len(tracker_by_id) != len(tracker):
        errors.append("Collection-tracker JSON contains duplicate or empty IDs.")
    if csv_by_id.keys() != json_by_id.keys():
        errors.append("Master CSV and JSON have different figure_id sets.")
    if csv_by_id.keys() != tracker_by_id.keys():
        errors.append("Normalized master and collection-tracker app data have different ID sets.")

    fields = (
        "series", "series_sort", "group", "franchise", "name", "bag_number",
        "bag_number_sort", "rarity", "rarity_rank", "notes", "image_file",
        "source_csv", "image_relpath",
    )
    for item_id, source in csv_by_id.items():
        master_json_row = json_by_id.get(item_id)
        app_row = tracker_by_id.get(item_id)
        if master_json_row is None or app_row is None:
            continue
        for field in fields:
            if str(source.get(field, "")) != str(master_json_row.get(field, "")):
                errors.append(f"Master CSV/JSON mismatch for {item_id}: {field}.")
                break
        app_fields = {
            "series": "series",
            "series_sort": "seriesSort",
            "group": "group",
            "franchise": "franchise",
            "name": "name",
            "bag_number": "bag",
            "bag_number_sort": "bagSort",
            "rarity": "rarity",
            "rarity_rank": "rarityRank",
            "notes": "notes",
        }
        for master_field, app_field in app_fields.items():
            if str(source.get(master_field, "")) != str(app_row.get(app_field, "")):
                errors.append(f"Tracker/master mismatch for {item_id}: {app_field}.")
                break
        image_relpath = source.get("image_relpath", "")
        if image_relpath and (
            not image_relpath.startswith("images/") or
            not safe_file(root / "magicdata" / "images", image_relpath[len("images/"):])
        ):
            errors.append(f"Master image does not resolve for {item_id}: {image_relpath}.")
        app_image = app_row.get("img", "")
        if app_image and (
            not app_image.startswith("images/") or
            not safe_file(root / "collection-tracker" / "images", app_image[len("images/"):])
        ):
            errors.append(f"Tracker thumbnail does not resolve for {item_id}: {app_image}.")
        source_csv = source.get("source_csv", "")
        source_path = Path(source_csv)
        if (not source_csv or source_path.is_absolute() or ".." in source_path.parts or
                not safe_file(root, source_csv)):
            errors.append(f"Master source_csv is not a repository-relative file for {item_id}: {source_csv!r}.")
    return errors


def validate_repository(root: Path = ROOT) -> list[str]:
    errors = []
    catalog_path = root / "data" / "doorables_data.json"
    image_index_path = root / "data" / "images.json"
    wiki_image_map_path = root / "data" / "wiki_images.json"
    catalog = []
    try:
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        errors.extend(validate_catalog(catalog, root))
        if isinstance(catalog, list):
            errors.extend(validate_collected_series(catalog, root))
    except (OSError, json.JSONDecodeError) as exc:
        errors.append(f"Could not read {catalog_path.relative_to(root)}: {exc}")
    try:
        image_index = json.loads(image_index_path.read_text(encoding="utf-8"))
        errors.extend(validate_image_index(image_index, root))
    except (OSError, json.JSONDecodeError) as exc:
        errors.append(f"Could not read {image_index_path.relative_to(root)}: {exc}")
    try:
        wiki_image_map = json.loads(wiki_image_map_path.read_text(encoding="utf-8"))
        errors.extend(validate_wiki_image_map(wiki_image_map, catalog, root))
    except (OSError, json.JSONDecodeError) as exc:
        errors.append(f"Could not read {wiki_image_map_path.relative_to(root)}: {exc}")
    errors.extend(validate_master_and_tracker(root))
    return errors


if __name__ == "__main__":
    issues = validate_repository()
    if issues:
        print("Data validation failed:")
        for issue in issues:
            print(f"- {issue}")
        sys.exit(1)
    print("Data validation passed.")
