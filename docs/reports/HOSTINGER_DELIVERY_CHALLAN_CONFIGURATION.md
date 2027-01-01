# Delivery Challan reference format — implementation and deployment

Date: 2026-12-30. Result: PASS for the targeted layout change; configured locally and live for all three firms.

## Output

Implemented the supplied sample as A4 portrait: centered, underlined italic DELIVERY CHALLAN title, customer name, salutation, Purchase/Work Order reference/date sentence and a bordered `Sr.No | Name of items | Qty.` table. Added the actual challan number/date for identification. Customer and PO details come from the retained print context; missing PO fields say “Not provided”. Serial numbers are sequential. No watermark, stamp or handwriting was copied.

The challan never renders unit prices, tax rates/amounts, financial totals or currency. It uses the existing bounded PDF worker, page limits, word wrapping, repeated headers and tall-row splitting. Existing Bill/Invoice financial rendering and formulas are unchanged.

Settings > Document templates > Delivery Challan now includes **Delivery Challan document format** with the bordered items/quantities choice. The normal-output preference is `templates.delivery-challans.documentLayout = bordered-v1`. Selecting “Assigned firm design” returns to the existing assigned layout. Original/exact print-history PDFs remain immutable and keep their original appearance.

Existing paper/margin settings are independent and were retained. Live preferences found during configuration:

| Firm | Delivery Challan paper |
|---|---|
| M/S A.K. Associates | Designed/plain |
| Umer Traders & General Order Suppliers | Designed/plain |
| M/S Four Star and Company | Preprinted letter pad |

Designed output includes actual firm identity. Preprinted output omits firm branding and reserves configured margins. No Bill/Invoice preferences or template assignments were changed.

## Changed files

- `server/src/services/commercial-grid-pdf.service.ts`: quantity-only DC rendering branch; bypasses financial aggregation for DCs.
- `server/src/services/commercial-grid-print.service.ts`: allows the opted-in normal DC copy.
- `src/components/PrintPaperControls.tsx`: DC format option.
- `src/pages/DocumentEditor.tsx`: accurate DC preview subtitle.
- `server/scripts/configure-commercial-grid.ts`: `--delivery-only` audited settings configuration.
- `server/tests/commercial-grid.test.ts`: permanent DC structure, hidden financial values, PO/missing fields, long/multipage rows and margin assertions.
- `tests/commercial-grid-acceptance.mts`: all-firm DC API, originals, authorization and compiled-browser preview coverage; unique synthetic POs.

Production package starts from the previous verified commercial-grid release, adds only the four application source files above and rebuilt artifacts. Configuration operator and tests stay outside the production archive. No schema/migration, adapter or OCR changes. Unrelated working-tree edits excluded.

## Executed verification

| Command/check | Result |
|---|---|
| `node --import tsx --test server/tests/commercial-grid.test.ts` | 6 passed; 34317 ms |
| Candidate: `node --import tsx --test server/tests/commercial-grid.test.ts server/tests/print-preservation.test.ts server/tests/letterpad.test.ts server/tests/pdf-filename.test.ts` | 27 passed, 0 failed; 166169 ms |
| Candidate: `node --import tsx tests/commercial-grid-acceptance.mts` | API and real compiled Chrome UI passed; isolated generated DB/private directory cleaned |
| Candidate: `node --import tsx tests/pdf-preview-policy.mts` | Passed; blob preview/security-header checks |
| `npm run typecheck` in root and candidate | Passed |
| `npm run build` in root and candidate | Passed; existing annotation/chunk-size warnings |
| `node --import tsx scripts/configure-commercial-grid.ts --apply --delivery-only` from `server/` | Local three firms configured, paper and numbering preserved |
| Deployed service synthetic unsaved previews | All three firms passed: PO/date, item names/quantities, no financial values, filename, paper choice, A4 portrait |
| PDF visual inspection | Local preprinted and downloaded live synthetic samples rendered and visually inspected |
| Live index/JS/CSS | HTTP 200 and exact release hashes |
| Health / unauthenticated business access | Healthy/installed; HTTP 401 |

The first isolated acceptance run failed with HTTP 409 because the new fixture reused one PO number across firms. Existing PO uniqueness correctly rejected it. Fixed the fixture to use per-firm PO numbers and reran successfully; no business rule or assertion was weakened. No full server suite or authenticated production-browser acceptance was performed for this targeted presentation change. Production previews used the actual deployed authorized print service and synthetic unsaved inputs without business writes.

## Deployment

- Domain/account: `firms.mzpospro.com` / `u963318110`.
- Supported managed Node 22 archive deployment; existing `server/hostinger.cjs` adapter.
- Build: `01a2c61d-a07a-7c4d-a461-d975a766c9be`, completed `2026-12-30T08:43:03Z` (13:43 Pakistan time).
- Release: `artifacts/releases/hostinger-delivery-challan-20261230/Union_Traders_Delivery_Challan_2026-12-30.zip`.
- SHA-256: `06dc03877fe3eb247149a1e518b448934b0cc51d169857aef2b1c8095a0fefc4`.
- 543 files; all deployed manifest hashes verified, no unexpected source files. Release and rollback uploads independently hashed remotely.
- Rollback: previous commercial-grid ZIP, SHA-256 `2b7e238803ab23efb0c513a43d49d89edf492b748b65c40d95e10166b5eac98b`.
- Existing backup SQL/ZIP checksums and isolated restore evidence passed. No backup overwrite or database reset.
- Production remained at 55 tables / 15 applied migrations / zero pending migrations.
- Preflight, predeploy and post-code-deployment SQL hash identical: `736968355a144ab7a54c6c6863bd7a221512c6ee440b88356104ab5c92e702d3`.
- DC preferences applied at `08:43:44.219Z`; three previews verified at `08:43:53.959Z`.
- Full table fingerprints confirm only `uts_firm_settings` (three retained rows) and `uts_audit_events` (118 → 121 rows) changed during configuration. Other 53 tables unchanged.
- Final SQL hash after intended settings/audit writes: `db56b80138a2869f1ffd54921b3665516d5246398bebbf289d59fdf764292356`.
- Private environment, encrypted connection file, application key and 11 durable files unchanged. OCR stdio/thread settings preserved.
- Startup logs show API and stdio readiness and two generic startup API errors also seen in previous deployments. Health/acceptance passed; those entries were not diagnosed here and logs are not claimed error-free.

Evidence: `artifacts/delivery-challan-deploy/` contains manifests/package metadata, before/after checks, build state, public verification and configuration results. Private checkpoint `/home/u963318110/uts-delivery-challan-bqTPYI` contains before-settings and table fingerprints. Keep it restricted. Its `configure.mjs rollback` mode restores only the prior DC layout preference while preserving concurrent unrelated settings; then redeploy the verified prior code ZIP if needed. Never reset the business database for this layout rollback.

Refresh the application and reopen normal Delivery Challan preview/download to use the format. Original/exact history downloads intentionally retain their historical format.
