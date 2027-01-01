# Customer default commission and settlement grid - 31-12-2026

## Implemented behavior

- The modal shows one GST adjustment column equal to the complete GST deduction. The separate W.H.T. deduction column is removed. Gross, income tax, commission and net calculations are unchanged. Existing native receipt GST-share categories remain intact for history/attribution; only their table presentation is combined.
- Bill number and DD-MM-YYYY date share the identity line, followed by the firm name. Headers/cells wrap; fixed column sizing prevents the commission and net columns being pushed out of the desktop table. The narrow table remains internally horizontally scrollable on mobile.
- Clicking a noninteractive part of a bill row toggles selection. Checkbox and commission-input events do not toggle it twice. Focused rows support Space/Enter and show selected styling. Busy/partly settled rows and the existing 50-selection limit remain protected.
- Customers > Add/Edit Customer now includes Default commission %, also shown in the customer list/details. Existing customers with no value behave as 0%. The field uses the existing customer JSON record, version checks, directory permissions and audit snapshots; no schema change/migration.
- The authorized adjustment-list response supplies defaultCommissionRate. On opening, all bill previews use that default; a per-bill override is independent of other rows. The opening default is retained across pages so later profile edits cannot silently alter the currently open selection. Reopening reads the new default.
- Each settlement still submits its explicit effective percentage and records native receipt amounts/category remarks. Changing a customer default neither recalculates saved receipts nor rewrites their allocations, deductions, reversals or customer balances.

## Files

- server/src/shared/bill-adjustment.ts: shared percentage validation/normalization, preserving the existing calculator.
- server/src/routes/business.routes.ts: optional validated commissionRate in the existing record schema; omission during PATCH preserves the old value.
- server/src/services/bill-adjustment.service.ts: current customer default metadata in the authorized bill query; withholding it without applicable firm Read access.
- src/business.ts: optional customer commissionRate type.
- src/pages/MasterData.tsx: add/edit/list/detail commission field and validation.
- src/components/BillAdjustments.tsx: combined GST column, date identity, default/override state, row click/keyboard selection and complete table columns.
- src/styles.css: wrapping, fixed column layout, selected-row/focus styling.
- server/tests/bill-adjustment.test.ts and tests/advance-balances-acceptance.mts: permanent API/browser coverage.

No changes to the existing receipt engine, CAB/OBB formulas, deduction allocation policy, invoice/Bill/DC layouts, OCR, dependencies or private adapter. The release was assembled from the previous live ZIP plus these targeted edits. Pre-existing unrelated working-tree GST/template edits were excluded, including when adding the commission field to otherwise dirty customer/record files.

## Validation and security

Commission accepts nonnegative percentages up to 100 with at most four decimals, normalized as decimal strings. The existing calculator rejects a percentage that produces a negative net for that bill. Client and server use the same validator. GST is deducted exactly once; income tax remains 5.5% of gross, commission remains entered % of gross and currency is rounded half up to two decimals.

Customer updates retain existing Customers Create/Edit, firm boundaries and record-version protection. Loading defaults requires the existing Customer Finance, Payments and Transactions source permissions. Unauthorized firms are filtered before count/pagination; customer-default metadata is withheld without appropriate firm Read. Saving still requires Payments Create and rechecks each selected bill; existing idempotency, mutex, atomic audit, reversal and reconciliation behavior is retained.

## Executed verification

- npm run typecheck: PASS, frontend/server.
- npm run build: PASS. An intermediate build rejected malformed punctuation from text-encoding cleanup; corrected before the passing build. Existing Rollup annotation and large-chunk warnings remain.
- npm run server:build: PASS after the final metadata permission refinement; deployed backend reflects the final source.
- Initial expanded adjustment suite: 8/8 PASS.
- node --import tsx --test --test-concurrency=1 tests/bill-adjustment.test.ts tests/customer-finance.test.ts tests/payment-settlement.test.ts tests/financial-reports.test.ts: **67 passed, 0 failed, 0 skipped**, 108602.3817ms. Includes customer default create/edit/invalid values, omitted-field preservation, empty-result defaults, per-bill overrides, unchanged full receipt history/balances after default edits, no-firm metadata denial, existing financial/audit/migration/concurrency/reconciliation checks and real PDF/XLSX report regressions. Expected audit/authorization fault injections emitted generic API errors while rollback/denial assertions passed.
- node --import tsx tests/advance-balances-acceptance.mts: PASS, compiled browser against real isolated API. Verifies Add/Edit Customer default values, automatic modal rate, two independent overrides, full GST amount, wrapped long firm text, date beside number, row/checkbox/input/keyboard behavior, live totals, save/reversal, compact desktop/mobile and restricted users.
- Screenshots visually inspected: candidate/artifacts/customer-commission/modal-desktop.png, modal-mobile.png and defaults-and-wrapping.png.
- No complete server suite or complete application browser suite run. No authenticated production visual session or synthetic production business mutations performed. Tests used generated isolated local databases/private directories and cleaned up.

Two-bill browser evidence: both start at a 5.5% customer default. Override one to 2% while the other stays 5.5%. With subtotal 1000.00 and GST 180.00 on each, commission amounts are 23.60 and 64.90, full GST adjustment 180.00 each, nets 911.50 and 870.20, combined net 1781.70. API history test separately saves 5% and 2%, edits the customer default to 3%, and compares full receipts and finance output unchanged.

## Release and rollback

Release: artifacts/releases/hostinger-customer-commission-20261231/Union_Traders_Customer_Commission_2026-12-31.zip

SHA-256: ac7aff05cdeddddc97866c9c1fdc12cdd2b8d25b51b0388567f0241ca3fd2cff

559 files verified against the per-file manifest. Only the listed source/compiled modules and frontend assets differ; unrelated backend files, adapter, OCR and commercial renderers are byte-identical. Dependencies/private data excluded as in the existing managed package workflow.

Rollback: artifacts/releases/hostinger-bill-adjustments-compact-20261231/Union_Traders_Bill_Adjustments_Compact_2026-12-31.zip

Rollback SHA-256: e9e56ee55db20610e0d86c5f9f3e351c6e15e2d3459d9951ac5d1952d20aa3f4

Both uploads were independently hashed through SSH before requesting the supported Hostinger managed Node 22 / Express build. Customer JSON defaults and native receipts remain compatible with rollback; never reset or undo business records as part of code rollback. Evidence is in artifacts/customer-commission-deploy/.

## Production result: PASS

Managed Node 22 / Express build **01a2cd71-608c-7c9f-9792-b24a14e97d4f** completed at **23:51:47 Pakistan time on 31-12-2026** (18:51:47 UTC).

All 559 deployed files match the release manifest. Public HTML/JS/CSS hashes, default-commission/bill-date bundle assertions and wrapping/selected-row CSS assertions passed. Health HTTP 200, installed true. Unauthenticated records/calculation/balances/adjustment-list/adjustment-save routes remain 401. Existing security headers retained.

Predeploy/final database SQL SHA-256: c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7. Adapter and durable inventory hashes match. Protected environment/encryption-key/encrypted database configuration checks passed. 55 tables, 15 applied migrations, zero pending migrations and 18 durable upload/Studio files retained; backup integrity and stdio OCR settings intact. No production customer defaults or business records were populated/edited by acceptance checks; existing customers use zero until an authorized user configures a rate. No manual migrations or configuration changes.

Runtime shows API start/stdio_ready, the same two generic startup API errors observed before this change, followed by another API/stdio startup. Logs are not error-free; health and final preservation passed. No rollback required. Authenticated production mutation/visual acceptance was not performed; isolated real-API browser tests verified the feature. The verified prior code package and supported managed rollback options remain available.
