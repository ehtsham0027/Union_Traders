# Four Star goods and works Bill

Implements the user-provided Bill reference through the existing commercial PDF service, with selectable `four-star-v1` output preference for Bills. Only Four Star's active Bill layout key is activated; its preprinted paper and margins remain in place.

## Format and financial behavior

- Existing boxed Bill number/title/date and customer header.
- SUPPLY OF GOODS table: Sr.#, Qty, Detail of Items, Rate, Amount. Total Goods Value spans the description columns.
- EXECUTION OF WORKS table: Sr.#, Qty, Description of Works, Charges, Amount (latest user correction). Total Works Value follows. Row numbering restarts for each section.
- Compact right-aligned summary: Goods Value, GST on Goods (actual rate), Works Value, PST on Works (actual rate), GRAND TOTAL. Mixed rates are labeled accurately and empty sections show zero without inventing a rate.
- Both tables print authoritative before-tax amounts. Inclusive unit rates display before tax without altering saved tax or totals. Explicit section selection overrides legacy rate inference.
- No signature lines or blank-row padding. Long sections repeat their title/columns on continuation pages. Paper margins remain authoritative.
- Saved outputs read classifications from the pinned record revision and verify financial alignment with its print context. Drafts use reviewed normalized rows. No canonical financial records, saved print snapshots, numbering or historical originals are rewritten.

## Validation and deployment

New tests cover the reference totals on both papers, no signatures, immutable context, explicit section overrides, inclusive amounts, long-row continuation and inconsistent-input rejection. Isolated MySQL/API acceptance covers saved and draft Bills, original/history preservation, canonical data/numbering and unchanged other-firm settings. A rendered sample was visually inspected and fits one A4 page.

Release candidate overlays scoped files onto the previous verified Umer release, excluding unrelated workspace changes. Uses the established managed Hostinger archive workflow and a verified previous-code rollback. No dependency or schema migration.

Typecheck and frontend/backend builds passed. Fifteen layout/regression tests passed; the final quantity-order change additionally passed PDF-coordinate assertions on both paper modes and repeated MySQL/API acceptance. Archive SHA256: `f553f4431c039852840280b096650933feb6eae4163f0b3cce320685d366fcd3`; verified rollback SHA256: `5ac796347f929129d9d6da038d4a43163aeffefa40c1745bcb7f0e90a1b61b5f`. Six scoped source files, 567 packaged files. The Hostinger adapter, OCR and print contract remain unchanged. Evidence directory: `artifacts/four-star-split-deploy/`.


## Live result

Managed build `01a2d05a-fc72-7a7a-97ef-9a77a4882520` is active and all 567 deployed hashes match the release. API health/public assets/authentication checks passed. Four Star's Bills now use `four-star-v1` with preserved preprinted paper/margins; all other firm/settings values are identical. Deployed-service preview passed exact GST/PST totals and no signatures. The downloaded live PDF was checked with text coordinates: Qty is before Description of Works, and the synthetic preview fits one page. No transaction was saved.

Before activation the database SQL hash was unchanged. Activation changed only the firm settings row and one audit event (360 to 361); all other 53 tables, private config and 18 durable files were preserved. All 15 migrations applied, none pending. Final SQL digest: `cd77a593d6d9e95e35175f196f19afaf528ebe5fa1d461cd209febbc5f3df57e`. A private single-layout-key settings rollback and verified previous-code archive are available.
