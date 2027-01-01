# Hostinger firm table rows / A.K. preprinted deployment

31-12-2026. **DEPLOYED AND VERIFIED** at https://firms.mzpospro.com (account u963318110).

## Active settings

| Firm | Minimum data rows | Height | Documents / paper |
|---|---:|---:|---|
| M/S A.K. Associates | 15 | 6 mm | Bill, Invoice, DC; plain and preprinted |
| Umer Traders & General Order Suppliers | 12 | 7 mm | Bill, Invoice, DC; plain and preprinted |
| Four Star and Company | 10 | 8 mm | Bill, Invoice, DC; plain and preprinted |

Each firm has one shared profile under Settings > Document templates > Configure firm > Firm table rows. Existing rows count toward the minimum; remaining slots are genuinely empty, bordered cells without serial/quantity/zero money. Headers and summaries are additional. More items are retained; wrapped content can increase row height and paginate. Validation: integer count 1?30, finite height 6?12 mm. Missing profiles retain legacy renderer defaults for compatibility.

A.K. Bill and Invoice use `reference-v1` / `preprinted`: bold BILL or SALE INVOICE, number/date second row, Seller/Buyer boxes, then the respective itemized Bill or linked-Bill tax-summary Invoice table. Top firm header is suppressed on letter pad; Seller remains printed. Its DC and all other firms' layouts/paper/margins are unchanged. Quotation and exact original/history rendering are unchanged.

## Deployment

Final build: `01a2cc11-3abd-7958-b4fb-fa7ddf247b21`, state `completed`. Managed Node 22 / Express / `server/hostinger.cjs`, precompiled archive via supported Hostinger CLI/TUS. No manual migration/process restart.

Release: `artifacts/releases/hostinger-firm-rows-20261231/Union_Traders_Firm_Rows_2026-12-31.zip`

SHA-256: `71fa033c712d85e87c66288553b643c1f7f682d13bdf8dc6b36482e1f055d1d6`; 3677194 bytes; 549 files. Uploaded archive and every deployed file rehashed.

Rollback: `artifacts/releases/hostinger-ak-reference-20261231/Union_Traders_AK_Reference_2026-12-31.zip`

SHA-256: `e63aef8495c5dd262ac869d33d21a8782360c8eda9c5d95ab4b78b88cd0a7aa3`. Verified uploaded rollback ZIP is ready through `artifacts/firm-rows-deploy/source-options-rollback.json`. If needed, run the scoped configuration operator rollback first (restores only tableRows), then deploy that previous archive through the managed build mechanism. Never reset the DB or restore private files unnecessarily.

Prior A.K. activation in this session: build `01a2cc0a-84d2-7502-8e8e-1027f288be2e`, release SHA `e63aef8495c5dd262ac869d33d21a8782360c8eda9c5d95ab4b78b88cd0a7aa3`. Final release extends it with shared firm profiles.

## Changes

A.K. stage changed shared/commercial-grid.ts, services/commercial-grid-print.service.ts, services/commercial-grid-pdf.service.ts, services/document-print.service.ts, routes/settings.routes.ts, shared/letterpad.ts (server/src), and src/components/PrintPaperControls.tsx / src/pages/DocumentEditor.tsx.

Firm-profile stage changes only the grid schema, grid selection/rendering, settings route and src/pages/Settings.tsx, plus generated artifacts. Profiles are stored in existing firm settings JSON. No dependency/schema/migration changes. Optional GST access remains compatible with the live strict print contract; unrelated local GST/master-data/schema work is excluded. Hostinger adapter, OCR and historical print contract are byte-identical to the verified baseline. Release was built from that baseline plus explicitly listed source overlays, excluding unrelated dirty changes, tests, credentials and private/business data.

Permanent tests: server/tests/commercial-firm-rows.test.ts, commercial-empty-rows.test.ts, ak-reference-header.test.ts, existing commercial-grid/letterpad suites and tests/commercial-grid-acceptance.mts.

## Executed verification

Candidate directory: artifacts/releases/hostinger-firm-rows-20261231/candidate.

- `npm run typecheck`: PASS.
- `npm run build`: PASS; existing Rollup annotation/chunk-size warnings.
- `node --import tsx --test server/tests/commercial-firm-rows.test.ts server/tests/commercial-empty-rows.test.ts server/tests/ak-reference-header.test.ts server/tests/commercial-grid.test.ts server/tests/letterpad.test.ts`: **15 passed, 0 failed**, 59259.9866 ms. Exact rectangle count/height matrix: 3 profiles ? 3 documents ? 2 papers. Covers amounts, headers, bounds, immutability, tall/multiple-page output and >65 mm top margins.
- Additional workspace test: `node --import tsx --test --test-name-pattern 'firm rows are a minimum' server/tests/commercial-firm-rows.test.ts`: **1 passed, 0 failed**, 6408.8819 ms. Forty-five items and tall content fully retained across pages, exact totals, PDF-parser assertions. Test also copied into candidate; tests are excluded from release.
- `node --import tsx tests/commercial-grid-acceptance.mts`: **PASS, exit 0** in candidate. Isolated generated DB cleaned up. Real API/compiled Chrome check independent profiles, bounds, restricted writes, GUI save/reload, paper modes, exact originals, unchanged snapshots/numbering, dates, saved/unsaved previews and firm authorization.
- Earlier A.K. release: 13 focused tests + browser acceptance passed. Initial synthetic GST fixture was incompatible with the unchanged strict live schema and was corrected. A compressed-stream helper missed one page in a long PDF; actual PDF parsing proved all items present, and the permanent assertion now uses a PDF parser. No business/rendering workaround was needed.
- `node artifacts/firm-rows-deploy/verify-archives.mjs`: PASS.
- Preflight, predeploy, postflight and final-preservation: PASS.
- `node artifacts/firm-rows-deploy/operator.mjs apply` / `verify`: PASS. Nine active-preference unsaved synthetic previews plus eighteen deployed-worker PDFs covering all firms, document kinds and paper modes. Counts/heights, correct titles/tables, money, DC financial suppression, filenames and A.K. preprinted header suppression verified. No synthetic business records created.
- Public production health HTTP 200/installed; unauthenticated business API HTTP 401; served HTML/CSS/JS hashes match release, new row setting controls are present; preview frame/CSP protection retained.
- Nine live synthetic active-template PDFs rendered with PyMuPDF: all A4 portrait, one page for these short examples, text inside page bounds. Visually inspected three Bills, A.K. Invoice and Four Star DC: distinct row counts/spacing, empty borders and readable summaries. Files: artifacts/firm-rows-deploy/live-pdfs/; bounds evidence: pdf-visual-evidence.json.

No full server suite rerun for this scoped print update. No new signed-in production browser session was available: browser acceptance used isolated real API data; deployed acceptance used authorized unsaved synthetic rendering plus public checks.

## Preservation

55 InnoDB tables, 15 applied migrations, 0 pending, migration lock 0. Existing verified SQL/private ZIP backup integrity and isolated restore PASS evidence revalidated. No backup overwritten.

Complete SQL hash was identical before/after code deployment, before settings activation:
`8c9746fa6defaf7cbad7b1906927ca5cbced8c304a3606f64fc4fd871cf5d1c1`.

A.K. activation changed only firm settings and added one settings audit event (340 ? 341). Firm-profile activation changed only three settings rows and added three settings audit events (341 ? 344). All other **53 tables** fingerprint-identical, including financial data, original snapshots and numbering. Final SQL hash reflecting only authorized settings/audit changes:
`2f062699cef531f8a0c5cf0b7d92af0bf7df27202833ecb952e9761fd91805ee`.

Private environment, APP_ENCRYPTION_KEY, database-config.enc and all private data preserved. 18 durable upload/Studio files verified unchanged. OCR remains stdio with existing thread limits; no OCR test/configuration change made. Other firms' template choices and all paper/margin preferences preserved.

## Limits / operational notes

API startup and OCR stdio_ready are recorded. Two generic API-error startup entries are present, as in the prior release; confidential diagnostics are not reproduced. Health and print/access checks pass. This is not an assertion of an error-free log stream.

Normal preview/download uses the active settings; original/exact history intentionally retains prior appearance. Physical alignment uses each firm's existing margins; print A4 at 100%. No unrelated redesign or financial formula change.
