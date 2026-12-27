# Phase 2 Independent Closure Verification

Verification date: 26 December 2026, Asia/Karachi. Scope: independent read-only review of current Union Traders source plus fresh isolated MariaDB/API/browser tests. The assessment, Phase 1 correction report, allocation policy and Phase 2 implementation report were reviewed as context, not treated as proof.

## 1. Overall verdict

**FAIL - Phase 2 is not ready to close or proceed to Phase 3.** Four independently reproduced defects remain: deleted-bill payment audit disclosure, deduction-category redistribution on an unchanged receipt edit, incomplete recovery from an interrupted receipt-revision migration, and payment-event metadata disclosure through the activity feed. Current-balance accounting and the main allocation/reversal paths passed the executed positive and controlled-race probes, but those passes do not override the disclosure/history defects.

The owner's **DEDUCTIONS FIRST, THEN CASH** decision is final and is verified against that rule. The older policy/report language describing it as proposed is historical; no decision is being reopened and those documents were not edited.

Only this report was created in the repository. Application source, existing reports, configuration and migrations were not modified. No request was made to the active application and no active-database write, migration, installation or reset was performed. All destructive tests used generated databases/private directories in a temporary copied project. Additional probe scripts and logs exist only outside the repository. Phase 3 was not started.

## 2. Accounting requirements matrix

| Requirement | Result and evidence |
|---|---|
| CAB = signed opening + active advances - all active actual receipts | VERIFIED in source and executed finance/payment tests. `customerFinance()` subtracts full actual receipts, irrespective of allocation. [customer-finance.service.ts:24](../../server/src/services/customer-finance.service.ts#L24), [payment-settlement.service.ts:25](../../server/src/services/payment-settlement.service.ts#L25). |
| OBB = active canonical bills - active cash - active deduction allocations | VERIFIED for tested mutations. Aggregate and per-bill projections use retained active allocations; bill increase, reduction, deletion/restoration and receipt reversal were exercised. [payment-settlement.service.ts:21](../../server/src/services/payment-settlement.service.ts#L21), [customer-finance.service.ts:30](../../server/src/services/customer-finance.service.ts#L30). |
| Opening 100,000 / bill 80,000 / cash 70,000 / deductions 10,000 gives CAB 30,000 and OBB zero | VERIFIED by the executed repository Phase 2 integration scenario. |
| Bills and deductions never directly change CAB | VERIFIED. Independent 100 bill / 90 cash / 10 deduction probe retained CAB 99,910 through increase, reduction, deletion and restoration. |
| Linked Bill/Invoice/DC count once | VERIFIED by repository financial/canonical tests and source: balances sum `uts_transactions`, not linked document rows. |
| Immediate effects on successful Save | VERIFIED through real API/browser saves. No financial approval/posting/release stage exists in the payment path. |
| Combined all-firm PKR balances | VERIFIED by repository tests and independent cross-firm bill fixture. Summary visibility remains distinct from bill-detail authorization. |
| Independent unallocated actual cash | VERIFIED. Two queued receipts of 80 against one 100 bill yield exactly 100 cash allocated and 60 unallocated. Deleting a settled bill releases cash without changing CAB. |

These results concern current authoritative aggregates, not historical as-of statements or production load certification.

## 3. Final allocation-policy verification

The shared planner sorts explicitly selected bills by business date then canonical ID, applies deduction entries before cash, and preserves unused actual cash. No unselected bill is added to its target set. [payment-allocation.ts:4](../../server/src/shared/payment-allocation.ts#L4), [payment-allocation.ts:14](../../server/src/shared/payment-allocation.ts#L14).

Executed tests cover positive cash with no bills, deductions-only settlement, full/partial settlement, multiple categories, excess deduction rejection, excess cash, invalid/empty/negative/overprecision inputs and payment dates preceding bill dates. Selected bill identities are retained with receipt state and reversal snapshots. Deductions do not become customer credit.

**Exception D2:** initial allocation honors submitted deduction order, but the read projection sorts deduction rows by random UUID. Reopening/saving the unchanged returned receipt can therefore assign categories to different bills. Total cash, deduction and OBB amounts remain unchanged in the reproduction, but category-to-bill attribution does not. This is a confirmed persistence/edit-history defect, not a disagreement with deductions-first.

## 4. Reconciliation and reversal findings

Verified by source plus executed tests: bill increases reopen only added capacity; reductions retain allocations within capacity; deletion releases cash/cancels deductions; restoration does not resurrect cancelled allocations; customer changes remove former-customer allocations; receipt edits cancel prior allocation revisions; reversals remove full cash effects; cheque Save recognizes cash immediately; dishonour cancels both cash and deductions once. Released cash is not assigned to unrelated bills.

Canonical updates call reconciliation inside their existing Knex transaction after acquiring the settlement lock. [transaction.service.ts:121](../../server/src/services/transaction.service.ts#L121), [transaction.service.ts:138](../../server/src/services/transaction.service.ts#L138). Deletion/restoration shares the canonical lock and retained linked-set behavior. [transaction.service.ts:175](../../server/src/services/transaction.service.ts#L175). `reconcileBill()` cancels excess rows, links reversals, creates partial-retention rows and advances affected receipt versions. [payment-settlement.service.ts:135](../../server/src/services/payment-settlement.service.ts#L135).

Independent reproduction: bill 100 settled by 90 cash + 10 deduction, increased to 120, reduced to 5, deleted and restored, with another firm's unselected 100 bill. Final CAB 99,910; unallocated cash 90; OBB 105; the other bill remained unchanged. This confirms release/restoration arithmetic, without claiming every arbitrary operation sequence was exhaustively tested.

Receipt and audit histories have the exceptions D1-D4 below. Numeric correctness alone does not establish reliable categorized history.

## 5. Concurrency and database integrity

**Verified:** DECIMAL(20,2), decimal.js arithmetic, positive/nonnegative checks, foreign-key enforcement, actor-bound create UUID/hash idempotency, stale version rejection, receipt content revision distinct from optimistic version, and transactional audit/allocations. The repository tests cover concurrent retries/edits, competing receipts, bill-edit/receipt races and audit-failure rollback. Source references: [payment-settlement.service.ts:50](../../server/src/services/payment-settlement.service.ts#L50), [202612260001_payment_settlements.cjs:30](../../server/migrations/202612260001_payment_settlements.cjs#L30).

Additional controlled synchronization used an independently held transaction locking `uts_settlement_lock.id=1`. Two API saves were started while the lock was held; query-event observation confirmed both competing settlement-lock SELECTs had been submitted before release, and neither request completed while the lock was held. After release both succeeded, with no over-allocation. A second barrier queued cheque dishonour against bill reduction; both returned 200 in the observed run, final CAB returned to 100,000, OBB was the reduced bill's 50, and unallocated cash was zero. The probe accepts a stale-version conflict for the alternate valid ordering and retries against the fresh receipt when needed. These are actual contention tests, not just sequential calls.

An isolated `BEFORE INSERT` allocation trigger forced a Save failure. The receipt and request identity rolled back, CAB stayed unchanged, and retrying the same nonce succeeded after removing the trigger. Direct negative allocation and invalid deduction-FK writes were rejected. Existing tests separately force audit failures and verify rollback of financial/bill effects.

**D3: interrupted revision-migration recovery fails.** Simulating interruption immediately after the revision column's ALTER committed, then retrying the unchanged migration, leaves an edited receipt at revision 1 instead of 2. The read endpoint consequently returns original deduction categories. [202612260002_receipt_revision.cjs:4](../../server/migrations/202612260002_receipt_revision.cjs#L4). This was isolated fault-state simulation, not an active database interruption.

Source-only limitation: the base multi-DDL migration is forward-only and lacks per-step restart guards. MySQL/MariaDB DDL is not protected by the surrounding application transaction in the same way as DML. A complete crash/power-loss campaign was not performed. Cross-row aggregate invariants depend on the serialized application services; the schema does not independently prohibit every possible inconsistent direct-SQL allocation. Trusted database administrator tampering is outside application authorization.

## 6. Permissions and information disclosure

Main protected paths were verified: Payments View/Create/Edit/Delete, cheque dishonour under Delete, Customer Finance summary View, Transactions View plus firm Read for selected bill identities, and Recycle Bin View for deleted bill projections. Global-only finance access did not obtain payment lists or bill details in the direct probes. Existing tests also exercise alternate document/PDF paths and protected audit module/firm scopes.

**D1: payment audit bypasses deleted-bill visibility.** An employee with Payments View, Transactions View, Audit View and firm Read, but no Recycle Bin View, receives 403 on the deleted canonical bill endpoint and a restricted receipt projection with allocations withheld. The same employee receives `payment.created` and `payment.bill_reconciled` audit snapshots containing that deleted canonical ID and allocation details. In the probe, three payment events exposed `TXN-000006`.

The audit filter checks module and represented firm scopes, but does not resolve deleted bill identities or require Recycle Bin View. [audit-query.service.ts:7](../../server/src/services/audit-query.service.ts#L7), [audit-query.service.ts:27](../../server/src/services/audit-query.service.ts#L27). This conflicts with the receipt projection's explicit deleted-bill check. [payment-settlement.service.ts:118](../../server/src/services/payment-settlement.service.ts#L118). Fixing the UI alone cannot close this direct API disclosure.

**D4: alternate activity-feed metadata bypass.** A user with Customer Finance View, Audit View and firm Read, but no Payments View or Transactions View, gets 403 from the receipt endpoint and no matching payment event from `/audit`. `/activity` nevertheless returns `payment.bill_reconciled: <receipt UUID>` and its timestamp after a bill reduction. Only identity/event/time metadata was demonstrated; no receipt amount, bill ID or allocation snapshot is returned by this feed. [settings.routes.ts:58](../../server/src/routes/settings.routes.ts#L58) filters by root firm metadata without the source event's module authorization.

No unrestricted cross-firm receipt/PDF disclosure was demonstrated by the executed probes. That statement is limited to tested endpoints and actors; it is not a comprehensive penetration-test certification.

## 7. UI verification

The independent real-API payment browser probe passed with an employee granted Customer Finance View, Payments View/Create/Edit/Delete, Transactions View and firm Read only. It exercised the existing payment form, explicit bill selection, categorized deductions, backdated cheque, previews, full dishonour, excess cash, receipt editing/reversal, deductions-only excess validation, and balance updates after administrator bill reduction/deletion. Settings and Studio API requests returned 403. A global-finance-only observer with no firm grants saw CAB/OBB but no payment controls or canonical bill identity; payment-list API returned 403.

At a 390 x 844 viewport, the payment modal remained within the viewport and its date control was visible. This was a browser geometry/interaction check; it is not a pixel-perfect certification of every screen. Existing typography/design components are reused, with no stylesheet/design changes made by this verification. No browser JavaScript errors were accepted by the successful probe.

The first least-privilege fixture mistakenly expected Edit after bill deletion without Recycle Bin View. That action was correctly hidden; the temporary probe was corrected to assert the denial, then create a separate unallocated receipt. Its rerun passed. This test-expectation correction was outside the repository and did not weaken application permissions.

The complete existing browser suite executed, passed its Phase 1 financial flows and commercial/OCR/quotation interactions, then failed at its three-firm saved-PDF loop with HTTP 422 instead of 200 (`tests/ui-acceptance.mts:85`). A diagnostic rerun records the response body and artifact state before cleanup. The initial failure is not waived or represented as a pass. The diagnostic full rerun subsequently passed every existing acceptance assertion, including the saved-PDF loop, Studio and recovery, with exit 0. Only failure diagnostics were added to the temporary test copy; application behavior, assertions and render budgets were unchanged. The earlier 422 was not reproduced, and its precise cause was not captured by the original fixture. Resource contention is a possibility, not a verified root cause. Both outcomes are retained in the results.


## 8. Exact tests executed and results

All commands were executed afresh in `C:/Users/hp/AppData/Local/Temp/uts-phase2-closure-blhziz5_/project`, with the server command run from its `server` directory. Additional probes were created only in that temporary copy. The pre-existing implementation report's 195-pass claim was historical evidence only; this independent rerun also completed with 195 passing repository tests. The separate adversarial probes nevertheless fail as documented.

| Command / check | Actual result |
|---|---|
| `npm run typecheck` | PASS, client/server, exit 0 |
| `npm run build` | PASS, client/server, exit 0; pre-existing bundle-size/Zod annotation warnings |
| `node --import tsx --test --test-concurrency=1 tests/*.test.ts` | PASS: **195/195**, zero failures/skips/cancellations; exit 0; 1,675.3 seconds |
| Phase 1 financial tests, within full run | PASS, signed openings/advances and global summary isolation |
| Phase 2 financial tests, within full run | PASS, 18 subtests plus parent (19 counted); includes audit failure, idempotency, bill races and successful migration-repeat coverage |
| Authorization and Phase 1 adversarial/audit tests, within full run | PASS |
| Canonical commercial tests, within full run | PASS |
| Print-preservation tests, within full run | PASS |
| Studio tests, within full run | PASS, complete V1/V2/V3 preservation, ownership, rendering matrices and bounded failure checks |
| `npm run test:ui` | Initial complete-suite attempt FAILED at `ui-acceptance.mts:85`, saved PDF HTTP 422 vs 200; exit 1 |
| `node --import tsx tests/closure-full-browser.probe.mts` | PASS, full existing browser assertions with additional failure diagnostics only, exit 0 |
| `node --import tsx tests/phase1-restricted-ui.mts` | PASS, restricted taxed billing create and retained-PO edit; exit 0 |
| `node --import tsx tests/closure-restricted-payment.probe.mts` | PASS after correcting the temporary fixture's deleted-record expectation; real least-privilege payment/mobile/global-observer checks, exit 0 |
| `node --import tsx --test tests/closure-independent.probe.ts` | **FAIL: assertions exposed defects:** 9 counted tests, 4 pass, 5 fail including parent; four failed child probes are D1-D4 |
| Baseline preservation check | PASS: 1,103 existing tracked/untracked project files hashed; zero existing-file changes; only the requested closure report added |
| `git diff --check` | PASS |

The independent final probe contains eight child cases: four pass (account/reconciliation, controlled contention, allocation-failure rollback/constraints, global-only summary isolation) and four fail (deleted-bill audit, unchanged-edit category redistribution, interrupted migration, activity-feed payment metadata). Parent failure adds the fifth failed counted test. Earlier versions of that probe confirmed D1/D2 before the D3 fault-state case was added; their logs are retained, not reported as separate production regressions.

Evidence directory: `C:/Users/hp/AppData/Local/Temp/uts-phase2-closure-blhziz5_/`. Files: `typecheck.log`, `build.log`, `full-server.log`, `full-browser.log`, `full-browser-diagnostic.log`, `restricted-billing.log`, `restricted-payments-final.log`, `independent-probes-complete.log`, `baseline.json` and `preservation-check.json`. Additional test scripts are in the copied project's `server/tests/closure-independent.probe.ts`, `tests/closure-restricted-payment.probe.mts` and `tests/closure-full-browser.probe.mts`.

A passing repository suite does not negate independently reproduced missing cases. Expected authorization denials and injected database failures log stderr; process exits and assertions determine outcomes. No timeout, resource bound, permission, application query or production migration was changed to obtain a pass.


## 9. Confirmed defects ranked by severity

| ID / severity | Confirmed defect | Impact / reproduction |
|---|---|---|
| D1 - High | Deleted-bill payment audit snapshots bypass Recycle Bin View. | Direct deleted bill GET denies, receipt hides allocations, `/audit` returns the same bill identity/allocation snapshots. Violates the explicit detail-visibility boundary. |
| D2 - Medium | Deduction rows are returned in UUID order and an unchanged edit redistributes categories across bills. | Two selected 10 bills, FIRST 10 then SECOND 10: before edit older bill FIRST/newer SECOND; returned form order SECOND/FIRST; unchanged PATCH swaps category attribution. CAB/OBB totals remain unchanged. |
| D3 - Medium | Interrupted revision migration is not resumable after column creation. | Receipt revision 2 becomes default 1 in the simulated partial migration; retry skips backfill because the column exists. GET then projects ORIGINAL instead of LATEST deductions. |
| D4 - Low | Alternate `/activity` exposes payment reconciliation metadata without Payments View. | A global finance/audit reader with firm Read receives a receipt UUID, mutation type and timestamp; direct receipt and structured audit reads deny that history. No financial amounts were exposed in this probe. |

These are runtime-reproduced findings. Existing successful test suites do not cover these adversarial scenarios sufficiently to negate them. No correction was applied.


## 10. Source references and causal paths

- **D1:** [audit-query.service.ts:14](../../server/src/services/audit-query.service.ts#L14) checks the event module; [line 27](../../server/src/services/audit-query.service.ts#L27) checks Transactions View for firm-bearing payment events; [line 29](../../server/src/services/audit-query.service.ts#L29) checks firm membership. None applies current deleted-record authorization. Compare [payment-settlement.service.ts:118](../../server/src/services/payment-settlement.service.ts#L118), which does.
- **D2:** [payment-settlement.service.ts:34](../../server/src/services/payment-settlement.service.ts#L34) reads deductions ordered by receipt revision then UUID. The deduction table lacks a submitted-order column: [202612260001_payment_settlements.cjs:11](../../server/migrations/202612260001_payment_settlements.cjs#L11). [CustomerPayments.tsx:28](../../src/components/CustomerPayments.tsx#L28) edits that returned array, while [payment-allocation.ts:14](../../server/src/shared/payment-allocation.ts#L14) uses its order to distribute categories. Thus read/save changes attribution without a user reordering entries.
- **D3:** [202612260002_receipt_revision.cjs:4](../../server/migrations/202612260002_receipt_revision.cjs#L4) wraps both ALTER and data repair in `if (!hasColumn)`. The ALTER is at line 5 and the backfill at line 6. A retry after only ALTER has committed cannot execute the data repair. [payment-settlement.service.ts:126](../../server/src/services/payment-settlement.service.ts#L126) selects visible deduction content using the persisted revision.

- **D4:** [settings.routes.ts:58](../../server/src/routes/settings.routes.ts#L58) reads recent audit rows and filters their root `firmId`, then returns summary/time without checking `row.module` against module grants. The event includes a receipt ID. Compare the module filtering in [audit-query.service.ts:14](../../server/src/services/audit-query.service.ts#L14).

## 11. Required corrections

1. Apply consistent current bill/deleted-record authorization to payment audit snapshots and all history aliases before serialization. Preserve module/firm checks and pagination. Add a restricted-user negative test that compares the denied deleted-bill/receipt endpoints with `/audit`, including mixed and historical scopes.
2. Persist a stable deduction-entry position per receipt content revision, return entries in that order, and preserve it through edits/history. Do not infer submission order from UUID. Add an unchanged-edit test asserting per-bill category/amount attribution across multiple selected bills.
3. Make the revision migration's data repair restartable independently of column creation; rehearse interruption between DDL and backfill against populated receipts and retain existing correct revisions/history. Do not reset operational data. Add interrupted-upgrade tests, not only successful repeat application.
4. Apply the source-module authorization consistently to `/activity` and any audit-summary/history aliases, while keeping their minimal projections and firm boundaries. Add a user with Audit View but no Payments View to the negative coverage.
5. Rerun financial, permission/audit, concurrency, browser and preservation checks after correction, and rerun the independent failing probes. These recommendations authorize no implementation during this verification.

## 12. Phase 3 readiness

**Not ready.** The architecture and tested current-balance mechanics remain reusable, and deductions-first is final. Close D1-D4 before relying on restricted financial history or building additional reporting on the stored categorized revisions. Preserve Phase 1 and the existing designs; no parallel accounting system is needed. No Phase 3 work was performed.
