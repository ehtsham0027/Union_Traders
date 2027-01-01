# All-firm Bill and Sales Tax Invoice configuration

Date: 2026-12-30. Status: implemented, configured locally and deployed/configured live.

## Result

All three firms now use the supplied bordered A4 portrait structures for normal Bill and Invoice output. Bills list individual items with quantity, rate, pre-tax amount, subtotal, GST and grand total. Invoices summarize the linked canonical Bill, grouped by retained tax rate, with value excluding tax, tax rate, tax payable and value including tax. They retain their own Invoice number.

No withholding, balance-sales-tax adjustment, QR code, signature, stamp or invented tax rate was added. Existing decimal amounts and accounting formulas are unchanged. Mixed rates use separate summary rows; missing rates are explicitly unknown. Inconsistent retained line/document totals fail rendering rather than changing values.

Settings > Document templates exposes separate Bill/Invoice document-format controls. The selected value is `bordered-v1`; `assigned` restores the firm's assigned template. Existing template assignments remain available. Existing paper mode and letter-pad margins are preserved independently. Preprinted output omits firm branding; designed output uses actual firm identity.

The new format is a normal-output presentation copy. Original/exact print-history revisions and their PDF bytes remain preserved. Delivery Challans are unchanged. Previewing does not reserve numbers or create business documents.

## Live configuration

| Firm | Bill paper mode retained | Invoice paper mode retained | Both formats |
|---|---|---|---|
| M/S A.K. Associates | Designed | Designed | Bordered |
| Umer Traders & General Order Suppliers | Preprinted | Designed | Bordered |
| M/S Four Star and Company | Preprinted | Preprinted | Bordered |

These are the actual preferences read during configuration, rather than assumptions based on older requests. Only the two `documentLayout` preferences per firm were changed.

## Files changed for this implementation

- `server/src/shared/commercial-grid.ts`
- `server/src/services/commercial-grid-print.service.ts`
- `server/src/services/commercial-grid-pdf.service.ts`
- `server/src/services/studio-render-worker.ts`
- `server/src/services/document-print.service.ts`
- `server/src/routes/settings.routes.ts`
- `server/src/routes/transaction-workspace.routes.ts`
- `src/components/PrintPaperControls.tsx`
- `src/pages/DocumentEditor.tsx`
- `server/scripts/configure-commercial-grid.ts`
- `server/tests/commercial-grid.test.ts`
- `tests/commercial-grid-acceptance.mts`

No migration or financial-schema change. Release preparation used the previous verified deployment baseline plus this implementation, excluding unrelated working-tree edits. Existing Hostinger adapter retained.

## Verification executed

| Command/check | Actual result |
|---|---|
| `node --import tsx --test server/tests/commercial-grid.test.ts` | 5 passed |
| Candidate: `node --import tsx --test server/tests/commercial-grid.test.ts server/tests/print-preservation.test.ts server/tests/letterpad.test.ts server/tests/pdf-filename.test.ts` | 26 passed, 0 failed; 128730 ms |
| `node --import tsx tests/commercial-grid-acceptance.mts` in working tree and isolated release candidate | Passed both runs; generated isolated DB and real compiled UI |
| Candidate: `node --import tsx tests/pdf-preview-policy.mts` | Passed |
| `npm run typecheck`, working tree and release candidate | Passed |
| `npm run build`, working tree and release candidate | Passed; existing Rollup annotation/chunk-size warnings |
| Deployed service: six synthetic unsaved previews | All passed: structure, reference, exact amounts, paper mode, filename and A4 portrait |
| PDF visual inspection | Local designed/preprinted samples and live synthetic A.K. Bill/Invoice rendered and inspected |
| Public production index/JS/CSS | HTTP 200; exact release SHA-256 matches |
| Production health / unauthenticated business API | Healthy, installed / HTTP 401 |

Permanent tests cover mixed/zero/unknown rates, long/tall rows and multipage output, large precise amounts, invalid margins, mismatch rejection, all three firms, linked Bill references, forged saved-preview references, restricted authorization, no number allocation, original bytes, unchanged DC output, settings reload and compiled editor behavior. No full server suite was run for this targeted presentation change. No authenticated production browser session was available; deployed service previews used an existing authorized actor without saving synthetic records.

## Deployment and preservation

- Target: `firms.mzpospro.com`, account `u963318110`.
- Managed Node 22 build: `01a2c5fb-6447-7753-bae8-0b3157e313c6`, completed `2026-12-30T08:05:46Z`.
- Release: `artifacts/releases/hostinger-commercial-grid-20261230/Union_Traders_Commercial_Grid_2026-12-30.zip`.
- Release SHA-256: `2b7e238803ab23efb0c513a43d49d89edf492b748b65c40d95e10166b5eac98b`.
- All 543 deployed manifest files verified; zero unexpected code files.
- Existing backup checksum/ZIP checks passed; previous isolated restoration evidence retained.
- All 55 InnoDB tables retained; 15 applied migrations, zero pending. No manual migrations.
- Database SQL hash unchanged across code deployment before settings activation: `7f9faa8b1bc47cefeaf3b8dacb7ea9817e6e7c68067329a479ea1e9934248283`.
- Settings activation at `2026-12-30T08:07:37.589Z`; verified at `08:07:44.199Z`.
- Full per-table fingerprints before/after settings activation prove only `uts_firm_settings` and `uts_audit_events` changed: three settings rows retained; audit rows 99 → 102. All other 53 tables unchanged.
- Final database SQL hash after those intended changes: `3e35b22a97a1a1dc5895614722da6d94e906e05e4d55f8963306a8ef1f76c2f6`.
- Private environment, encrypted database configuration and all 10 durable files retained byte-for-byte. OCR stdio settings unchanged.
- The initial read-only fingerprint checker exposed MariaDB/Knex transaction syntax and default-isolation incompatibilities before any settings writes. Corrected the operator checker to use one acquired connection, explicit per-transaction repeatable-read isolation, `START TRANSACTION READ ONLY`, commit/rollback and release. This does not alter persistent database configuration.
- Runtime log inspection found API startup/stdio-ready entries plus two generic startup errors, also observed on previous deployments. Health and acceptance passed; this is not a claim of error-free logs or a diagnosis of those generic entries.

Evidence: `artifacts/commercial-grid-deploy/{configuration-apply,configuration-verify,settings-preservation,public-verification,final-preservation,runtime-summary}.json`. Downloaded live synthetic examples: `artifacts/commercial-grid/live-ak-bill.pdf` and `live-ak-invoice.pdf`.

## Rollback readiness

Prior verified code ZIP: `artifacts/releases/hostinger-document-filenames-20261230/Union_Traders_Document_Filenames_2026-12-30.zip`; SHA-256 `445fd4775641fe11313a9a63a0e6419dd174dca8a38048e25772b4829224871e`. Remote rollback archive uploaded and hash verified before deployment.

Private operator checkpoint: `/home/u963318110/uts-commercial-grid-XQC2qt`. Its `configure.mjs rollback` mode restores only previous document-format preferences and audits those changes, preserving other settings. If required, restore preferences while the current release is active, then deploy the verified rollback ZIP through the managed archive deployment mechanism. Never restore/reset the business database for this presentation rollback. Checkpoint contains private settings and must remain restricted.

Recommendation: operational for normal Bill/Invoice preview and download. Existing original/history PDFs intentionally retain their original presentation. Refresh the application and reopen previews to obtain the new format.
