"""Series 12 (Disney Doorables) figure table scraper. Columns: Name Photo Group Bag# Rarity Franchise Notes."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "_lib"))
from doorables_scraper import run_scraper, cache_path

run_scraper(
    prefix="series12",
    title="Disney Doorables — Series 12",
    url="https://disney-doorables.fandom.com/wiki/Series_12",
    html_candidates=[cache_path("series12.html")],
    table_indexes=[0, 1],
    colmap={"Name": 0, "Photo": 1, "Group": 2, "Bag#": 3, "Rarity": 4, "Franchise": 5, "Notes": 6},
)