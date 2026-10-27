"""Add wiki-backed Series 15 and 16 to the root catalog without changing old IDs."""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COLLECTIONS = {
    "Series 15": ("15", "In Full Bloom", "Series_15_In_Full_Bloom"),
    "Series 16": ("16", "Ticket to Fun", "Series_16_Ticket_to_Fun"),
}


def sync_catalog(catalog, tracker):
    result = [dict(item) for item in catalog]
    by_source = {
        item["source_tracker_id"]: index
        for index, item in enumerate(result) if item.get("source_tracker_id")
    }
    ids = {item["id"] for item in result}
    uids = {str(item["uid"]) for item in result}
    selected = [item for item in tracker if item["series"] in COLLECTIONS]
    source_ids = [item["id"] for item in selected]
    if len(set(source_ids)) != len(source_ids):
        raise ValueError("Duplicate tracker IDs in the collected series.")
    for series in COLLECTIONS:
        if not any(item["series"] == series for item in selected):
            raise ValueError(f"Missing collected series: {series}.")
    names = Counter((item["series"], item["name"]) for item in selected)

    for source in selected:
        number, title, page = COLLECTIONS[source["series"]]
        series = f"Main: {number}"
        item_id = f"{series}::{source['name']}"
        if names[(source["series"], source["name"])] > 1:
            item_id += f"::{source['rarity']}"
        uid = f"wiki:{source['id']}"
        existing_index = by_source.get(source["id"])
        existing = result[existing_index] if existing_index is not None else None
        if existing is not None:
            item_id, uid = existing["id"], existing["uid"]
        elif item_id in ids or uid in uids:
            raise ValueError(f"Catalog identity collision for {source['id']}.")

        row = {
            "id": item_id,
            "series": series,
            "name": source["name"],
            "rarity": source["rarity"],
            "primary": "Main",
            "secondary": number,
            "uid": uid,
            "code": source["bag"],
            "owned": False,
            "quantity": 0,
            "wishlist": False,
            "notes": "",
            "image": f"collection-tracker/{source['img']}" if source["img"] else "",
            "group": f"Main {number}",
            "need": True,
            "collection_title": title,
            "collection_group": source["group"],
            "franchise": source["franchise"],
            "source_notes": source["notes"],
            "source_tracker_id": source["id"],
            "source_page": f"https://disney-doorables.fandom.com/wiki/{page}",
        }
        if existing is None:
            ids.add(item_id)
            uids.add(uid)
            result.append(row)
        else:
            for field in ("owned", "quantity", "wishlist", "notes", "need"):
                row[field] = existing.get(field, row[field])
            result[existing_index] = row
    return result


def main():
    catalog_path = ROOT / "data" / "doorables_data.json"
    tracker_path = ROOT / "collection-tracker" / "data" / "doorables_data.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    tracker = json.loads(tracker_path.read_text(encoding="utf-8"))
    result = sync_catalog(catalog, tracker)
    for row in result:
        if row.get("source_tracker_id"):
            image = row["image"]
            if not image.startswith("collection-tracker/images/") or not (ROOT / image).is_file():
                raise ValueError(f"Missing wiki image for {row['id']}: {image!r}")
    catalog_path.write_text(
        json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8",
    )
    print(f"Root catalog: {len(result)} figures ({len(result) - len(catalog)} added)")
    for _, (number, title, _) in COLLECTIONS.items():
        count = sum(item["series"] == f"Main: {number}" for item in result)
        print(f"Series {number} - {title}: {count} figures")


if __name__ == "__main__":
    main()
