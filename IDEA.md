# Doorables project backlog

The project now has a root catalog, an independent series-based collection tracker, scraper/build tools, validated data outputs, and JSON/CSV collection transfer between the apps. This file tracks follow-up questions and ideas that remain after the current cleanup.

In Full Bloom (Series 15) and Ticket to Fun (Series 16) are included in the main catalog with all 80 wiki-sourced images, collection-name search/filtering, and safe transfer to/from the separate tracker. Sync with `python tools\sync_collected_series.py` after rebuilding tracker data.

## Data and asset follow-up

- Expand wiki-sourced image coverage beyond main Series 1–12 and the currently scraped tracker pages. The root manifest now contains 502 direct wiki image matches; unmatched entries intentionally show a placeholder. Use the [Disney Doorables Wiki page](https://disney-doorables.fandom.com/wiki/Disney_Doorables) as the index to individual collection pages, and keep unrelated images out of the app.
- Decide whether to remove the legacy `need` field from the root catalog and derive it solely from local collection state.
- Import the owner's actual inventory from a trusted source, if one exists; document which app/data format is authoritative for personal collection state.
- Identify the missing OCR extraction process that produced `data/doorables_codes.json`, then document a reproducible input-to-output workflow.
- Review the provenance of the loose root-level images and candidate checklist folders before moving or deleting any assets.
- Review cross-tracker import reports for unmatched figures and decide whether a curated mapping is useful. The current transfer intentionally skips unmatched or ambiguous identities.

## Product improvements

- Add browser-level smoke tests for collection import/export, localStorage persistence, and the code-finder/filter flows.
- Consider a data review UI for reporting missing images, questionable OCR rows, and figures that need manual source verification.
- Decide if closed exclusives and notes should be represented consistently in both tracker interfaces.

## Safety

Keep original checklist scans, downloaded source images, generated crops, and per-series source data intact unless their provenance and consumers are known. Validate references before any asset reorganization.
