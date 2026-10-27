# Image and checklist assets

Image files have different roles and are intentionally kept in separate locations:

- `images/` contains legacy root-catalog gallery files collected from web search. Their source has not been verified, and the app no longer displays them.
- `checklists/` contains source checklist scans and other full-sheet references.
- `crops/` contains multiple generations of per-figure crops, including `series6`, `series6_v2`, `series6_test`, `series10`, `technicolor`, and header variants. It also contains 49 files directly at its root. These sets are not interchangeable; the 210 `crops/...` paths in `data/images.json` currently resolve to files under this tree.
- `checklists_search/`, `checklists_review/`, and `checklist_new/` contain candidate, review, and newly collected checklist material. Review provenance and references before reorganizing.
- `wiki-images/main-series/` contains local copies of verified figure images scraped from Disney Doorables Wiki Series 1–12 pages. Their figure ID and source page/file attribution are recorded in `data/wiki_images.json`.
- The per-series `images/` directories contain scraper downloads. `magicdata/images/` contains normalized master images; `collection-tracker/images/` contains generated WebP thumbnails. The collection-tracker builder reads originals from `magicdata/images/` and writes thumbnails without modifying those originals.
- Several image files also remain loose in the repository root. Their source/role has not yet been classified; preserve them until that is known.

## Updating images

Academy has verified wiki photos for all 44 catalog figures. Refresh them with `python tools\scrape_wiki_images.py --academy-only`; source attribution is stored in `data/wiki_images.json` and existing series mappings are preserved.

The root app displays images from `wiki-images/main-series/` using the generated `data/wiki_images.json` manifest, then uses wiki-scraped images from `collection-tracker/data/doorables_data.json` and `collection-tracker/images/` matched conservatively by the shared cross-catalog identity rules. If no unique wiki-sourced match exists, it shows a placeholder rather than using a legacy gallery image. Run `python tools/scrape_wiki_images.py` to refresh Series 1–12; ambiguous or unmatched figures are intentionally skipped. The root catalog's old `image` fields and `data/images.json` index are retained for data history/validation but are not used to display images.

The separate collection tracker uses the generated `img` field in `collection-tracker/data/doorables_data.json`. Its source images are scraped from Disney Doorables Wiki pages, with the [Disney Doorables page](https://disney-doorables.fandom.com/wiki/Disney_Doorables) as the overview/reference source. Update the appropriate source dataset and run its builder; do not conflate the two schemas.

All 30 In Full Bloom (Series 15) and 50 Ticket to Fun (Series 16) images are available in both apps. The root catalog syncs figure metadata with `python tools\sync_collected_series.py` and reuses the tracker thumbnails without duplicating or replacing original assets.

The cropper produces rule JSON; `apply_crop_rules.py` applies it to a checklist scan and writes to the configured `crops/` folder. All image-index references were checked against their intended roots (bare names under `images/`, `crops/...` under `crops/`). Do not delete or move a crop merely because it is not referenced by the root catalog.
