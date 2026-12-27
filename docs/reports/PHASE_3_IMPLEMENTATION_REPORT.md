# Phase 3 Implementation Report

Date: 26 December 2026, Asia/Karachi. Local implementation of Customer Ledgers, Statements and Financial Reports in the existing application. This report supersedes the historical replay/aging proposals only where the owner's final implementation request changed them. Previous reports remain unchanged.

## Closure status

**PASS for the requested local Phase 3 scope.** All five current-state report kinds, restricted drill-through and PDF/native Excel exports are implemented. The full server run passed 218 tests; the final affected finance/payment/report rerun passed 56 tests, including the expanded 16-test report suite. Complete existing browser acceptance, final five-report/restricted browser acceptance, typecheck and build passed.

## Implemented features

The existing Reports area now contains Commercial reports and Financial reports. Customer Finance links directly to the selected customer's statement/ledger reports. Existing components, typography, navigation, colors, tables, selectors, dialogs and commercial report behavior remain in use.

- Customer Account Ledger: signed opening, current active advances and actual receipts, separate increase/decrease, current all-firm CAB and retained-record cumulative projection when unfiltered.
- Bill Settlement Ledger: one row per active canonical bill, Bill number/date/firm/customer, current bill amount, active cash/deductions, remaining and full/partial/unsettled status; authorized category and cancelled-allocation/reconciliation evidence.
- Customer Statement: customer identity and permitted contact details, explicit current all-firm CAB/OBB, active advances, receipt records/states, outstanding bills, authorized allocations/categories and PDF/native Excel downloads.
- Outstanding Bills: all active canonical bills with remaining > 0, including very old bills; customer/firm/date filters with no implicit age cutoff, aging buckets, payment terms or overdue calculations.
- Financial Summary: paged customer balances, active advances, actual receipts, allocated/unallocated cash, authorized active deduction categories, and current reversal/dishonour states.

All are generated on demand from current records. There is no saved issued report, historical replay, operation-capture subsystem, new posting/approval workflow or second accounting model. Existing mutation, allocation, reconciliation and dishonour behavior remains authoritative.

## Changed files and migrations

Changes are relative to the task's initial dirty working tree, which was preserved:

1. `server/src/shared/financial-reports.ts` - shared typed report DTOs.
2. `server/src/services/financial-report.service.ts` - validated queries, report policy, paged sections and current projections.
3. `server/src/services/financial-report-export.service.ts` - real XLSX and bounded PDF dispatch.
4. `server/src/services/financial-report-pdf.service.ts` - portrait report renderer.
5. `server/src/routes/financial-reports.routes.ts` - report/options/receipt-detail/export APIs.
6. `server/src/routes/business.routes.ts` - mount the financial report router.
7. `server/src/services/studio-render-worker.ts` - additive financial-report task; existing commercial task implementations unchanged.
8. `server/src/services/customer-finance.service.ts` - batch authoritative customer totals and a shared unchanged CAB/OBB calculation.
9. `server/src/services/payment-settlement.service.ts` - batch current payment totals and shared unchanged cash/allocation calculation; mutations/planner/lock behavior unchanged.
10. `src/components/FinancialReports.tsx` - reports, filters, summaries, tables and permitted drill-through/downloads.
11. `src/pages/Reports.tsx` - reuse Commercial reports alongside Financial reports.
12. `src/components/CustomerFinance.tsx` - selected-customer report link.
13. `src/styles.css` - one rule scoped to new filter controls, keeping open selectors above adjacent fields.
14. `server/package.json`, `package-lock.json` - ExcelJS 4.4.0 for native workbooks.
15. `server/tests/financial-reports.test.ts` - real API/financial/security/export/snapshot/performance regressions.
16. `tests/phase3-ui-acceptance.mts` - real browser acceptance for all report kinds, exports, employee firm access and summary-only observer.
17. `PHASE_3_IMPLEMENTATION_REPORT.md` - this deliverable.

**No migrations or schema changes were required or applied.** Existing customer, firm and active-allocation indexes support the scoped queries; an isolated EXPLAIN test checks the existing customer index. Report filters are server-paged (maximum 100 rows). The all-customer summary uses batched queries rather than a balance query for each row. Existing master/customer/user/transaction data was not reset or modified by test fixtures.

ExcelJS is a server-only pinned dependency, using literal string cells rather than formula objects. See [official project](https://github.com/exceljs/exceljs). The installation added its dependency tree without changing versions of existing packages; npm printed transitive deprecation notices. No existing commercial CSV code was replaced or extended. Financial reports support PDF and XLSX only and explicitly reject CSV.

## Calculations and date semantics

CAB = signed opening + active advances - full active actual receipts. OBB = active canonical bill total - active cash allocations - active deduction allocations. Unallocated cash = full active actual receipts - active cash allocations. Values remain DECIMAL/decimal.js strings through calculations; UI formatting does not recompute balances with binary floating point.

`customerFinance()` and `paymentTotals()` remain authoritative. Their batch helpers share the same amount calculations for all-customer pages/exports. Bill projections use the same active-allocation joins/definitions as `billFinancials()`. Bill/Invoice/DC count once through canonical transactions. Deductions-first, selected-only oldest bill/date-ID ordering, release of cash on reconciliation, no reassignment, and complete dishonour are unchanged.

Dates are inclusive filters on each record's latest business date:

- Account movements: current opening date, active advance date and active receipt date.
- Bill rows/categories/allocations: current canonical bill date, with authorized current bill scope.
- Advance section: latest active advance date.
- Receipt and receipt-state sections: latest receipt date, **not** reversal recorded time.
- Customer current balance columns and selected-customer CAB/OBB: current all-firm totals, explicitly unaffected by movement date filters.

A date-filtered account ledger omits running/opening/closing balances; it shows selected active movements and a separately labelled current CAB. The unfiltered account ledger shows a cumulative sum of retained active records, labelled a **current-state cumulative projection**, not the balance historically known on those dates. This arithmetic can end at current CAB even when records were edited later; it never claims historical reconstruction. No fictitious reversal movements, historical balances or adjustment transactions are manufactured.

Reversed/dishonoured receipt records remain evidence but their amounts are excluded from current actual receipts. State summaries group current receipt states, not cash flows at a claimed reversal date. Reconciliation detail shows cancelled rows/reasons separately from current active sums. Categorized deductions sum active allocated rows, not every original deduction entry.

All-firm account money has no owning firm. Firm-selected views therefore omit CAB, opening, advance, full receipt and unallocated cash totals; they include only authorized bill/settlement detail. A firm filter cannot be applied to the account ledger. Global totals and visible bill rows are labelled separately; visible details need not sum to global OBB.

## Permission matrix

| Projection/action | Required access |
|---|---|
| All report/options/detail/export routes | Authenticated active user + Reports View + Customer Finance View. |
| Current global customer totals | Above; global finance exception preserved without bill/receipt/event identities. |
| Account ledger | Above + Advances View + Payments View; selected customer; all firms only. |
| Bills/outstanding/settlement or explicit firm filter | Above + Transactions View + firm Read for every included row; authorization precedes count/sum/page. |
| Receipt records/current states | Payments View; global receipt metadata follows existing receipt permissions. |
| Allocation/category/cancellation detail | Transactions View + Payments View + represented firm Read; only selected-scope active bills. |
| Receipt drill-through | Existing `readReceipt()` policy, including current deleted-bill/Recycling restrictions; report response omits raw before/after reversal snapshots. |
| Customer contact details | Customers View and directory firm authorization; otherwise finance-safe customer ID/name only. |
| Global/all-firm PDF/XLSX | Super Admin only. |
| Employee export | Explicit firm selection + source-module View + firm Read/Export; no global account data in firm exports. |
| Raw audit evidence/commercial PDFs | Existing independent Audit/source/firm/Recycle/print/export routes and checks remain unchanged. Reports grant no bypass. |

Every report query request runs in an explicit repeatable-read transaction so sections/totals are consistent within that request. Exports collect the same authorized DTO from one transaction, then render without holding database locks. Live user/module/firm export authorization is checked again after rendering, before bytes are sent. Report responses use `Cache-Control: no-store`. Export auditing records permitted filters/format/count, not complete financial snapshots or duplicate financial effects.

## PDF and Excel verification

PDF is generated by the existing bounded worker infrastructure, with an additive report task. It uses portrait A4, approved built-in font, repeated table headings, page numbers, wrapped text and clear current-state/scope labels. Existing worker concurrency, queue, time, memory, page and output-byte bounds remain unchanged; oversized/unsupported output fails visibly.

XLSX files are genuine OOXML workbooks (ZIP signature and workbook parser verified), with metadata, separately named report-section worksheets, frozen headers, money/date types and filters. Text is assigned literally, so strings such as `=DANGEROUS()` remain strings, not spreadsheet formulas. Monetary values beyond Excel's 15-significant-digit precision are kept as exact text instead of rounded numbers. Dates are native typed cells with `yyyy-mm-dd` format. Negative balances remain signed numeric cells when precision permits.

Exports include every filtered authorized section row, independent of the UI page. Each section has a 5,000-row export limit; over-limit output returns 422 before truncation. Screen/DTO/PDF/XLSX parity, A4 portrait dimensions, old bills, native types, injection protection, employee scope and negative/large exact values are covered by permanent tests.

## Exact executed test results

All destructive/mutation tests use generated MariaDB databases and private directories in the isolated copy at `C:/Users/hp/AppData/Local/Temp/uts-phase3-implementation-c6t1byx1/project`. No fixtures were written to the active database.

| Command/check | Result |
|---|---|
| `node --import tsx --test tests/financial-reports.test.ts` initial | PASS, 11/11 including parent. |
| Expanded report run | PASS, 13/13. |
| Further report run with concurrent-snapshot/negative opening cases | PASS, 15/15. |
| Final `node --import tsx --test tests/financial-reports.test.ts` | PASS, **16/16**, zero failures/skips/cancellations; exit 0; 28.6 seconds. Includes batched summary parity, current snapshot consistency, 5,100-row limit fixture, 600-movement paging and native types. |
| `node --import tsx --test --test-concurrency=1 tests/customer-finance.test.ts tests/payment-settlement.test.ts tests/financial-reports.test.ts` | PASS, **56/56**, zero failures/skips/cancellations; exit 0; 67.4 seconds. Includes the expanded 16-test report suite and authoritative batch parity. |
| `node --import tsx --test --test-concurrency=1 tests/*.test.ts` | PASS, **218/218**, zero failures/skips/cancellations; exit 0; 1,125.3 seconds. The report suite was expanded during this long run; final report/affected finance paths were rerun separately as recorded above and below. |
| `node --import tsx tests/phase3-ui-acceptance.mts` | PASS, final all-five-kind run, exit 0; actual finance link, date labels, PDF/XLSX downloads, old bills, dishonour, mobile, employee firm export and global-only observer. |
| `npm run test:ui` complete existing acceptance | PASS, exit 0; finance, commercial/OCR, retained sources, linked lifecycle, PDF/Studio, responsive access and recovery. |
| `node --import tsx tests/phase1-restricted-ui.mts` | PASS, exit 0; taxed itemized creation and retained-PO editing without Settings/Studio/PO access. |
| `npm run typecheck` | PASS, client and server, exit 0. |
| `npm run build` | PASS, client and server, exit 0; existing bundle-size and Zod comment-annotation warnings remain. |
| Active database preservation | PASS: all 55 table counts/content hashes unchanged from the task baseline; no table added/removed. |
| Source preservation | Baseline 1,108 files; only the listed files changed/added; zero missing original files; test copy matches source. Final comparison repeated after report completion. |

Early browser execution found a real new filter stacking issue; the scoped rule corrected it. A later browser assertion switched identity via cookie without a full reload, leaving the old SPA state; the fixture now reloads on identity changes and its restricted/global-only assertions passed. An additional API rerun failed with a loopback ECONNRESET during fixture setup before report assertions. The test client now closes its HTTP connections between requests, and the next report run passed all 15 tests. An all-customer performance fixture initially omitted required parent directory rows and was rejected by its foreign key; the fixture now creates those parents and the constraint is unchanged. Typecheck caught grouped-query inference missing `customer_id`; explicit result annotations corrected it. No application timeout, financial formula, permission or PDF budget was relaxed.

## Known limits and closure readiness

Historical as-of reports, issued snapshots, replay, aging, due dates and payment terms are deliberately absent under the final decisions. Date-filtered current records do not recreate old balances or reversal-time flows. Reversed receipt summaries describe current state and original/latest receipt business date.

Each HTTP request is internally consistent; another page/export is a fresh on-demand request and may reflect intervening edits. Report section pagination shares the chosen page/page-size controls. Selector options follow the existing finance-safe customer lookup pattern. PDF retains the approved built-in font repertoire; unsupported glyphs fail rather than silently dropping text, while XLSX retains Unicode text. Rendering budgets and per-section export limits remain explicit.

**Phase 3 closure readiness: PASS for these on-demand current-state reports.** No unresolved failed final check remains. This is local verification, not hosting/deployment certification. All 55 active table fingerprints are unchanged; source preservation found only the nine existing-file changes and nine additions listed above, with no missing original files and matching test-copy application sources. `git diff --check` passed (Git only noted existing line-ending normalization). Phase 4 has not begun.


## Evidence

Evidence directory: `C:/Users/hp/AppData/Local/Temp/uts-phase3-implementation-c6t1byx1/`.

- `full-server.log` / `.exit`: 218 passing full-suite tests, exit 0.
- `finance-reports-complete.log` / `.exit`: final affected financial suites, 56 passing tests, exit 0.
- `reports-verified.log` / `.exit`: final 16-test report suite after export/scope hardening, exit 0.
- `browser-full.log` / `.exit`: unchanged complete existing acceptance, exit 0.
- `browser-phase3-verified.log` / `.exit`: final all-five-kind/admin/employee/observer report acceptance, exit 0.
- `browser-restricted-billing.log` / `.exit`: existing least-privilege billing acceptance, exit 0.
- `typecheck-final-complete.log` / `.exit`, `build-complete.log` / `.exit`: final typecheck and build, both exit 0.
- `active-before.json`, `active-preservation.json`, `baseline.json`, `source-preservation.json`: data/source preservation.

Expected authorization denials and injected-failure tests can log API errors. Assertions and saved process exit codes determine the results; these stderr messages are not silently treated as failed or passed assertions. Intermediate failed runs described above remain in the evidence directory.
