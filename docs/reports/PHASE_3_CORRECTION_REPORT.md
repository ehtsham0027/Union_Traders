# Phase 3 Targeted Correction Report

Date: 26 December 2026, Asia/Karachi. Scope: the three defects confirmed in `PHASE_3_CLOSURE_VERIFICATION.md`. No Phase 4 work, reporting redesign, financial formula change or active-data migration.

## Closure recommendation

**PASS for D1-D3 and the requested local Phase 3 correction scope.** All final required checks passed. The independently reported pagination, PDF layout and exported-firm identity defects are corrected, with permanent regressions. No known D1-D3 defect remains.

Read the requested Phase 3 architecture, implementation and closure reports and Phase 2 correction report, then inspected actual report DTOs, query/access service, router, PDF/XLSX renderers, React report component, DataTable and existing tests. The finalized current-state business rules take precedence over the architecture assessment's earlier replay/aging proposals. Existing reports remain unchanged as historical evidence; this document records the corrections.

## D1-D3 correction matrix

| Defect | Fresh before-fix reproduction | Targeted correction | Permanent verification |
|---|---|---|---|
| D1: shared report pagination | Real browser requested page 2 with nine account rows, then issued page 1 and returned to `1 / 2` because other sections had only 1-2 rows. | Independent page/page-size map keyed by report section. One authorized, repeatable-read request still gathers all sections using their respective offsets. The shared DataTable implementation is unchanged. | Real-browser unequal/empty section cases, independent page-size controls, later account/customer pages, filter-specific reset and full export; API pagination bounds and authorization tests. |
| D2: PDF cursor leakage | New layout regression failed before the patch: `Totals must start at page margin`, exit 1. | Explicit 38-point origin and full text width for non-table text; measured text/block/header heights before page breaks; measured repeated headers and row fit; existing portrait/font/colors/resource bounds retained. | Coordinate assertions, 60-row multi-page report, wrapped note/value, long heading, empty section, totals, repeated headings, A4 dimensions and raster inspection. |
| D3: missing exported firm identity | Fresh authorized zero-row export retained the firmId in API filters, but PDF text and parsed Excel sheets contained neither selected firm name nor ID. | Shared nullable `firm: {id,name}` metadata populated only after report/source/firm authorization, in the same database snapshot. Both exporters render the name and ID explicitly, even with no detail rows. | API/PDF/native-XLSX tests for empty results, both firms, restricted employee export, foreign-firm denial and nonempty/mixed-firm isolation. |

Before-fix evidence: `before-ui.log`/`.exit`, `before-pdf.log`/`.exit` and `before-scope.log`/`.exit` in `C:/Users/hp/AppData/Local/Temp/uts-phase3-corrections-2ijbwt4n/`. The browser and scope reproduction tools exit 0 when they successfully prove the defect; those are not pre-fix requirement passes. The PDF regression exits 1 because the expected correct layout is absent. These runs used unmodified application code in a new isolated copy before applying the corrections.

## Exact changed files

Six existing files changed relative to the starting working tree:

1. `src/components/FinancialReports.tsx` - independent section pagination and filter-specific reset.
2. `server/src/shared/financial-reports.ts` - allowlisted section keys, pagination type and authorized firm metadata.
3. `server/src/services/financial-report.service.ts` - bounded per-section pagination and post-authorization firm lookup.
4. `server/src/services/financial-report-pdf.service.ts` - measured full-width text, section/header pagination and explicit firm identification.
5. `server/src/services/financial-report-export.service.ts` - selected firm name/ID in XLSX metadata.
6. `server/tests/financial-reports.test.ts` - permanent D1/D3 API/export regressions.

Three files added:

7. `server/tests/financial-report-layout.test.ts` - permanent D2 layout/coordinate regression and visual artifact generation.
8. `tests/phase3-corrections-ui.mts` - permanent real-API browser regression for D1.
9. `PHASE_3_CORRECTION_REPORT.md` - this report.

No dependency, migration, schema/index, accounting/mutation service, allocation planner, permission service, common DataTable, stylesheet, navigation, Studio/commercial template, worker runner/limits or Bill/Invoice/DC renderer was changed. The original dirty working tree was preserved.

## Pagination implementation and date semantics

The frontend keeps each section's `{page,pageSize}` independently. The report request includes a bounded JSON `pagination` map with the eight fixed section keys. Invalid JSON, unknown keys, pages outside 1-1,000,000 and page sizes outside 1-100 are rejected. Legacy top-level `page`/`pageSize` remain supported as defaults for API compatibility. Each section overrides only its own LIMIT/OFFSET; aggregation, count, filtering and authorization retain their existing ordering.

All sections/totals are still queried within the existing single repeatable-read transaction. There are no independently merged stale section responses and no new report storage. A page change refreshes the complete report at one consistent current snapshot with independently selected section offsets. Exports retain all authorized filtered rows regardless of UI page/page size, subject to the existing 5,000-row-per-section bound.

Reset policy:

- Section page-size/clamp/navigation changes update only that section.
- Customer or report-type changes reset pages for all affected report sections, preserving chosen sizes.
- Date changes reset date-filtered sections; current customer-balance pages stay in place because those balances are explicitly not date-filtered.
- Firm changes reset bill/category/allocation pages; unrelated global account sections retain their settings while hidden.

Short or empty sections can clamp their own page to 1 without resetting another section. The existing DataTable behavior was preserved for the rest of the application. CAB/OBB remain separately labelled current all-firm values; date-filtered ledgers still omit unsupported historical opening/closing/running balances.

## PDF and Excel details

The PDF text helper explicitly sets the left margin, full content width and left alignment for headings, metadata, notes and totals. It measures text in the selected existing font/size before deciding whether a new page is required. Section introductions reserve their actual combined height plus the measured table header. Headers measure wrapped column labels; continuation pages repeat the section title/header. Oversized rows/text fail within the existing page limits rather than silently changing paper size or truncating content. Fonts, sizes, navy/light fills, portrait A4 and footer style remain.

The permanent PDF fixture contains 60 old bill rows at 1.01, a long wrapped note, a deliberately long section title, an empty category section, a wrapped cancellation value and totals. It verifies all 60 bill dates, 60.60 totals, repeated headings, text positions inside page margins, non-table titles/totals at x=38, footer separation and A4 portrait geometry. The corrected fixture produced three pages. First/last pages were rendered with PyMuPDF and visually inspected: long headings and totals use the full width, table rows remain readable and wrapped values/empty sections transition correctly. Rendering evidence: `fixed-pdf-first.png`, `fixed-pdf-last.png` and `project/server/artifacts/phase3-corrections/financial-layout.pdf` / `financial-layout-positions.json`.

Firm metadata is read through `uts_firms` only after the existing Reports/Customer Finance/Transactions and firm Read checks. The normal export permission check/recheck remains unchanged. Global reports use `firm: null` and retain the all-firm/authorized-detail label. Firm-specific PDF headers display `Firm: name (id)`; the native workbook Report worksheet has explicit `Firm` and `Firm ID` rows. Both remain present for zero-row reports. No unauthorized firm lookup result is serialized. Excel continues using literal text, typed money/dates and exact-string fallback for large values; no CSV path or dependency was added.

## Permanent regression coverage

`tests/phase3-corrections-ui.mts` installs a generated database and drives the actual application/API in Chrome. It creates unequal sections (34 account movements, 32 advances, a short receipt section), advances the account to page 2 without a reset, advances another section independently, changes only the advance page size to 10 and verifies account page 2 survives. It parses a real Excel download and checks all 34 movements/32 advances are present, irrespective of displayed pages. A date filter creates empty receipt/category sections while account page 2 remains usable. It creates enough customers for summary page 2 and verifies a date change preserves that unaffected customer page. No JavaScript page errors were reported.

`server/tests/financial-reports.test.ts` adds two regression cases:

- Independent account/advance page offsets/sizes, empty receipt sections, strict pagination validation, restricted scope and complete XLSX output.
- Authorized firm identity through API/PDF/XLSX, empty results for both firms as Super Admin, authorized employee firm export, denial of the other firm and employee-global export policy, and nonempty mixed-firm filtering. Global metadata remains null rather than enumerating firms.

`server/tests/financial-report-layout.test.ts` adds the coordinate/geometry/readability fixture described above. It fails on the original renderer and passes on the corrected renderer. All these tests are permanent repository files and the exact runnable commands are listed below.

The unchanged report tests additionally verify current CAB/OBB equality, canonical counting, category totals, corrections/deletions/reconciliation, full dishonour, negative balances, current-state date labels, source-module restrictions, snapshot concurrency, typed/formula-safe native Excel, export limits and large-data paging. Phase 1/2 financial regressions exercise the unchanged financial mutation/auditing/allocation behavior.

## Executed verification

All commands ran in `C:/Users/hp/AppData/Local/Temp/uts-phase3-corrections-2ijbwt4n/project`; server test commands use its `server` directory. Dependencies were reused through a node_modules junction; no package installation or active application startup was performed. Isolated fixtures create/drop only generated test databases/private directories.

| Command/check | Final result |
|---|---|
| Before-fix `node --import tsx tests/phase3-independent-ui.probe.mts` | Defect reproduced; exit 0, request pages `1,1,2,1`; later rows inaccessible. |
| Before-fix `node --import tsx --test tests/phase3-export-scope.probe.ts` | Defect reproduced; 2/2 reproduction assertions including parent, exit 0; selected identity absent in both formats. |
| Before-fix `node --import tsx --test tests/financial-report-layout.test.ts` | Expected FAIL, 0/1, exit 1; totals inherited the wrong horizontal origin. |
| `node --import tsx --test --test-concurrency=1 tests/financial-report-layout.test.ts tests/financial-reports.test.ts` | PASS, 19/19, zero failures/skips/cancellations; exit 0; 80,827.3086 ms. |
| `node --import tsx --test --test-concurrency=1 tests/customer-finance.test.ts tests/payment-settlement.test.ts tests/financial-reports.test.ts tests/financial-report-layout.test.ts` | PASS, 59/59, zero failures/skips/cancellations; exit 0; 232,865.178 ms. |
| `node --import tsx --test --test-concurrency=1 tests/*.test.ts` | PASS, **226/226**, zero failures/skips/cancellations; exit 0; **1,366,270.6626 ms**. |
| `node --import tsx tests/phase3-corrections-ui.mts` | PASS, exit 0; permanent unequal/empty section, page-size, filter-reset, all-customer and complete export regressions. |
| `node --import tsx tests/phase3-ui-acceptance.mts` | PASS, exit 0; existing five-report/admin/employee/global-observer/mobile/export/dishonour browser acceptance. |
| `node --import tsx tests/phase1-restricted-ui.mts` | PASS, exit 0; existing least-privilege taxed creation/retained-PO editing without Settings/Studio/PO disclosure. |
| `npm run test:ui` | PASS, complete unchanged real-API browser acceptance; exit 0, including finance, commercial/OCR, linked lifecycle, Studio, responsive permissions and recovery. |
| `npm run typecheck` | PASS, client/server, exit 0. |
| `npm run build` | PASS, client/server, exit 0; existing chunk-size/Zod annotation warnings remain. |
| Actual PDF rendering and XLSX metadata | PASS, coordinate assertions, raster inspection and parsed native-workbook identity/financial rows. |
| Active database preservation | PASS: all 55 table counts/content hashes unchanged, including migration bookkeeping. |
| Existing source preservation | PASS: six authorized existing-file changes, three additions including this report, no missing files or other original source changes; execution-copy application/test files match. |
| `git diff --check` | PASS, exit 0; existing line-ending normalization warnings only. |

The before-fix failing assertion was retained as evidence and passes after the correction; no assertion, timeout, database constraint or worker budget was relaxed. There was an initial patch-context mismatch when editing the long React line; it applied no change and the intended replacements were then applied explicitly. No final failed check was waived. Final log/exit pairs are retained in the evidence directory, including `focused`, `finance-payment-reports`, `full-server`, `browser-corrections`, `browser-phase3`, `browser-restricted`, `browser-full`, `typecheck` and `build`. Expected negative-authorization/synthetic-failure stderr is evaluated by assertions and process exit codes.

## Preservation and financial integrity

The starting inventory hashed 1,118 existing project files, excluding dependencies, generated/cache/output directories, private data and .env secrets. The final comparison found exactly the six modifications and three additions listed above, with no missing original file and no unrelated change; 1,112 starting files remain byte-identical. The eight application/test correction files match the execution copy. A separate critical-file check confirms 29 accounting, allocation, authorization, commercial rendering, common UI and migration files are unchanged. Existing browser/server tests refreshed 21 generated Studio sample artifacts in the external copy only; their exact paths are recorded in source-preservation.json, with no application-code mismatch.

A standalone connection used the established encrypted configuration loader, SET SESSION TRANSACTION READ ONLY, a consistent snapshot, sorted row-content hashes and rollback. Before/after fingerprints for all 55 active database tables, including the migration ledger, are identical. No active reset, migration, export audit, customer/firm/user/transaction or other master mutation occurred. Test mutation/export auditing was confined to generated isolated databases. Preservation evidence: baseline.json, preserved-critical-files.json, source-preservation.json, active-before.json, active-after.json and active-preservation.json in the external evidence directory.

Accounting formulas and source mutation services are unchanged: CAB = signed opening + active advances - active actual receipts; OBB = active canonical bills - active cash allocations - active deduction allocations. The allocation planner remains deductions first, then cash, selected bills only, oldest selected first. No approval/posting/draft workflow, report snapshots, historical replay, aging, payment terms or due dates were introduced. Existing current-state filters, old outstanding bills, receipt reversals, cheque dishonour and immediate transactional auditing remain authoritative.

## Remaining limits and stop point

Current reports remain on-demand projections, not historical as-of balances. Another request/page/export may reflect later mutations; one request retains a consistent snapshot. The added pagination map affects section offsets, not accounting scope. Existing font repertoire, bounded PDF workers and per-section export limits remain; this task does not expand them. All financial-report browser regressions have explicit runnable commands above; no new general test framework or workflow was introduced.

**Phase 3 closure recommendation: PASS.** The three confirmed closure defects are resolved and the requested regressions passed. Phase 4 has not started; any future Phase 4 implementation remains a separate task.

Pre-existing server tests bearing Studio phase numbers exercise existing functionality; they do not introduce new Business Phase 4 work.

Stop at this correction report. No Phase 4 implementation, deployment, active database reset or real master-data mutation was performed.

