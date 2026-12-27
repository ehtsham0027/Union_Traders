# Phase 3 Independent Closure Verification

Date: 26 December 2026, Asia/Karachi. Scope: Customer Ledgers, Statements and Financial Reports. **Read-only verification; no application correction or Phase 4 implementation.**

## 1. Overall verdict

**FAIL — Phase 3 is not ready for closure or Phase 4.** Independent checks confirmed three defects:

| ID | Severity | Confirmed defect | Closure consequence |
|---|---|---|---|
| D1 | High, functional | A short report section resets the shared page to 1, preventing navigation to later rows in larger sections. | Required paginated report browsing fails with ordinary multi-section data. |
| D2 | Medium | PDF totals and following section headings inherit the last table column's horizontal position and wrap into a narrow strip. | Multi-page files are genuine and numerically correct, but report readability is defective. |
| D3 | Medium | PDF/XLSX metadata omit the selected firm's identity. An empty firm-filtered report does not identify which firm was selected. | Exported selected-filter/scope information is incomplete. |

Financial calculations, runtime regeneration, tested authorization boundaries, native workbook types, export permission revocation and the existing regression checks passed. Those passes do not override independently reproduced UI/export defects. No confirmed financial arithmetic error or unauthorized cross-firm disclosure was found in the executed cases. This is evidence for the tested cases, not a claim of exhaustive absence of other defects.

Only `PHASE_3_CLOSURE_VERIFICATION.md` was created in the repository. All probes, generated files, build output and test logs are outside the repository. No defect was fixed.

## 2. Method and requirements matrix

Read `PHASE_3_ARCHITECTURE_ASSESSMENT.md`, `PHASE_3_IMPLEMENTATION_REPORT.md`, `PHASE_2_CORRECTION_REPORT.md` and `PHASE_2_ALLOCATION_POLICY.md`. The final business decisions supersede the assessment's earlier capture/replay, aging and CSV proposals. Source and fresh execution, rather than report claims or previous logs, determine this verdict.

Inspected the report DTO, queries, access policy, router, Excel/PDF renderers, worker integration, frontend tables and filters, authoritative finance/payment services, allocation planner, canonical mutation/reconciliation code and module/firm authorization. Existing tests were rerun. Additional scenarios reused isolated installation/login helpers but used independently written assertions and direct SQL/decimal calculations. No application file was patched in either the repository or verification copy.

Evidence root: `C:/Users/hp/AppData/Local/Temp/uts-phase3-independent-qt_802hk/`. Execution copy: `project/`. Every test installation uses its own generated database/private directory. The active installation was inspected only through standalone read-only consistent SQL snapshots; application startup/migrations were not invoked against it.

| Requirement | Result | Independent evidence |
|---|---|---|
| Generate from current authoritative records on demand | PASS | Source queries current operational tables; initial/regenerated reports compared across 20 recorded customer states. |
| Edits, opening corrections, advance transfers/deletes and receipt changes affect subsequent reports | PASS | Independent mutation/regeneration probes and direct SQL comparisons. |
| Bill reduction/deletion/restoration and settlement reconciliation | PASS | Cash released, deductions cancelled and restored debt compared after every operation. |
| Full cheque dishonour; repeated requests have no duplicate effect | PASS | CAB/OBB restore; retained reversal count unchanged after repeated dishonour. |
| No saved reports/replay/capture system | PASS | Report service is a read projection; export audit records metadata, not report snapshots. No new report migration. |
| No aging/terms/overdue calculations | PASS | Source inspection plus old/future-bill runtime cases. |
| Every active positive-outstanding bill, regardless of age | PASS | Bills dated 1800/1900/1960 included without an implicit cutoff; future bills included unless explicitly filtered. |
| Customer Account Ledger | PASS, API/calculations | Signed openings, increases/decreases, active advances/receipts and explicit retained-current-state cumulative balance. |
| Bill Settlement Ledger | PASS, API/calculations | Canonical identities, partial/full/unsettled rows, cash, active categories and cancellation reasons. Browsing/PDF affected by D1/D2. |
| Customer Statement | PARTIAL | CAB and OBB separate; permitted movements, receipts and bills correct. D1/D2/D3 remain. |
| Outstanding Bills | PASS, API/calculations | Authorized canonical rows and full filtered totals; explicit dates only. Multi-section browsing affected by D1 where counts differ. |
| Financial Summary | PASS, API/calculations | Batched customer values match authoritative finance; authorized advances/receipts/categories/current reversal states. Browsing/PDF affected by D1/D2. |
| Canonical debt counted once | PASS | Operational SQL uses canonical transactions; Bill/Invoice/DC do not multiply debt. |
| Deductions first, selected-only, oldest selected first | PASS | Reversed selection order across firms still places deductions on the oldest selected bill; older unselected bill stays unpaid. |
| Preserve excess unallocated cash | PASS | Exact excess and released cash verified before/after corrections. |
| Honest date/running-balance semantics | PASS | Filtered movements omit running/opening/closing calculations; current CAB remains separately labelled. |
| Authorization before aggregation/pagination | PASS, tested scopes | Restricted totals/row counts, foreign firm denial, missing source grants and deleted-bill projections checked directly. |
| Super Admin global exports; employee explicit authorized firm export | PASS | Direct API and browser checks; employee global downloads denied even with both firms assigned. |
| Recheck download permissions | PASS | Controlled firm Export revocation after report acquisition returned 403 and no PDF bytes. |
| PDF and native XLSX only for new reports | PASS | Parsed formats/MIME; CSV rejected. Existing commercial CSV remains untouched. |
| PDF readable multi-page layout | FAIL | D2; visual raster and extracted text positions establish the failure. |
| Export selected-filter identification | FAIL | D3; explicit API firmId missing from both generated files. |
| Indexed/paginated API and larger datasets | PASS, backend | 100-row customer page, 600 advance movements, export overflow and EXPLAIN checks passed. |
| Usable UI pagination with differing section sizes | FAIL | D1; browser requests page 2, then automatically returns to page 1. |
| Preserve Phases 1–2 and existing documents/Studio | PASS (existing regressions) | Fresh full suite, finance/payment suites, complete existing browser acceptance, restricted billing and builds. |
| Application source and active data unchanged | PASS | Preservation evidence in section 9. |

## 3. Independent financial calculation evidence

Calculations used DECIMAL SQL aggregates and `decimal.js`, independently of the report service. Results were also compared with the existing finance API. For each recorded state, **all five report kinds** were queried and their current summary values checked.

- CAB = signed opening + active advances - full active actual receipts.
- OBB = active canonical bill amounts - active cash allocations - active deduction allocations.
- Unallocated cash = active actual receipts - active cash allocations.
- Allocation sums joined active receipts and non-deleted canonical bills; cancelled rows were excluded.

### Signed openings and date extremes

Each customer received an active advance of 0.02 dated 1961, a receipt of 0.01 dated 2099, and two unpaid bills totaling 0.07 dated 1900 and 2099. Opening date was 2050.

| Opening | Advances | Actual receipt | Expected/observed CAB | Expected/observed OBB | Unallocated cash |
|---:|---:|---:|---:|---:|---:|
| 123.45 | 0.02 | 0.01 | 123.46 | 0.07 | 0.01 |
| -123.45 | 0.02 | 0.01 | -123.44 | 0.07 | 0.01 |
| 0.00 | 0.02 | 0.01 | 0.01 | 0.07 | 0.01 |

Both old/future unpaid bills appeared without date filters. A 1960–1962 account filter returned only the 0.02 movement; it did not change current CAB or invent a historical opening/closing balance.

### Multi-bill allocation and runtime corrections

Opening 100,000. Selected bills: 100 dated 1900 in firm A and 200 dated 2026 in firm B. An older **unselected** bill of 50 remained unpaid. Submitted selection listed the newer bill first. Receipt: 500 actual cash, 25 Tax and 30 Discount.

| State | Actual receipts | Active cash allocated | Active deductions | Unallocated cash | CAB | OBB |
|---|---:|---:|---:|---:|---:|---:|
| Initial settlement | 500.00 | 245.00 | 55.00 | 255.00 | 99,500.00 | 50.00 |
| Delete oldest selected bill | 500.00 | 200.00 | 0.00 | 300.00 | 99,500.00 | 50.00 |
| Restore that bill | 500.00 | 200.00 | 0.00 | 300.00 | 99,500.00 | 150.00 |
| Reduce newer bill to 150 | 500.00 | 150.00 | 0.00 | 350.00 | 99,500.00 | 150.00 |
| Edit receipt: cash 550, Withholding 20, only newer bill selected | 550.00 | 130.00 | 20.00 | 420.00 | 99,450.00 | 150.00 |
| Reverse edited receipt | 0.00 | 0.00 | 0.00 | 0.00 | 100,000.00 | 300.00 |

Initial per-bill values: oldest selected bill received all 55 deductions then 45 cash; newer bill received 200 cash. Categories remained Tax 25/Discount 30. No allocation reached the older unselected bill. Restoration did not reactivate cancelled allocations. Cancellation/reconciliation reasons appeared separately from active financial totals. The existing report suite also verifies partial settlement, negative CAB and correction categories.

### Advances, opening correction and dishonour

An advance of 100.10 raised customer A's CAB to 100,100.10. Editing/transferring it to customer B at 201.25 restored A to 100,000 and raised B to 100,201.25. Correcting B's opening to -1.25 gave CAB 200.00; deleting the advance left -1.25. Subsequent reports reflected each change without historical replacement movements.

For an 80 bill, a 60 cheque and 10 Tax produced CAB 99,940 and OBB 10. Dishonour restored CAB 100,000 and OBB 80; categories became empty and receipt state became Dishonoured. Repeating dishonour returned successfully without adding another reversal or changing balances.

Raw independently recorded states: `independent-financial-evidence.json`.

## 4. Runtime/date/concurrency semantics

The current report service reads authoritative records rather than stored export content. Opening/advance/receipt edits replace current content; deleted advances and reversed/dishonoured receipts stop affecting current CAB. Bill corrections and reconciliation update active allocations/debt for the next report.

Date filters use the latest business date of each source: account movements use opening/advance/receipt dates; bill/category/settlement sections use bill dates; receipt-state summaries use receipt business dates, not reversal timestamps. Current customer balance columns are explicitly unaffected by movement dates. Unfiltered cumulative account balances are labelled a **current-state retained-record projection**, not historically known balances. Filtered ledgers omit unsupported running/opening/closing calculations. Future-dated active records remain part of current operational balances.

Controlled independent probe: establish a repeatable-read snapshot, commit an advance transfer through the real mutation API, then generate a report inside the retained snapshot. It still showed the original owner's 12.34 advance and matching detail. New HTTP reports showed 0 for the old owner and 12.34 for the new owner. The existing report regression separately commits a receipt during a retained snapshot and checks that the next request sees it. Routes explicitly collect each report/export in a repeatable-read transaction. Cross-request pagination/export intentionally takes fresh snapshots; historical replay is not claimed.

## 5. Permissions and disclosure

| Actor/capability | Observed behavior |
|---|---|
| Super Admin | All five report kinds; global PDF/XLSX; authorized deleted-bill receipt history. |
| Employee with all financial source modules and both firms Read/Export | Both firms' authorized detail; explicit-firm exports work; global export denied. |
| Single-firm employee | Global finance totals retained; foreign bill IDs absent; firm-filtered counts/totals contain one authorized bill; foreign firm filter denied. |
| Employee without Payments View | No receipt IDs/allocations/categories through statement/summary; receipt drill-through denied; employee exports denied. Authorized bill financial aggregates retain existing Transactions/Finance semantics. |
| Employee without Transactions View | No bill IDs or allocation/category detail; settlement/outstanding and explicit firm access denied. Payments-granted global receipt metadata follows the existing Payments policy. |
| Reports + Customer Finance observer, no firm assignments | Current global CAB/OBB only; no bill/receipt/allocation/category identities; account/settlement/outstanding/drill/export denied. |
| Employee without Recycle Bin View | Deleted bill IDs absent from report rows and receipt drill-through; selected history/reversals withheld for protected bill scope. |
| Reports-only or Finance-only | Report/options/export/receipt alias denied by the existing permanent API suite rerun. |

Mixed-firm receipt history was tested directly: authorized allocations can remain visible, but foreign selected bill IDs and protected reversal snapshots are withheld. The report receipt alias additionally strips raw `before_values`/`after_values`. A full authorized Super Admin control retained deleted-bill identity access. Optional customer contacts are source/directory gated in source; the existing export route also rechecks contact authorization after rendering.

The global finance exception legitimately exposes current aggregate cash/deductions/CAB/OBB; it does not grant bill IDs or payment/audit events. Source module and readable-firm filters precede bill aggregation/counting/page selection. No authorization failure in the executed tests was waived. The Phase 2 correction tests independently rerun historical/deleted/mixed-firm audit/activity restrictions and migration interruption recovery in isolated databases.

Export revocation probe observed completion of the report's final category query, eagerly revoked that exact isolated employee's firm Export grant, then awaited the response. Result: **403**, no `%PDF-` response. This exercises the live post-render authorization path, rather than merely denying a user who lacked rights at request start. Other post-render revocation combinations were inspected in source rather than exhaustively fault-injected.

## 6. PDF and Excel verification

**Formats and parity:** fresh downloads for all five report kinds parsed as PDF and native OOXML XLSX. Excel's ZIP signature and workbook structure, MIME types, dates, financial cells and permitted rows were checked. Export requests used a different UI page/page size and still included the full authorized filtered sections. Each DTO cell was compared with the parsed workbook on the independently created fixture. PDF text contained the report title/current CAB; employee firm files omitted foreign bill identities and global receipt/account sheets.

**Excel safety:** money was numeric when precision permitted; dates were native Date cells. Literal values beginning `=`, `+`, `-`, `@`, a tab followed by `=`, and a URL stayed string cells, without formulas or hyperlink objects. A deliberately large renderer DTO value `999999999999999.99` remained exact text. This is a renderer precision test, not a claim that a single API receipt may exceed its monetary validation bound. The permanent regression also round-trips a large bill amount. Negative numeric CAB was verified by the permanent suite. No CSV was added to the financial export route; CSV requests return 400.

**Limits/performance:** the existing report suite creates an over-limit movement dataset and asserts 422 before export truncation, checks a 600-movement page/export and bounded query counts, a 100-customer page, authoritative batch parity, and an existing customer index through EXPLAIN. These were freshly executed. They establish those fixture sizes, not an unlimited production throughput guarantee.

**Multi-page PDF:** independently generated settlement export with 60 bills at 1.01 each produced four A4 portrait pages. PDF parsing and extracted coordinates showed all 60 bill dates, correct 60.60 total, repeated table headings, page numbers and in-bounds text. However, visual rendering of the last page revealed D2. Text presence/page geometry alone did not establish readability. A separate layout assertion expecting a heading near the left margin failed at x=501.582222 points. The PDF retains approximately 56 points of text width for that heading and splits words across lines. The following section starts at x=299.64 instead of the page text margin.

**Scope metadata:** an explicit-firm statement with no bills contains the firmId in its authorized API DTO. Neither parsed PDF text nor any Excel worksheet contains that firm's ID or name. Only the generic `Authorized firm-specific detail` label is retained. D3 is confirmed in both formats.

Artifacts: `independent-multipage.pdf`, `independent-pdf-positions.json`, `independent-multipage-last.png`, `pdf-layout-negative.log`, and `independent-empty-firm.pdf/.xlsx/.json`.

## 7. Commands and exact results

Commands ran in the external copy; server tests use `project/server`, browser/type/build commands use `project`. `*.probe.ts` files are external verification additions and are not included in `tests/*.test.ts`. Every final success row has a saved exit file; expected API-denial and synthetic-failure stderr was evaluated by assertions, not ignored.

| Command/check | Fresh result |
|---|---|
| `node --import tsx --test --test-concurrency=1 tests/*.test.ts` | PASS, **223/223**, zero failures/skips/cancellations; exit 0; **1,091,319.7383 ms** (about 18.2 minutes). |
| `node --import tsx --test tests/financial-reports.test.ts` | PASS, 16/16, zero fail/skip/cancel; exit 0; 27,607.388 ms. |
| `node --import tsx --test --test-concurrency=1 tests/customer-finance.test.ts tests/payment-settlement.test.ts tests/financial-reports.test.ts` | PASS, 56/56, zero fail/skip/cancel; exit 0; 124,919.7811 ms. |
| `node --import tsx --test tests/phase3-independent.probe.ts` | Final independent financial/security/export/snapshot probes PASS, 10/10 including parent, zero fail/skip/cancel; exit 0; 55,131.5712 ms. |
| `node --import tsx --test tests/phase3-export-scope.probe.ts` | Reproduction assertions PASS, 2/2 including parent; exit 0; confirms D3's missing firm metadata, not successful requirement compliance. |
| `node --import tsx --test tests/phase3-pdf-layout.probe.ts` | **FAIL, 0/1, exit 1**, expected left-margin heading; actual x=501.582222. Confirmed D2 remains unfixed. |
| `npm run test:ui` | PASS, complete existing real-API browser acceptance; exit 0. Finance, commercial/OCR/linked lifecycle, PDF/Studio, responsive permissions and recovery assertions completed. |
| `node --import tsx tests/phase3-ui-acceptance.mts` | PASS, exit 0; five report types, actual downloads, date labels, old bills, dishonour, employee firm export and global-only observer. |
| `node --import tsx tests/phase1-restricted-ui.mts` | PASS, exit 0; itemized taxed bill without Settings/Studio, retained-PO editing without PO/OCR disclosure. |
| `node --import tsx tests/phase3-independent-ui.probe.mts` | Reproduction assertions PASS, exit 0; **confirms D1**, API page 2 returns nine account rows, browser resets to `1 / 2`. This is a product failure. |
| `npm run typecheck` | PASS, client/server; exit 0. |
| `npm run build` | PASS, client/server; exit 0. Existing >500 kB bundle and Zod annotation warnings remain. |
| Read-only active database fingerprints | PASS, all 55 tables identical before/after. |
| Source/test-copy preservation | PASS: all 1,117 starting repository files unchanged; this report is the sole addition. No application-code mismatch in the execution copy; 21 existing generated Studio sample artifacts were refreshed there by the executed tests. |
| `git diff --check` | PASS, exit 0; line-ending normalization warnings only. |

The original permanent tests pass but miss D1's unequal section counts and D2's visual text width. No existing assertion or timeout was changed to obtain a pass.

Final logs/exit files: `full-server`, `reports-focused`, `finance-payment-reports`, `browser-full`, `browser-phase3`, `browser-restricted`, `typecheck`, `build`, `independent-probes-verified`, `independent-ui-final`, `export-scope` and `pdf-layout-negative` in the evidence root. Preservation JSON files contain only fingerprints/counts or synthetic fixture evidence, not database credentials.

Temporary verification-fixture failures are retained in evidence: the first PDF cleanup used an unavailable `pdf.destroy()` method; corrected to its loading task's destroy method after layout assertions had already passed. The first revocation fixture selected the latest user by second-resolution timestamp and then used a lazy Knex update; corrected to identify the exact newly created user and eagerly execute the update before awaiting the export. The first UI probe had a duplicate local identifier and did not execute. These are external probe corrections only. Final corrected independent checks passed, while the separate PDF layout requirement assertion intentionally remains failed. Initial probe logs are not claimed as security or product failures.

## 8. Confirmed defects and required corrections

### D1 — Shared pagination makes later report rows unreachable

**Severity: High functional; closure blocker.**

Reproduction: create 31 extra advances on the browser fixture, producing 34 account movements and 32 advances, while bill/receipt/category/allocation sections have 1–2 rows. Open Customer Statement at 25 rows/page and click the account section's Next page. API returns account page 2 with nine rows. The browser then issues page 1 and displays `1 / 2` again. Observed request pages: `1, 1, 2, 1`. A valid backend page cannot remain displayed.

Cause: [FinancialReports shared page state](../../src/components/FinancialReports.tsx#L15) and [every section using the same setter](../../src/components/FinancialReports.tsx#L35). The existing [DataTable page clamp](../../src/components/DataTable.tsx#L49) resets pages above that table's own page count. A short/empty section therefore resets all sections. The existing table's normal behavior becomes incorrect when reused this way.

Required correction: give sections independent pagination, or define a coherent report-level page policy that does not let short sections clamp larger sections. Preserve server-side authorized pagination and exports. Add browser regressions with unequal counts, empty sections and multiple customer pages. No correction was made here.

Evidence: `independent-ui-final.log`, `independent-ui-pagination.json`, `independent-ui-pagination.png`.

### D2 — PDF cursor state corrupts section layout

**Severity: Medium; closure blocker for required readable PDFs.**

The four-page 60-bill export has correct values/rows, but totals and the next heading appear at x=501.582222, leaving approximately 56 points for text. `Authorized active deductions by category` splits into fragments such as `Authorize`, `d active d` and `eduction`. The following section begins at x=299.64. Visual raster inspection confirms the defect; all text merely being inside the page is insufficient.

Cause: [text helper](../../server/src/services/financial-report-pdf.service.ts#L10) does not restore a full-width text origin. [Table header/row calls](../../server/src/services/financial-report-pdf.service.ts#L20) change PDFKit's cursor to each cell; the last column's x survives. [Section totals](../../server/src/services/financial-report-pdf.service.ts#L27) and subsequent section headings reuse that cursor. Fixed room estimates also do not measure the accidentally narrowed text.

Required correction: explicitly set origin/width for non-table text, measure its actual height for page breaks, and verify totals/section transitions on real multi-page statements/settlement/summary reports. Keep portrait A4 and existing worker/resource bounds. Add visual/position tests, not just PDF signature/text-substring checks. No correction was made here.

### D3 — Selected firm filter absent from exported report identification

**Severity: Medium; incomplete financial report scope metadata.**

An authorized firm-filtered statement with zero bills exports successfully, but neither file contains the selected firm ID/name. A recipient cannot distinguish which firm's empty report it is. Nonempty bill rows may incidentally show a firm name; they do not replace explicit selected-filter metadata.

Cause: [Excel metadata](../../server/src/services/financial-report-export.service.ts#L19) includes scope/customer/from/to but omits `report.filters.firmId`. [PDF header](../../server/src/services/financial-report-pdf.service.ts#L12) has the same omission. The API DTO does retain the explicit firm filter.

Required correction: carry an authorized firm identifier and display label in the same consistent report DTO, and render the selected firm explicitly in PDF and XLSX metadata even when all sections are empty. Preserve generic all-firm versus authorized-detail labels and source/firm checks. Add zero-row, multi-firm and employee-scope parity tests. No correction was made here.

## 9. Preservation and verification limits

Original repository: SHA-256 comparison of 1,117 starting project files found zero changed or missing files. This report is the sole addition. Generated/dependency/secret directories (`node_modules`, `.git`, `.tmp`, `artifacts`, `dist`, `private-data`, virtual environments, coverage, caches and `.env*`) were excluded from this project-source inventory. Active data was independently checked below. The execution copy has no application-code changes: 21 pre-existing generated Studio sample images/PDFs/fixture text files under `docs/smart-document-studio/samples/phase4/` (18 files) and `server/docs/smart-document-studio/samples/phase5b/` (three PDFs) were refreshed by the unchanged browser/server suites, entirely outside the repository. Their exact paths are retained in `source-preservation.json`. The other original copied files match their starting hashes. Additional external probe files are intentionally outside the original inventory.

Active data: a standalone connection loaded existing encrypted configuration through the established implementation, set the session transaction to READ ONLY, opened a consistent snapshot, selected all rows of each table, hashed sorted serialized rows, rolled back and closed. Before/after counts and hashes for **all 55 tables match**, including migration bookkeeping. No table was added, removed or changed. No active reset, seed, migration, export audit or real master mutation was performed. Isolated test fixtures and exports affected generated test databases only.

Existing allocations, deduction order/revisions, immediate mutation auditing, reconciliation, cheque behavior and commercial/Studio functionality were exercised by the fresh regression suite. Existing test names mentioning older Studio phases refer to pre-existing tests; no new business Phase 4 work was undertaken.

Limits: current reports are not historical as-of reconstructions; this is required behavior, not a defect. Different requests can reflect intervening mutations. PDF font/resource limits and 5,000-row-per-section export limits remain. The large-value Excel test uses an explicit DTO for precision fallback. Authorization results cover the matrix and probes documented here; not every possible mid-render permission/ownership mutation was exhaustively injected. No load benchmark against the active database or production deployment certification was attempted.

## 10. Closure and Phase 4 readiness

**Phase 3 closure: FAIL. Phase 4 readiness: NOT READY.** Correct D1–D3 in a separately authorized implementation task, add permanent regressions for the exact reproductions, rerun financial/security/export and browser checks, and independently reverify closure. Retain the passing accounting formulas, current-state date semantics, authorization policy and existing document/Studio infrastructure.

This verification stops with this Markdown report. No application source/data fix and no Phase 4 implementation were performed.

