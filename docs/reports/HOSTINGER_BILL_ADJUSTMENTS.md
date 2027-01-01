# Per-bill settlement modal - 31-12-2026

Added Adjust bills inside Customer ledger > Bills & Adjustments. The wide modal shows authorized unsettled canonical bills with bill number/firm/date, amount without GST, GST, gross, GST adjustment (4/5), income tax, withholding tax, calculated commission, net and per-row commission percentage input. Selected totals, date, payment method, optional cheque details and remarks are provided. Selections and entered rates survive pagination. Save settlement explicitly records each selected net amount as actual money received. It is not a draft, approval or automatic posting flow.

## Confirmed business calculation

- Gross = canonical subtotal + canonical GST.
- Income tax = 5.5% of gross, rounded to two decimals (half up).
- Withholding tax = 1/5 of GST, rounded to two decimals.
- GST adjustment = GST minus the rounded withholding share; the two shares always equal GST exactly.
- Commission = entered percentage of gross, rounded to two decimals. Rate supports up to four decimals, 0?100%; negative net is rejected.
- Net = gross - GST - income tax - commission. W.H.T. is part of GST and is never deducted again.

Example: 1000.00 + GST 180.00 = gross 1180.00. GST adjustment 144.00, W.H.T. 36.00, income tax 64.90, commission 2% = 23.60, net 911.50. Deductions total 268.50. Net plus deductions equals gross exactly.

CAB remains signed opening + active advances - actual receipts; deductions do not reduce CAB. OBB remains canonical active bills - allocated cash - allocated deductions. Unpaid bills are not added to CAB. Existing receipt reversal, edit, reconciliation, audit and cheque dishonour remain authoritative.

## Implementation and safeguards

New source files:

- server/src/shared/bill-adjustment.ts: shared decimal-safe calculator and bill DTO.
- server/src/services/bill-adjustment.service.ts: authorized paginated bill query and atomic batch settlement.
- src/components/BillAdjustments.tsx: table modal and validated live preview.

Existing source changes:

- server/src/routes/customer-finance.routes.ts: GET /customer-finance/:id/bill-adjustments and POST /payments/bill-adjustments.
- src/components/FinancialReports.tsx: ledger-only Adjust bills button and modal.
- src/styles.css: scoped settlement heading and responsive table modal.

Permanent tests:

- server/tests/bill-adjustment.test.ts: exact/large/rounded values, GST once, categorized per-bill attribution, retries/conflicts, atomic stale/partial/invalid rejection, deletion/customer boundaries, competing settlements, second-bill audit failure rollback, firm/module denials, pagination and concurrent authorized employee retries.
- tests/advance-balances-acceptance.mts: modal, invalid rate, live net, save/reversal card effects, desktop/mobile, restricted button suppression; existing ledger/source action regression retained. Resize assertions sample same-frame geometry after transitions rather than measuring different frames.

No schema/migrations, dependencies, accounting-engine changes or commercial/OCR template changes. Original payment-settlement.service.ts and its compiled artifacts are byte-identical to the previous live release.

Every batch executes in one database transaction under the existing settlement mutex. Bill versions, subtotal, GST, gross, active/customer identity and current settlement capacity are rechecked. One existing receipt per selected bill prevents deduction-category spill between bills. Selected bills process oldest first; each receipt uses deductions first, then cash, and only its selected bill. Stable per-bill request IDs use existing request tables for retry protection. Financial effects and existing audits commit together. Reversals remain available through existing payment/ledger actions.

## Permissions

| Operation | Required authorization |
|---|---|
| List bill adjustment rows | Customer Finance View, Payments View, Transactions View, assigned firm Read |
| Save batch | Above plus Payments Create |
| Embedded ledger page | Existing Advances/Customer Finance/Reports access |
| Edit/reverse resulting receipts | Existing Payments Edit/Delete and bill/firm/history boundaries |

Authorization scopes the bill query before count/pagination. Unassigned firms and deleted bills are excluded; direct unauthorized mutations fail before financial detail/staleness disclosures. Global finance summary access does not imply bill detail permission.

## Verification

Candidate: artifacts/releases/hostinger-bill-adjustments-20261231/candidate.

- npm run typecheck: PASS after adding an explicit preview return type required by strict TypeScript.
- npm run build: PASS, frontend and compiled backend; existing Zod annotation/large-chunk warnings.
- Initial new adjustment suite: 7/7 PASS.
- Expanded sequential adjustment/Phase 1 finance/Phase 2 payment/Phase 3 report command: 48 passed, 1 failed because the isolated candidate omitted the existing pdf-text.ts test helper. Copied the unchanged helper; no application change.
- Financial report suite rerun: 18/18 PASS, including real PDF/XLSX, metadata, permissions, large data and concurrent runtime snapshots. Together the selected four suites have 66 passing tests.
- Real-API compiled-browser ledger acceptance: PASS, including new modal/save/reversal and restricted user. Initial resize sampling assertion failed; fixed the test to evaluate both rectangles in one frame and wait for the original unchanged geometry condition. Rerun passed.
- Desktop/mobile modal screenshots visually inspected. Tables scroll horizontally within the modal; the page has no horizontal overflow.

Exact commands, logs and results: artifacts/bill-adjustments-deploy/test-results.json and adjacent log files. Destructive tests used generated isolated local databases/private directories and cleaned up. Full server suite and complete application browser suite were not run. No authenticated production browser session is available, and no synthetic production settlement was created.

## Limits

Up to 50 bills per atomic save; modal pages contain 25 rows, server pages are capped at 100. Already partly settled bills are shown with their outstanding amount but disabled in this full-bill calculation; use the existing payment editor for them. This prevents deducting full-bill taxes again or silently changing earlier allocations. Bills changed or settled concurrently require reopening the modal. The date filter on the underlying report does not hide older unsettled bills in the modal.

## Release and rollback

Release: artifacts/releases/hostinger-bill-adjustments-20261231/Union_Traders_Bill_Adjustments_2026-12-31.zip

SHA-256: aeee957881ff65d401b7c4df370c5a772cc6310710bc3f77211e069d8e64dedf

559-file manifest, ZIP integrity, dependency preservation and exact allowed-file diff verified. All unrelated source/backend files, adapter, protected configuration, templates and OCR remain unchanged. Both uploaded archives independently hashed through SSH.

Rollback: artifacts/releases/hostinger-customer-ledger-toolbar-20261231/Union_Traders_Customer_Ledger_Toolbar_2026-12-31.zip

Rollback SHA-256: 48adbb4cd0852f3bc33516c623a0c74a1bc9fe72d0ca2bde6da0a9b96a6c8678

Existing native receipts/categories remain readable and reversible after a code rollback. Do not reset the database or undo real settlements as part of code rollback.

## Production result: PASS

Managed Node 22 / Express build **01a2cd58-9b0e-7808-b571-819b355f7bc9** completed at **23:24:44 Pakistan time**, 31-12-2026 (18:24:44 UTC).

Postflight and final checks verified all 559 deployed files, the private environment/key/encrypted database configuration checkpoint, unchanged adapter and durable inventory, 55 tables, 15 applied migrations, zero pending migrations and 18 durable upload/Studio files. Predeploy/final database SQL SHA-256: c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7. Backup integrity remains verified. No production financial records, configuration, encryption keys, templates or OCR settings were changed by acceptance checks, and no manual migrations were run.

Live HTML/JS/CSS hashes match the release; health HTTP 200 and installed true. Unauthenticated business, calculation, balance, adjustment-list and adjustment-save routes return 401. Existing security headers are present. Runtime shows API start and stdio_ready; the same two generic startup API errors observed in earlier releases also appear, followed by another API/stdio startup. Logs are not error-free. No migration entries observed; health and preservation passed. No rollback required; verified previous code package and supported managed rollback options retained.

Authenticated functional tests used the isolated local real-API browser session. No production settlement was submitted, and authenticated production visual acceptance was not claimed.
