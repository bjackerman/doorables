# Doorables catalog and collection tools

This repository contains two independent static collection apps, a set of wiki scrapers and data builders, and a checklist crop/OCR asset workflow. Serve either app over HTTP; browser `fetch()` will not load its JSON data from a `file://` URL.

See [`IDEA.md`](IDEA.md) for the remaining data decisions and product ideas.

## Run the apps

From the repository root:

```powershell
python -m http.server 8000
```

Open `http://localhost:8000` for the root catalog. On Windows, `.\collection-tracker\start.bat` starts the separate collection tracker on `http://127.0.0.1:8517`.

Each app stores collection state in its own browser localStorage key. Use the JSON or CSV export/import controls to back up or transfer state. CSV files use `item_id,series,name,group,franchise,code,bag,rarity,owned,quantity,wishlist,closed,notes`. Cross-app transfer matches stable IDs first, then requires a unique series/name match and checks any supplied bag/code and rarity. Ambiguous or unmatched rows are reported and not guessed; importing does not clear target records absent from the import.

## Data pipelines

### Root catalog

- UI: `index.html`, `app.js`, `styles.css`
- Catalog: `data/doorables_data.json`
- Wiki image manifest: `data/wiki_images.json`
- Legacy image index (not displayed): `data/images.json`
- OCR/cell-oriented data: `data/doorables_codes.json`

See [`data/README.md`](data/README.md) for schema, IDs, and the distinction between this catalog and the other app's data.

The main catalog includes **Series 15 — In Full Bloom** (30 figures) and **Series 16 — Ticket to Fun** (50 figures), with wiki-sourced images for all 80 figures. Select either collection by name in the series/group filters or search for `In Full Bloom` or `Ticket to Fun`. Figures retain their subgroup, franchise, and bag codes.

To record most of a collection quickly, filter to that collection and click **Mark all filtered owned**. Only currently matching figures are updated; existing quantities above one, wishlist flags, and notes are preserved. Then click **Owned** on individual exceptions (such as Evil Queen) to unmark them and reset their quantity to zero. With **Need only** enabled, newly owned figures disappear from the results; clear that filter to see and unmark exceptions.

Figure cards appear directly below the filters. The **Collection overview** is collapsed by default; expand it to browse collection progress. Selecting a collection there applies its group filter and collapses the overview again.

Main-series filters, progress headings, cards, and code-finder results display readable collection labels: Series 1–9, Series 10 — Celebrate 100 Years, Series 11 — Technicolor, Series 12 — Pixel Perfect, Series 15 — In Full Bloom, and Series 16 — Ticket to Fun. Collection titles are searchable. Numbered-only labels follow the wiki where no collection subtitle is provided; underlying series values and saved IDs are unchanged.

Run `python tools\sync_collected_series.py` after rebuilding tracker data to sync these two collections into the root catalog. The sync preserves unrelated records, existing IDs, and collection defaults; it does not modify browser localStorage. State already recorded in the separate tracker can be moved using its JSON/CSV export and the main catalog's import.

### Collection tracker

Per-series scraped CSV/JSON/Markdown and downloaded images live alongside each scraper. The source data flows through:

1. Run a scraper such as `python series11\scrape_series11.py`. The five current scraper entry points are in `series11/`, `series12/`, `series15/`, `series16/`, and `lets_go/`.
2. Normalize the series CSVs with `python magicdata\build_master.py`.
3. Build app data and display thumbnails with `python collection-tracker\build_app_data.py`.

The normalized master is `magicdata/doorables_master.csv` and its JSON twin. `_lib/doorables_scraper.py` contains shared scraping and output helpers. Scrapers may contact the Disney Doorables Wiki and download images. For offline cached HTML, set `DOORABLES_CACHE_DIR` to a directory containing `series11.html`, `series12.html`, `series15.html`, `series16.html`, or `letsgo.html`.

To refresh the root catalog's verified figure images from Disney Doorables Wiki Series 1–12 pages, run `python tools\scrape_wiki_images.py`. This downloads only exact figure-name matches from the corresponding series page, uses bag number and rarity to disambiguate variants, writes images to `wiki-images\main-series\`, and records source page/file attribution in `data\wiki_images.json`. Ambiguous or unmatched figures are skipped; `--refresh` redownloads existing image files.

The scraper also covers Academy: all 44 catalog figures have wiki images. Run `python tools\scrape_wiki_images.py --academy-only` to update only Academy while preserving existing image mappings. Numeric bag codes ignore leading zeros; Academy's Charlotta/Charlotte and Stitch/Stich spelling differences use explicit aliases without changing catalog IDs.

### Checklist crops

`cropper.html`, `cropper.js`, and `cropper.css` export crop-rule JSON. `apply_crop_rules.py` reads the rule file and uses `checklists/` inputs to write to the configured `crops/` output directory. The repository does not include the OCR extraction step that generated `data/doorables_codes.json`. See [`images/README.md`](images/README.md) before changing image organization; preserve existing originals and review assets.

## Python dependencies and checks

Use Python 3.10 or newer and install dependencies with:

```powershell
python -m pip install -r requirements.txt
```

Run the local integrity checks from the repository root:

```powershell
python tools\validate_data.py
python -m unittest discover -s tests
node --test tests\collection-transfer.test.js
```

The Python validator is read-only. The transfer tests use Node.js 18+'s built-in test runner and require no npm packages. Scraping and data-building scripts write derived files; the master image builder no longer clears its image output directory during a rebuild.

The root catalog displays verified images scraped from Disney Doorables Wiki Series 1–12, then uniquely matched wiki images from the collection-tracker dataset; catalog items without an available verified match show a placeholder. Its legacy web-search image files are not displayed. The overview/source page is the [Disney Doorables Wiki](https://disney-doorables.fandom.com/wiki/Disney_Doorables).

## Organization notes

Keep the root static catalog at the repository root so it remains easy to host, and keep each series scraper beside the CSV/JSON/Markdown it produces. Shared browser-transfer code belongs in `shared/`; repository checks belong in `tools/`. Keep the catalog schema notes beside `data/` and image provenance notes beside the image assets. This gives shared source and operational docs a clear home without moving files whose relative paths are consumed by scripts or browser apps.

Dependency map for future changes:

- Root catalog: `index.html` → `app.js` → catalog JSON, `data/wiki_images.json` and `wiki-images/` plus uniquely matched wiki-scraped tracker JSON/images; common JSON/CSV transfer logic loads from `shared/`. Legacy `images/` and `crops/` catalog references are not displayed.
- Collection tracker: `collection-tracker/index.html` → `collection-tracker/app.js` → `collection-tracker/data/` and `collection-tracker/images/`; it loads transfer logic from `../shared/`.
- Scraper/master pipeline: each per-series scraper writes beside its series data and images → `magicdata/build_master.py` reads series CSVs/images and writes the normalized master → `collection-tracker/build_app_data.py` produces tracker data and thumbnails.
- Crop workflow: root `cropper.html` loads its adjacent CSS/JS and emits rules → `apply_crop_rules.py` reads checklist inputs and writes to `crops/`. Move these together only after updating generated-script instructions and rule paths.

Do not merge or rename `images/`, `checklists*/`, `crops/`, `data/`, `magicdata/`, or per-series data folders without updating and validating every consumer. Legacy root gallery images and review/search checklist folders need provenance review before any move.
