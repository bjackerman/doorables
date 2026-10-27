# Repository Guidelines

## Build, Run, and Validate

Python dependencies are listed in [`requirements.txt`](../requirements.txt). There is no JavaScript package manager or configured linter.

- Serve the root catalog from the repository root with `python -m http.server 8000`, then open `http://localhost:8000`. The browser apps use `fetch()` and need an HTTP server; opening their HTML with `file://` will not load their JSON data.
- On Windows, run `.\collection-tracker\start.bat` to serve the collection tracker at `http://127.0.0.1:8517`.
- Install Python dependencies with `python -m pip install -r requirements.txt`.
- Run `python magicdata\build_master.py` to normalize the per-series CSVs into the master files in `magicdata\`. Run `python collection-tracker\build_app_data.py` afterward to generate the tracker's JSON and WebP thumbnails.
- Run a series scraper with `python series11\scrape_series11.py`, `python series12\scrape_series12.py`, `python series15\scrape_series15.py`, `python series16\scrape_series16.py`, or `python lets_go\scrape_letsgo.py`. Scrapers may fetch the source wiki and download images; they require the dependencies in `requirements.txt`.
- Apply crop rules with `python apply_crop_rules.py series6_main_rules.json`; Pillow is required.
- Run `python tools\validate_data.py`, `python -m unittest discover -s tests`, and `node --test tests\collection-transfer.test.js` for data and transfer checks.
- Run one Python test with `python -m unittest discover -s tests -p test_data_validation.py -k duplicate_ids_are_reported`; run one JavaScript test with `node --test --test-name-pattern="CSV export and parser" tests\collection-transfer.test.js`.
- Refresh verified root-catalog wiki images with `python tools\scrape_wiki_images.py`; use `--refresh` only when intentionally redownloading existing image files.

Data builders resolve paths relative to their own scripts. Scrapers use a shared temporary cache; set `DOORABLES_CACHE_DIR` to use saved HTML snapshots. The master builder preserves existing files in `magicdata\images\` and overwrites only generated names it needs.

## Architecture and Data Flow

- The root `index.html` / `app.js` is a static catalog and inventory UI. It reads `data/doorables_data.json`, prioritizes the verified direct wiki image manifest in `data/wiki_images.json`, then uses uniquely matched wiki-scraped images from `collection-tracker/data/doorables_data.json`; unmatched items show a placeholder. Do not use legacy `data/images.json` or root `images/` assets as display fallbacks. Inventory edits live in browser `localStorage`, not in the catalog JSON. The catalog schema and its invariants are documented in [`data/README.md`](../data/README.md).
- `collection-tracker\index.html` / `app.js` is a separate static tracker with its own UI, generated dataset at `collection-tracker\data\doorables_data.json`, and thumbnails under `collection-tracker\images\`. Its builder derives these from `magicdata\doorables_master.csv`. Its collection state is independently stored in browser `localStorage`; exports/imports are the way to move that state.
- The collection-tracker source pipeline is per-series scrapers → CSV/JSON/Markdown and downloaded images in each series folder → `magicdata\build_master.py` normalization → `collection-tracker\build_app_data.py` app data and thumbnails. `_lib\doorables_scraper.py` holds shared table, image, output, and cache-path helpers; some scrapers handle their series-specific table layouts directly.
- `cropper.html` / `cropper.js` is a standalone browser tool that exports crop-rule JSON. `apply_crop_rules.py` reads those rules and writes crops from checklist images. Image locations and roles are described in [`images/README.md`](../images/README.md).

## Data and UI Conventions

- Treat the two tracker datasets as separate schemas and pipelines. Root catalog IDs are normally `{series}::{name}`; same-name rarity variants append `::{rarity}`. Keep `series` and `group` aligned. Root collection state is keyed by the full ID.
- The collection tracker consumes normalized snake_case-style fields such as `figure_id`, `series_sort`, `bag_number_sort`, and `image_relpath`; its browser state is keyed by `figure_id`. Preserve those identifiers and precomputed sort fields when changing the master or builder because the UI relies on them for state continuity and ordering.
- Scraper outputs use source-oriented column names such as `Name`, `Group`, `Bag#`, and `image_name`; the master builder maps and normalizes these into the collection-tracker schema. Put shared scraper behavior in `_lib\doorables_scraper.py`, while keeping table-specific column mappings and exceptions with their scraper.
- Master normalization uses explicit alias maps and writes `magicdata\normalization_log.csv` so changes can be traced to source rows. Preserve that trace when adding normalization rules.
- The apps use separate catalogs and localStorage formats. `shared\collection-transfer.js` defines the versioned JSON/CSV interchange format; map cross-catalog records only by exact stable ID or a unique series/name with bag/code and rarity refinements. Report ambiguous or unmatched records instead of guessing.
- `IDEA.md` tracks unresolved collection-data decisions and follow-up product ideas; keep completed implementation tasks out of that backlog.
