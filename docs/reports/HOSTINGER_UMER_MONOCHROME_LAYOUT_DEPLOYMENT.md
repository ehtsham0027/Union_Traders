# Umer monochrome layout implementation and live deployment

31-12-2026. **DEPLOYED / ACTIVE / VERIFIED** at https://firms.mzpospro.com, account u963318110.

## Result

Umer Traders & General Order Suppliers (FIR-000002) now uses `umer-v1` for Bill, Invoice and Delivery Challan. Current paper choice remains **preprinted** for all three; the same layout supports plain paper.

- Centered bold BILL / SALE INVOICE / DELIVERY CHALLAN title.
- Bordered number-label/value/date-label/value row, followed by Customer Name and customer-value cells.
- Bill columns: Sr.#, Detail of Items, Rate, Qty, Amount (PKR).
- Bill and Invoice totals: three horizontal boxes, label above amount: Subtotal, actual GST/tax category label, Grand Total. No tax rate is invented or hardcoded; mixed and unknown rates retain their correct labels.
- Invoice retains its linked canonical Bill tax-summary columns; DC retains item/quantity columns and PO/date narrative, with all financial values suppressed.
- Black text and black borders, white paper, no filled background paths/cells. Plain paper keeps the firm header; preprinted omits it.
- Umer's shared minimum **12 data rows ? 7 mm** preserved for all three documents, with empty bordered slots. Extra items remain; wrapped content can expand/paginate. Summary/header rows are additional.
- A.K./Four Star layouts, row profiles, paper choices and margins unchanged. Quotations and retained original/exact-history PDF appearances unchanged.

Settings > Document templates > Configure firm: Umer > document format now shows **Umer monochrome layout (boxed details and horizontal totals)**. Editor previews identify the correct layout/paper.

## Release

Managed Node 22 / Express build `01a2ccc6-c635-776c-b476-a37870660385`, state `completed`. Entry `server/hostinger.cjs`. Supported Hostinger archive/TUS deployment; compiled frontend/backend included. No manual migration or manual process restart.

Release: `artifacts/releases/hostinger-umer-layout-20261231/Union_Traders_Umer_Layout_2026-12-31.zip`

SHA-256: `9be598a2b5ca70b162f62692d02b26e3ea2b77ddbb0bee1a557111ccea7087f8`. 3679150 bytes, 549 manifest files. Uploaded archive SHA and all deployed file hashes verified.

Rollback ZIP: `artifacts/releases/hostinger-firm-rows-20261231/Union_Traders_Firm_Rows_2026-12-31.zip`

SHA-256: `71fa033c712d85e87c66288553b643c1f7f682d13bdf8dc6b36482e1f055d1d6`. Uploaded and verified; managed build source options in `artifacts/umer-layout-deploy/source-options-rollback.json`. If acceptance later requires rollback, first use the private operator's rollback mode to restore only Umer's three documentLayout preferences, then deploy this previous code ZIP through Hostinger's managed build mechanism. No database reset or private-file restoration.

## Source scope

Only these sources were overlaid onto the preceding verified release:

- server/src/shared/commercial-grid.ts: explicit Umer rendering option.
- server/src/services/commercial-grid-print.service.ts: saved preference routing/metadata.
- server/src/services/commercial-grid-pdf.service.ts: measured monochrome metadata, revised Bill columns, three horizontal totals, page handling.
- server/src/routes/settings.routes.ts: validates umer-v1.
- src/components/PrintPaperControls.tsx: format selector.
- src/pages/DocumentEditor.tsx: actual preview layout metadata/subtitle.

Compiled outputs updated. document-print.service.d.ts changed only because its inferred return union now contains umer-v1; its source and compiled runtime JS are hash-identical to baseline. No financial formula, retained print contract, schema, migration or dependency change. Hostinger adapter/OCR components and unrelated dirty local changes were excluded/preserved.

Permanent tests: server/tests/umer-layout.test.ts and expanded tests/commercial-grid-acceptance.mts. The browser fixture permits a configurable isolated port (COMMERCIAL_TEST_PORT).

## Executed checks

Candidate: artifacts/releases/hostinger-umer-layout-20261231/candidate.

- `npm run typecheck`: PASS.
- `npm run build`: PASS; existing annotation/chunk-size warnings only.
- Initial candidate command `node --import tsx --test server/tests/umer-layout.test.ts server/tests/commercial-grid.test.ts server/tests/commercial-firm-rows.test.ts server/tests/ak-reference-header.test.ts`: 12 passed / 1 failed. The new test selected the first matching Invoice amount in the data table when checking the totals-box position. Corrected to check the final matching summary amount; application values were correct.
- Added exact 12-row/7-mm rectangle assertions. Initial raw compressed-stream regex missed a DC stream; replaced with actual PDF-object decoding using the already installed PDF library, preserving the strict count assertion.
- Final candidate `node --import tsx --test server/tests/umer-layout.test.ts`: **2 passed / 0 failed**, 23043.9693 ms. Covers all three kinds ? both papers, coordinates/column order, horizontal totals, no filled paths, correct supplied 152000 + 27360 = 179360 example, page bounds, immutable input, tall/many rows, retained totals and unknown rates.
- Initial browser run exposed an incorrect negative fixture: the employee was explicitly authorized to print the tested Umer firm. Fixture now asserts that authorized access succeeds and creates a separate other-firm-only employee whose Umer print access returns 403.
- One accidentally workspace-root browser run used stale local dist and failed to find the new settings controls. No production effect; isolated DB cleanup ran. The release-candidate browser was then run on an independent configured port against its actual compiled artifacts.
- Final candidate `COMMERCIAL_TEST_PORT=5200 node --import tsx tests/commercial-grid-acceptance.mts`: **PASS, exit 0**. Real API plus compiled Chrome: Umer all three kinds/both paper modes, saved and unsaved output, linked Bill, correct preview labels, GUI settings/save, authorized employee success, unauthorized firm denial, other firms unchanged, originals/history/numbering byte/data preservation. Generated isolated DB cleaned up.
- Release/rollback archive checks, preflight/predeploy/postflight/final-preservation: PASS.
- Private operator apply/verify: PASS. Nine deployed-service synthetic unsaved previews across all firms; six additional Umer deployed-worker PDFs across both papers. Correct active preferences, totals, no DC financial disclosure, no filled paths, 12?7-mm geometry verified. No business documents or transactions created.
- Public health HTTP 200 / installed; unauthenticated business API HTTP 401. Live HTML/CSS/JS hashes match release. Umer selector and preview metadata strings present. Existing preview CSP/frame protections retained.
- Six live synthetic Umer PDFs rendered with PyMuPDF: all short samples one A4 portrait page, all words in page bounds. Visually inspected active Bill/Invoice/DC and plain Bill; black/white layout, empty rows and horizontal totals confirmed. Evidence: artifacts/umer-layout-deploy/live-pdfs and pdf-visual-evidence.json.

Full server suite was not rerun for this presentation-only deployment. Production signed-in browser acceptance was not performed; browser acceptance used isolated real API data, followed by actual deployed-service synthetic preview checks and public live checks. No pass is claimed for unexecuted checks.

## Preservation

Current database: 55 InnoDB tables, 15 applied migrations, 0 pending, migration lock 0. Verified backup checksums, private ZIP integrity and isolated restore PASS evidence rechecked; no existing backup overwritten.

Entire SQL content identical before/after code deployment, before preference activation:
`4fe0a9dda14b00a7ca27195a9700b03d7cc489d73ca35ed946ab36a7a22d50a3`.

Activation changed only Umer's settings row and added **one settings audit event** (350 ? 351). All 53 other tables fingerprint-identical. Other firms' settings fully equal to their pre-activation values; Umer's only changed keys are its three documentLayout preferences. Original files, counters, historical snapshots, financial records and master data preserved.

Final SQL SHA after authorized settings/audit changes:
`c3282528869c9918942ad040c908f45ef9f8407a8c5ad1e58e4a8e3afc2b3ab2`.

production.env, APP_ENCRYPTION_KEY, database-config.enc, private data and all 18 durable upload/Studio files unchanged. OCR remains stdio with the existing thread limits. No OCR/configuration change or synthetic transaction.

Runtime logs show API startup and stdio_ready, plus two generic API-error startup entries also observed in prior deployments. These are recorded as a limitation, not described as an error-free log stream. Public health and all deployed print checks pass.
