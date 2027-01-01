# Application-wide day-month-year date presentation

Date: 2026-12-30. Status: implemented locally and deployed to firms.mzpospro.com.

## Behavior

Visible business dates now use **DD-MM-YYYY**, for example `2026-12-28` ? `28-12-2026`.

- Document/transaction lists, dashboard, PO lists, Recycle Bin, customer finance, payments, advances and report grids use the shared formatter.
- Document, PO, opening-balance, payment, advance, report-filter and typed custom-date inputs use a reusable visible DD-MM-YYYY field with a native calendar button. The browser region setting no longer determines the visible date order.
- Canonical ISO paste is accepted and displayed as DD-MM-YYYY. Eight-digit day/month/year entry is accepted for numeric keyboards. Invalid calendar dates remain visibly invalid and cannot silently reuse the previously valid value.
- Audit, activity, backup, inbox and Studio history timestamps use DD-MM-YYYY with a 24-hour time in Asia/Karachi. Existing backup/generated-report PKT labels remain explicit.
- Bill, Invoice, Delivery Challan, quotation, plain-paper, letter-pad, Studio flow/fixed/custom-date and financial-report renderers format dates at presentation boundaries.
- Existing record CSV export formats its date column. Native financial XLSX retains real Date cells with `dd-mm-yyyy` number format; timestamp columns and filter/generated labels display the same day-first ordering.
- Visible audit/version JSON applies formatting only to known date/timestamp property names. Free text, identifiers, numbers and original data are not rewritten.

Database values, API payloads/query filters, date schemas, sorting, financial calculations, allocation ordering, today/default-date functions, OCR source evidence and timezone-independent business-date semantics remain ISO. No data migration or financial adjustment was introduced.

Original/exact preserved PDF artifacts are intentionally not rewritten. Previously materialized preserved outputs retain their historical bytes; newly rendered previews/output use the new presentation. Normal bordered output for the three firms uses the new dates immediately. Uploaded source PDFs are unchanged.

## Implementation files

- `src/components/CustomerFinance.tsx`
- `src/components/CustomerPayments.tsx`
- `src/components/DataTable.tsx`
- `src/components/DateInput.css`
- `src/components/DateInput.tsx`
- `src/components/FinancialReports.tsx`
- `src/components/Topbar.tsx`
- `src/components/TransactionDetails.tsx`
- `src/pages/Advances.tsx`
- `src/pages/AuditHistory.tsx`
- `src/pages/Dashboard.tsx`
- `src/pages/DatabaseBackups.tsx`
- `src/pages/DocumentEditor.tsx`
- `src/pages/Documents.tsx`
- `src/pages/DocumentStudio.tsx`
- `src/pages/LocalInbox.tsx`
- `src/pages/MasterData.tsx`
- `src/pages/PurchaseOrders.tsx`
- `src/pages/RecycleBin.tsx`
- `src/pages/Reports.tsx`
- `src/studio/CustomDocumentFields.tsx`
- `src/studio/FixedTemplateEditor.tsx`
- `src/studio/PlanWorkflow.tsx`
- `src/studio/PrintHistory.tsx`
- `server/src/routes/business.routes.ts`
- `server/src/services/commercial-grid-pdf.service.ts`
- `server/src/services/financial-report-export.service.ts`
- `server/src/services/financial-report-pdf.service.ts`
- `server/src/services/letterpad-pdf.service.ts`
- `server/src/services/pdf.service.ts`
- `server/src/services/studio-flow-renderer.service.ts`
- `server/src/shared/date-display.ts`
- `server/tests/commercial-grid.test.ts`
- `server/tests/date-display.test.ts`
- `server/tests/financial-report-layout.test.ts`
- `server/tests/financial-reports.test.ts`
- `tests/commercial-grid-acceptance.mts`

The shared formatter lives in `server/src/shared/date-display.ts`; React imports the same implementation. `DateInput.tsx`/CSS supplies the explicit visible date field and converts changes to canonical ISO before normal API submission. Existing controls, navigation, paper choices and financial-document structure are preserved.

## Verification actually executed

1. Initial focused command:
   `node --import tsx --test server/tests/date-display.test.ts server/tests/commercial-grid.test.ts server/tests/financial-report-layout.test.ts`
   **10 passed, 0 failed; 36698 ms.**
2. Broader sequential command:
   `node --import tsx --test --test-concurrency=1 server/tests/date-display.test.ts server/tests/commercial-grid.test.ts server/tests/financial-report-layout.test.ts server/tests/financial-reports.test.ts server/tests/print-preservation.test.ts server/tests/letterpad.test.ts server/tests/studio-renderer.test.ts server/tests/studio-v2.test.ts server/tests/studio-v3.test.ts server/tests/customer-finance.test.ts`
   **88 reported tests: 86 passed, 2 failed; 611615 ms.** Both failure entries are the same obsolete `1960-01-01` PDF assertion and its containing financial-report suite. Updated the assertion to require `01-01-1960` and reject the ISO presentation. All other finance, preservation and Studio tests passed, including all four document kinds and V2/V3 paper/orientation matrices.
3. Affected rerun after that correction and additional timestamp/JSON checks:
   `node --import tsx --test --test-concurrency=1 server/tests/date-display.test.ts server/tests/financial-reports.test.ts`
   **21 passed, 0 failed; 38525 ms.** The entire 88-test command was not rerun. No unresolved assertion failure remains in the executed targeted coverage.
4. Candidate real-API/Chrome acceptance:
   `node --import tsx tests/commercial-grid-acceptance.mts`
   **PASS**, independently captured Node exit code **0**. Covers all three firms, formats, original PDFs, restricted firm access, UI date fields, DD-MM-YYYY entry, invalid leap dates, canonical ISO paste/payloads, visible grid dates and unchanged saved dates after preview edits. Uses an isolated generated database and private directory, both cleaned. An earlier PowerShell redirection wrapper reported failure because expected negative-API diagnostics were written to stderr despite both acceptance markers passing; the explicit child-process rerun confirmed the actual zero exit code.
5. Candidate `node --import tsx tests/pdf-preview-policy.mts`: **PASS**.
6. Root and isolated release candidate `npm run typecheck` and `npm run build`: **PASS**. Existing Rollup annotation/chunk-size warnings remain.
7. Native Excel tests verify a Date cell representing `2026-12-28T00:00:00.000Z`, display format `dd-mm-yyyy`, exact `120.01` money, day-first filters and formatted cancellation timestamp. PDF tests verify day-first business/PO dates and unchanged source contexts.
8. Production deployed-service acceptance: **12/12 synthetic unsaved previews passed**, four document kinds ? three firms. Synthetic report PDF and typed XLSX checks also passed. All 55 table fingerprints and all private/durable hashes remained unchanged across verification. No business document, receipt, financial transaction or number was created/reserved.

No full server suite or new authenticated production-browser session was run. Production service verification used an existing authorized actor and synthetic unsaved inputs. Public health and unauthorized-API behavior were checked over HTTPS.

Test artifacts are under `artifacts/date-format/` and the isolated candidate's `artifacts/`. Studio V3 tests wrote generated reference samples to their default tracked documentation directory; the 69 changed tracked sample files were copied into `artifacts/date-format/studio-v3-generated/` and restored to their prior committed bytes. Unrelated application edits remain untouched.

## Production release and preservation

- Domain/account: `firms.mzpospro.com` / `u963318110`.
- Managed Node 22 build: **01a2c633-63cb-7651-ad98-8f4b3310e1bd**, completed `2026-12-30T09:06:47Z` (14:06:47 Pakistan time).
- Release: `artifacts/releases/hostinger-date-format-20261230/Union_Traders_Date_Format_2026-12-30.zip`.
- SHA-256: `0b2c9b69d5f6c10e4c05b9ecaf6027dfb3c97ffe5481d00aa14b69bbf3cb4d56`.
- 549 manifest files verified on the live build, zero unexpected code files. Public index/JS/CSS return 200 and match release hashes. GUI bundle contains the explicit DD-MM-YYYY field.
- Prepared from the previous verified live release, reapplying date-only transformations. Existing unrelated local GST/master-data changes were excluded; original adapter, OCR engine, dependencies, contracts and migrations retained.
- Production remains 55 tables, 15 applied migrations, zero pending migrations. No manual migrations or settings writes.
- SQL SHA-256 identical at preflight, predeploy, postdeploy and final verification: `db56b80138a2869f1ffd54921b3665516d5246398bebbf289d59fdf764292356`.
- Private environment, APP_ENCRYPTION_KEY/encrypted connection configuration and 11 durable files preserved. OCR remains stdio with existing thread limits.
- Existing SQL/ZIP backup integrity and prior isolated restoration evidence passed the deployment prechecks.
- Health returns `ok`/installed; unauthenticated business access returns 401; existing security headers remain.
- Runtime inspection found API/stdio readiness plus the same two generic startup API error entries observed on prior releases. These entries were not diagnosed here; this report does not claim error-free logs.

Private read-only verification directory: `/home/u963318110/uts-date-format-6iEyBz`. It contains synthetic preview PDFs and sanitized verification evidence, with restricted permissions.

Rollback ZIP: `artifacts/releases/hostinger-delivery-challan-20261230/Union_Traders_Delivery_Challan_2026-12-30.zip`, SHA-256 `06dc03877fe3eb247149a1e518b448934b0cc51d169857aef2b1c8095a0fefc4`. Both release and rollback archives were uploaded through the supported mechanism and remotely hash-verified. Roll back through managed archive deployment only; no database/private-file restoration or settings reversal is needed for this code-only date presentation update.

Recommendation: operational. Refresh the application to load the new date controls and reopen generated previews.
