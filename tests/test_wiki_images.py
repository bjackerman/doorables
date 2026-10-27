import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from scrape_wiki_images import unique_image_for


class WikiImageTests(unittest.TestCase):
    def test_academy_all_figures_have_attributed_images(self):
        catalog = json.loads((ROOT / "data" / "doorables_data.json").read_text(encoding="utf-8"))
        manifest = json.loads((ROOT / "data" / "wiki_images.json").read_text(encoding="utf-8"))
        figures = {item["id"] for item in catalog if item["series"] == "Academy: 1"}
        images = [entry for entry in manifest if entry["series"] == "Academy: 1"]
        self.assertEqual(len(figures), 44)
        self.assertEqual({entry["id"] for entry in images}, figures)
        for entry in images:
            self.assertEqual(entry["source_page"], "https://disney-doorables.fandom.com/wiki/Academy")
            self.assertTrue((ROOT / entry["image"]).is_file())

    def test_numeric_bags_match_but_conflicting_variants_do_not(self):
        item = {"name": "Baymax", "code": "3", "rarity": "Common"}
        row = {"name": "Baymax", "bag": "03", "rarity": "Common"}
        self.assertEqual(unique_image_for(item, [row]), row)
        self.assertIsNone(unique_image_for(dict(item, code="4"), [row]))
        self.assertIsNone(unique_image_for(dict(item, rarity="Exclusive"), [row]))

    def test_academy_aliases_do_not_apply_to_other_collections(self):
        item = {"series": "Academy: 1", "name": "Stitch", "code": "22", "rarity": "Rare"}
        row = {"name": "Stich", "bag": "22", "rarity": "Rare"}
        self.assertEqual(unique_image_for(item, [row]), row)
        self.assertIsNone(unique_image_for(dict(item, series="Main: 1"), [row]))
