# Phase 2 Correction Report

Date: 26 December 2026, Asia/Karachi. Scope: targeted implementation of D1-D4 from the independent Phase 2 closure verification. No Phase 3 work.

## Closure recommendation

**PASS for the requested local Phase 2 correction scope.** D1-D4 are corrected with permanent regression coverage. The full server suite passed 207 tests, the final affected authorization/business/correction rerun passed 25 tests, complete and restricted browser acceptance passed, and typecheck/build passed. Historical submission order that was never retained remains explicitly unrecoverable; it is labelled and protected against unchanged-save redistribution.

The Phase 1 correction report, Phase 2 allocation policy, implementation report and independent closure report were read against the actual source. Original reports remain unchanged. The final allocation policy is **DEDUCTIONS FIRST, THEN CASH**, only selected bills, oldest bill date then canonical ID. Accounting formulas, immediate Save effects, UI, fonts, commercial layouts, PDF/Studio engines and existing architecture are preserved.

## Reproduction and correction matrix

The original independent probes were run before corrections in a fresh copied project and randomly named isolated MariaDB databases. All four reported defects reproduced: three deleted-bill audit events disclosed the denied canonical identity; a returned unchanged deduction array redistributed categories; revision recovery remained at 1 rather than 2 after committed ALTER; and activity exposed payment reconciliation identity/time without Payments View. That run exited 1: four passing and four failing child cases, with parent failure (nine counted tests, four pass/five fail).

| Defect | Correction | Permanent regression evidence |
|---|---|---|
| D1: deleted-bill payment audit disclosure | Shared authorization resolves current and historical bill references, including serialized selections/reversal snapshots and minimal legacy events. Payments View, Transactions View, every represented firm Read and Recycle Bin View for deleted state are required. Unverifiable orphaned payment scope is administrator-only. Filter before pagination. | Deleted canonical GET denies; receipt projection withholds history; audit/activity exclude protected events. Historical JSON, mixed-firm scopes, missing legacy scope, Super Admin/fully authorized controls, alternate transaction-history projection and 65 authorized rows behind 260 denied rows are tested. |
| D2: deduction order and attribution | Persist zero-based `entry_position` per receipt content revision and an explicit `order_source`; read by revision/position and insert in submitted array order. Unique revision/position index. Recover retained edited input where provable; label unrecoverable historical fallback. Exact unchanged saves of fallback revisions retain their existing allocations and audit `payment.unchanged`. | Submitted order, unchanged edit per-bill attribution, explicit reorder, revision/reversal retention, populated migration, recovered edit input, labelled fallback and deterministic fallback round-trip are tested. |
| D3: interrupted revision repair | Move conditional repair outside column-creation guard. Repair only revisions below `1 + retained edit reversal count`. The new forward migration also invokes repair for installations that recorded the old migration. | Actual injected failure on backfill after ALTER, column-existence assertion, safe rerun twice, latest deduction projection and full receipt/deduction/allocation/reversal equality. |
| D4: alternative activity disclosure | `/activity` uses the audit visibility service before reducing to its existing minimal projection. Transaction-detail audit summaries use the same visibility predicate. | Direct API denials with Audit/Finance View but no Payments View; no receipt ID/event/time through activity/audit/alternate history; authorized non-payment activity remains visible. |

Permanent tests: `server/tests/phase2-corrections.test.ts`. All destructive/fault-injection fixtures create and drop only generated test databases/private directories.

## Exact changed files

Relative to the starting working tree, including its pre-existing uncommitted changes:

1. `server/migrations/202612260002_receipt_revision.cjs`
2. `server/migrations/202612260003_deduction_order.cjs` (new)
3. `server/scripts/migrate-payment-settlements.ts`
4. `server/src/services/installation.service.ts`
5. `server/src/services/payment-settlement.service.ts`
6. `server/src/services/audit-query.service.ts`
7. `server/src/routes/settings.routes.ts`
8. `server/src/routes/transaction-workspace.routes.ts`
9. `server/tests/phase2-corrections.test.ts` (new)
10. `PHASE_2_CORRECTION_REPORT.md` (new)

No frontend, stylesheet, dependency, bill layout or renderer file changed. The original dirty working tree was preserved.

## Deduction ordering and historical data

New entries store submitted positions with `order_source=submitted`. UUIDs remain identities and are no longer the runtime business-order key. Explicit reorder creates the normal next content revision and deterministic selected-bill allocation. Deductions still precede cash; bill targets and chronology are unchanged.

The additive migration keeps every original deduction ID/category/amount/remark, receipt revision, allocation and reversal snapshot. For an edited historical revision, it locates a unique retained edit reversal whose prior content revision is exactly one less, then matches its submitted deduction array to the persisted rows by category/amount/remarks. Only a complete match is used (`recovered-edit`). Identical duplicate entries are content-indistinguishable; no extra historical identity attribution is invented.

For revisions without a complete reliable input record, original submission order cannot be reconstructed from random UUIDs or second-resolution allocation timestamps. The migration explicitly freezes the former UUID-based display sequence into positions as `legacy-display`; it does not represent that sequence as recovered submission order or rewrite historical allocations. An exact unchanged round-trip of such a revision retains the original allocation/reversal state and records a transactional zero-effect `payment.unchanged` audit event. Explicit edits/reordering use the normal new revision with submitted order. Historical order before this migration remains unavailable where no reliable evidence survived; this is a disclosed historical-data limit.

Columns are added with existence guards. Each historical deduction revision is backfilled in one transaction. Completed positions are left untouched; a partially populated revision outside the migration's atomic guarantees stops for inspection. Index creation is separately guarded, making retry after committed backfill safe. The migration is forward-only. It also repairs installations that already marked the older revision migration complete. Startup excludes all Phase 2 financial migrations; the existing explicit migration script includes the new one.

## Audit and activity authorization

`auditVisibility()` is the shared predicate for full audit rows and transaction-detail summaries. `/activity` calls the paginated audit reader and keeps only `{id, summary, created_at}`. Transaction detail retains its existing minimal event fields. Source-module permissions apply before serialization. Super Admin retains full visibility.

For payment events, scope includes persisted receipt selections, all retained allocations and reversal JSON, plus event before/after/metadata. Current canonical rows are resolved even when a historical snapshot predates deletion. Every represented firm must be readable; Payments does not imply Transactions or Recycle Bin access. Deleted snapshots additionally require Recycle Bin View. Missing current bills and orphaned payment events without verifiable scope are withheld. Unknown non-financial scope retains the existing administrator-only policy.

Filtering happens before the 50-row page boundary using bounded 250-row keyset batches, so denied events do not consume authorized pages. The global Customer Finance aggregate exception is unchanged and does not grant receipt, canonical or protected audit detail access.

## Interrupted migration and active installation

The original receipt revision migration now checks for the column, adds it if needed, and then always attempts the guarded data repair. Only content edits count; optimistic version increments from bill reconciliation do not. Already-correct/higher revisions are not lowered or rewritten. No allocations, cash effects, deduction content or reversal history are generated by repair.

The permanent test injects a real exception immediately before backfill after the nontransactional ALTER commits. It proves the column exists with default revision 1, reruns twice, verifies revision 2/latest categories, and compares every receipt and complete deduction/allocation/reversal row against the saved fixture state. Another populated migration test interrupts after committed order backfill before index DDL and safely resumes without duplicates or content changes.

The active database was never reset or recreated. A development watcher picked up the new additive migration when its file was added, before the startup exclusion edit completed. Its ledger records batch 14 at 2026-12-26 11:45:55 UTC. The later explicit `node --import tsx scripts/migrate-payment-settlements.ts` returned no pending changes. At verification the active receipt/deduction/allocation tables were empty. This migration only adds deduction-order schema/backfill and conditionally repairs receipts; it contains no master/customer/user/transaction rewrite.

Across the later explicit command, hashes and counts for all 53 existing application tables were identical (migration bookkeeping excluded; the new order fields excluded from content comparison). These are not represented as pre-watcher-migration hashes: the watcher had already applied the DDL before that snapshot. Preserved master counts were: three firms, one customer, one user, seven catalogue items, 23 business records, one canonical transaction, three linked commercial documents, one opening, zero advances, 15 templates and nine assignments. Read-only active finance, receipt-list and audit service checks passed. No test fixture was installed into the active database.

## Executed verification

All integration/browser tests use isolated generated databases. Commands run from the copied project root, except server tests from `server`.

| Check | Actual result |
|---|---|
| Before-fix `node --import tsx --test tests/closure-independent.probe.ts` | Expected FAIL: runtime reproduction of all four defects; exit 1. |
| Focused `node --import tsx --test tests/phase2-corrections.test.ts` | PASS, 12/12; includes actual interruption/recovery, historical data preservation, authorization, pagination and controlled contention. |
| `node --import tsx --test --test-concurrency=1 tests/authorization.test.ts tests/business.test.ts tests/phase2-corrections.test.ts` | PASS, 25/25, zero failures/skips/cancellations; exit 0; 117.1 seconds. Rechecked after the last history-scope change. |
| `node --import tsx --test --test-concurrency=1 tests/*.test.ts` | PASS, **207/207**, zero failures/skips/cancellations; exit 0; 1,008.8 seconds. |
| Phase 1 finance; Phase 2 payments/allocation; audit; concurrency/reconciliation | PASS within the full suite; the new regression suite additionally holds the settlement mutex until both competing lock queries are submitted, and checks rollback plus same-nonce retry. |
| `node --import tsx tests/closure-restricted-payment.probe.mts` | PASS, exit 0; employee CRUD/cheque/deductions/reversal, mobile modal and global-only observer isolation. |
| `npm run test:ui` | PASS, complete unchanged real-API browser assertions; final run exit 0 saved in `full-browser-final.exit`. Finance, commercial/OCR, linked lifecycle, PDF/Studio, responsive permissions and recovery passed. |
| `node --import tsx tests/phase1-restricted-ui.mts` | PASS, exit 0; itemized taxed creation without Settings/Studio, exactly one canonical/three documents, retained-PO editing without OCR disclosure. |
| `npm run typecheck` | PASS, client and server; exit 0. |
| `npm run build` | PASS, client and server, exit 0; existing chunk-size and Zod annotation warnings remain. |
| Active migration/readiness/preservation | PASS with watcher timing qualification above. |
| Source preservation / `git diff --check` | PASS: 1,104 starting project files hashed; exactly the seven existing-file changes and three additions listed above; zero missing files; test-copy source hashes match. Diff check exit 0. |

Early focused-test runs exposed fixture problems: Knex's read-only `raw` method could not be patched, the public receipt projection does not expose the internal content revision, and MariaDB reused the composite unique index to support a receipt foreign key. Tests now use a wrapped isolated connection for fault injection, inspect internal revisions directly and retain an independent FK-support index before removing test-only order schema. These were test-fixture corrections; no production constraint, renderer budget or authorization was weakened.

Evidence directory: `C:/Users/hp/AppData/Local/Temp/uts-phase2-corrections-5lpy_019/`. The before-fix probe log is `project/reproduction.log`. Focused evidence includes `focused-complete.log` and `focused-aliases.log`; `authorization-final.log`, `full-server.log`, `typecheck-final.log`, `restricted-payments.log`, `active-migration.log`, `active-readiness.log`, `active-preservation.json`, `baseline.json` and `preservation-check.json` retain completed checks. `restricted-billing.log`/`.exit` and `build.log`/`.exit` record the final restricted billing and build passes. `full-browser.log` reached every final PASS assertion; a second full browser run also passed and explicitly captured exit 0 in `full-browser-final.exit`. Existing expected authorization denials and synthetic failure stderr are evaluated by assertions and process exit codes.

## Remaining limitations and Phase 3

No unresolved D1-D4 defect or failed final check remains. Earlier test-fixture failures are documented above and the corrected permanent tests passed. The extra full browser rerun initially produced no progress output for several minutes; it subsequently completed every assertion and exited 0 without timeout/assertion changes.

Historical unrecoverable submission order remains explicitly labelled rather than fabricated. Original submitted order is guaranteed for new revisions and recovered only where retained input proves it. Explicitly editing a legacy fallback revision uses the displayed entries as the new submitted order; exact unchanged saves preserve prior attribution. Missing/ambiguous historical payment scope is withheld from employees rather than assigned invented ownership. This can reduce visible legacy history but cannot expand permissions.

Current balances remain authoritative aggregates, not historical as-of reporting. Audit protection remains at the application boundary; trusted host/database administrator tampering is outside it. The shared settlement mutex and bounded scan queries retain the application's existing scale limits. Build warnings are unchanged. The active-database hash timing qualification above limits what that particular preservation snapshot proves; isolated populated-migration tests establish row/history preservation independently.

**Phase 2 closure recommendation: PASS. Phase 3 readiness: ready for separately authorized work within these documented historical-data limits.** No Phase 3 implementation, deployment, workflow approval stage, financial formula change or active-database reset was performed. Stop at this correction report.
