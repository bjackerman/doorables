import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from sync_collected_series import sync_catalog


class CollectedSeriesTests(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT / "data" / "doorables_data.json").read_text(encoding="utf-8"))
        self.tracker = json.loads(
            (ROOT / "collection-tracker" / "data" / "doorables_data.json").read_text(encoding="utf-8")
        )

    def test_sync_preserves_existing_records_and_is_repeatable(self):
        original = [item for item in self.catalog if not item.get("source_tracker_id")]
        result = sync_catalog(original, self.tracker)
        self.assertEqual(result[:len(original)], original)
        self.assertEqual(sync_catalog(result, self.tracker), result)
        self.assertEqual(len(result), len(original) + 80)
        self.assertEqual(len({item["id"] for item in result}), len(result))
        self.assertEqual(len({item["uid"] for item in result}), len(result))

    def test_both_collections_have_all_figures_images_and_attribution(self):
        for number, title, count in ((15, "In Full Bloom", 30), (16, "Ticket to Fun", 50)):
            rows = [item for item in self.catalog if item["series"] == f"Main: {number}"]
            self.assertEqual(len(rows), count)
            for row in rows:
                self.assertEqual(row["collection_title"], title)
                self.assertTrue((ROOT / row["image"]).is_file())
                self.assertIn(f"/wiki/Series_{number}_", row["source_page"])
                source = next(item for item in self.tracker if item["id"] == row["source_tracker_id"])
                self.assertEqual(row["name"], source["name"])
                self.assertEqual(row["code"], source["bag"])
                self.assertEqual(row["rarity"], source["rarity"])

    def test_sync_preserves_stored_defaults(self):
        row = next(item for item in self.catalog if item.get("source_tracker_id"))
        row.update(owned=True, quantity=3, wishlist=True, notes="keep this")
        result = sync_catalog(self.catalog, self.tracker)
        updated = next(item for item in result if item["id"] == row["id"])
        for field in ("id", "uid", "owned", "quantity", "wishlist", "notes"):
            self.assertEqual(updated[field], row[field])

    def test_identity_collision_fails_without_mutating_catalog(self):
        original = [item for item in self.catalog if not item.get("source_tracker_id")]
        collision = dict(next(item for item in self.catalog if item.get("source_tracker_id")))
        collision.pop("source_tracker_id")
        original.append(collision)
        before = json.dumps(original)
        with self.assertRaisesRegex(ValueError, "collision"):
            sync_catalog(original, self.tracker)
        self.assertEqual(json.dumps(original), before)


if __name__ == "__main__":
    unittest.main()
