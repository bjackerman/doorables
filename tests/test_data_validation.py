import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from validate_data import (
    validate_catalog,
    validate_image_index,
    validate_repository,
    validate_wiki_image_map,
)


ROOT = Path(__file__).resolve().parents[1]


class ValidateDataTests(unittest.TestCase):
    def test_repository_data_is_consistent(self):
        self.assertEqual(validate_repository(ROOT), [])

    def test_duplicate_ids_are_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "images").mkdir()
            (root / "images" / "one.jpg").write_bytes(b"image")
            row = {
                "id": "Series: 1::Figure",
                "series": "Series: 1",
                "name": "Figure",
                "rarity": "Common",
                "uid": "1",
                "image": "images/one.jpg",
                "group": "Series 1",
            }
            errors = validate_catalog([row, dict(row, uid="2")], root)
            self.assertTrue(any("Duplicate catalog id" in error for error in errors))

    def test_image_index_rejects_missing_paths(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            errors = validate_image_index(["missing.jpg"], root)
            self.assertEqual(len(errors), 1)
            self.assertIn("does not resolve", errors[0])

    def test_wiki_image_map_rejects_path_traversal(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            row = {
                "id": "Main: 1::Figure",
                "series": "Main: 1",
                "name": "Figure",
                "image": "wiki-images/main-series/../outside.png",
                "source_page": "https://disney-doorables.fandom.com/wiki/Series_1",
                "source_image": "Figure.png",
            }
            errors = validate_wiki_image_map([row], [row], root)
            self.assertTrue(any("does not resolve" in error for error in errors))

    def test_catalog_rejects_asset_path_traversal(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "data").mkdir()
            (root / "data" / "outside.jpg").write_bytes(b"not an asset")
            row = {
                "id": "Series: 1::Figure",
                "series": "Series: 1",
                "name": "Figure",
                "rarity": "Common",
                "uid": "1",
                "image": "images/../data/outside.jpg",
                "group": "Series 1",
            }
            errors = validate_catalog([row], root)
            self.assertTrue(any("does not resolve" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
