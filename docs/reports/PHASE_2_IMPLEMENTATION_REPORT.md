# Phase 2 Implementation Report

Local implementation and completed verification: 26 December 2026, Asia/Karachi. The four requested assessment/Phase 1 reports and the corrected source were reviewed. Prior reports remain historical records.

## 1. Implemented features

**Phase 2 status: implemented and verified.** Final full server suite: **195 passed, 0 failed**. Typecheck, build, complete existing browser acceptance, new payment browser acceptance and restricted billing browser acceptance passed.

Added one Payment Received & Bill Adjustment workflow within Customer Finance. A successful Save commits actual cash, categorized deductions and selected-bill allocations immediately. Cash, Cheque, Bank and Other are supported, including backdated dates, optional cheque details, no-bill receipts, partial settlements, deductions-only settlements, authorized edits/reversals and complete cheque dishonour. There is no posting, approval, clearance or draft stage.

Canonical bill IDs remain authoritative: the Bill, Invoice and Delivery Challan still represent one debt. Existing itemized billing, tax calculations, retained PO associations, permission fixes, document rendering and Studio designs were preserved.

## 2. Database migrations

- `202612260001_payment_settlements.cjs`: receipts, deductions, allocation history, reversals, actor-bound request identities and a settlement serialization row. Amounts use DECIMAL(20,2); foreign keys, indexes and positive/nonnegative amount checks protect relationships.
- `202612260002_receipt_revision.cjs`: separates the financial content revision from the optimistic version, which can also advance when bill reconciliation changes allocations. Rehearsal covers preservation of populated receipt/allocation/reversal history and repeat application.

Both migrations are forward-only. Startup excludes them; `node --import tsx scripts/migrate-payment-settlements.ts` from `server` explicitly checks/applies them and compares preserved table counts. The local base schema was already present when the explicit check ran; the content-revision addition was applied explicitly. No local receipts existed, and no test receipts were written to the active database.

Verified local counts before/after: 1 customer, 3 firms, 1 user, 7 catalogue items, 23 business records, 1 canonical transaction, 3 linked documents, 0 advances, 1 opening, 15 templates and 9 assignments. No database reset or master deletion occurred. Destructive verification uses generated isolated databases and private directories.

## 3. Accounting formulas and allocation behavior

All amounts are PKR; customer balances span all firms.

- CAB = signed opening + active advances − the full amount of active actual receipts.
- OBB = active canonical bill totals − active cash allocations − active deduction allocations.
- Unallocated cash = active actual receipts − their active cash allocations.

Bills and deductions never change CAB. Excess cash reduces CAB once and remains available as unallocated actual money. It is not silently reapplied by later bill changes.

The shared decimal-safe planner sorts only the explicitly selected bills by business date and canonical-ID tie-breaker. Deductions apply first, in submitted category-entry order, then cash visits the selected bills in the same order. Deductions above selected capacity are rejected; unused deductions never become credit. Dates before the selected bills are allowed. An entry with neither actual cash nor a valid deduction is rejected.

The priority/reconciliation choices were disclosed in [PHASE_2_ALLOCATION_POLICY.md](PHASE_2_ALLOCATION_POLICY.md) before allocation implementation; they were not represented as previously confirmed rules.

## 4. Cash and deduction reconciliation

Canonical bill mutation and allocation reconciliation share one Knex transaction. Financial mutations acquire the settlement mutex; canonical edits/deletions retain the existing actor/master/firm lock order before that mutex. Mutation projections use current locking reads, rather than an older MariaDB repeatable-read snapshot established before waiting for a competing save.

On reduction, active allocation rows retain capacity in creation-time/ID order. Excess rows are cancelled; partial retention creates a replacement row and a reversal link. Cash cancellation only increases the original receipt's unallocated amount. Deduction cancellation removes its bill effect without creating customer credit. No released amount is automatically applied to another bill. Increasing/restoring a bill does not resurrect cancelled allocations. Changing a bill's customer cancels its former allocations so another customer's receipt cannot settle it.

## 5. Cheque dishonour

Cheque money is recognized immediately on Save. Dishonour atomically marks the receipt Dishonoured, cancels every active cash and deduction allocation, reverses the entire actual-cash CAB effect, and retains the original receipt/deductions/allocation history plus a reversal record. A repeated dishonour returns the already reversed result without writing a second reversal or affecting balances again. Non-cheque receipts cannot be dishonoured.

## 6. Edit/delete/reversal behavior

Receipt edits require a matching optimistic version, retain the customer identity, cancel the prior allocation revision and apply the explicitly submitted selection. Edits can change date, method, actual cash, cheque metadata, remarks and deduction entries. Each content revision remains reconstructible through reversals and audits. Bill reconciliation advances affected receipt versions, invalidating stale forms without hiding their current deduction entries.

Delete is a retained reversal, never physical receipt deletion. Reversed or dishonoured receipts cannot be edited/restored; a correction uses a new receipt. Bill deletion releases all its cash and cancels deductions while keeping the linked commercial deletion/restoration behavior. Bills with settlement history and customers with financial history are protected from permanent operational purge.

Create requires a UUID request ID bound to the actor and normalized payload. Retries return the same receipt; changed payloads conflict. Receipt edits/reversals require current versions. Canonical edits retain Phase 1 version checks. Locks prevent allocation beyond authoritative remaining capacity during concurrent receipt saves or bill mutations.

## 7. Permissions and audits

Added `payments` to the existing module/action vocabulary and user-management checkboxes. Payments View/Create/Edit/Delete govern receipt history, creation, edits and reversals. Dishonour requires Delete. Customer Finance View governs combined financial summaries and the containing screen; selected bill details additionally require Transactions View and firm Read. Deleted bill identities additionally require Recycle Bin View. Global receipt amounts do not grant access to another firm's bill identities, allocations, PDFs or reversal snapshots. Edits/reversals are denied when the retained bill history is outside the actor's permissions.

Automatic bill reconciliation uses the existing Transactions Edit/Delete plus firm action; no new financial approval is introduced. Every mutation audits actor/time, prior/resulting state, cash/deduction effects, affected canonical bills and reversal links inside the same transaction. Audit filtering additionally respects Payments, Transactions and represented firm scopes. Forced audit insertion failures roll back receipts, reversals and bill reconciliation. Existing secret redaction and application-level audit protections remain.

## 8. UI changes

Customer Finance now displays actual money received, unallocated cash, independent CAB/OBB, per-bill outstanding/status and separate allocation history, and payment/adjustment history. Customer selection is searchable. The spacious payment modal displays the customer, date/method, cash, optional cheque details, remarks, selectable visible bills, original/current/resulting bill amounts, repeated categorized deductions and unallocated cash preview. Preview and server Save share the allocation planner; Save revalidates current capacity.

Existing tables/modals/icon actions, typography and CSS are reused. Actions remain first. Receipt history shows active/cancelled allocation rows, deduction categories/remarks and expandable prior receipt values with reversal links. Unauthorized bill history is withheld. Receipt editing waits for the authorized bill list and starts with active deduction amounts and available bills; cancelled originals remain in history. Transaction pages retain their existing financial-display boundaries and bill tax/total display.

## 9. Test results

All integration/browser verification used generated databases and private directories outside the active installation. Dependencies were reused in temporary project copies.

| Executed check | Result |
|---|---|
| `npm run typecheck` | PASS, client and server, exit 0 |
| `npm run build` | PASS, client and server, exit 0; existing bundle-size/Zod annotation warnings only |
| `node --import tsx --test tests/payment-settlement.test.ts` | PASS, 19/19 including parent; zero failures/skips |
| Earlier all-files serial server run | PASS, 192/192; exit 0; 1,101.9 seconds, before final financial concurrency/history/migration expansion |
| Final `node --import tsx --test --test-concurrency=1 tests/*.test.ts` | PASS, **195/195**, zero failures/skips/cancellations; exit 0; 972.1 seconds |
| `npm run test:ui` | PASS, complete real-API existing browser suite, exit 0 |
| `node --import tsx tests/phase2-ui-acceptance.mts` | PASS, final payment/browser acceptance, exit 0 |
| `node --import tsx tests/phase1-restricted-ui.mts` | PASS, restricted billing create/edit, explicit Node exit 0 |
| Active-installation read-only readiness checks | PASS: migration/revision present; finance, visible-bill and receipt-history services return successfully |
| `git diff --check` | PASS |

The new financial suite covers all required scenarios: the 100,000 opening / 80,000 bill / 70,000 cash / 10,000 deduction example; unallocated receipts; deductions-only and multiple categories; empty, excess, negative, overprecision and invalid-date rejection; excess cash; selected-only chronological/ID ordering; partial settlement; backdating; immediate cheque recognition; full and repeated dishonour; bill deletion/reduction/restoration; no cash reassignment; receipt edit/reversal; request retries, payload conflicts and competing saves; stale versions; module/firm/history denials; cross-firm aggregates; audit-failure rollback; customer changes; bill-edit/receipt-save races; and populated-history migration preservation/reapplication. Existing finance, authorization, commercial and print/Studio regressions supply the remaining preserved-workflow coverage.

The payment browser uses actual React and Express APIs, not mocked business responses. It checks searchable customer selection and the modal customer, backdated cheque plus deductions, CAB/OBB, original/cancelled category history, expandable reversal evidence, complete dishonour, excess cash, receipt edits/reversal, deduction-only excess validation, edits after settled bill reduction/deletion, and Payments module controls. The existing complete browser command additionally covers opening/advance CRUD, transaction display boundaries, billing/OCR/PO and quotation flows, PDF previews/downloads, Studio editing/publication/conflict/history/reapplication, responsiveness, permissions and recovery. The restricted browser separately verifies itemized taxed creation and retained-PO bill editing without Settings, Studio or PO grants.

Early iterations found and corrected a MariaDB repeatable-read race during concurrent bill reduction and receipt creation, receipt-edit defaults after reconciliation, modal exit-animation timing in the browser fixture, strict query-result type inference, and a migration string quoting error. None is waived as an acceptable final failure. Expected authorization denials and injected audit failures appear on stderr; assertions and process exit codes determine the results. Rendering resource/time limits were not relaxed.

Evidence: `C:/Users/hp/AppData/Local/Temp/uts-phase2-final-tu3aequv/` contains `typecheck-complete.log`, `build-complete.log`, `payment-migration-final.log`, `server-full-final.log`, `browser-full.log`, `payment-browser-complete.log` and `restricted-browser-final.log`. Earlier all-files evidence remains under `C:/Users/hp/AppData/Local/Temp/uts-phase2-h3p4qjxs/server-full.log`.

## 10. Changed files

This list is relative to the verified Phase 1 correction baseline, rather than treating the pre-existing dirty tree as Phase 2 work.

- `server/migrations/202612260001_payment_settlements.cjs`, `202612260002_receipt_revision.cjs`
- `server/scripts/migrate-payment-settlements.ts`
- `server/src/shared/payment-allocation.ts`
- `server/src/services/payment-settlement.service.ts`, `customer-finance.service.ts`, `transaction.service.ts`, `record-query.service.ts`, `module-permissions.service.ts`, `audit-query.service.ts`, `installation.service.ts`
- `server/src/routes/customer-finance.routes.ts`, `business.routes.ts`, `transaction-workspace.routes.ts`
- `src/components/CustomerPayments.tsx`, `CustomerFinance.tsx`
- `src/pages/CustomerFinancePage.tsx`, `UserManagement.tsx`
- `server/tests/payment-settlement.test.ts`
- `tests/phase2-ui-acceptance.mts`, `finance-ui-acceptance.mts`
- `PHASE_2_ALLOCATION_POLICY.md`, `PHASE_2_IMPLEMENTATION_REPORT.md`

No dependencies, stylesheet, bill designs or rendering engines changed for Phase 2.

## 11. Known limitations

Balances are current authoritative aggregates, not historical as-of/running statements. Receipt/reversal dates and immutable change evidence are preserved for future reporting. There is no receipt PDF/statement export or banking integration in this phase. The global settlement mutex deliberately serializes financial mutations; this suits the existing application but is a throughput limit for a much larger installation. History lists currently use the existing client-paginated table pattern. Selected-bill forms are limited to 500 bills and 100 deduction entries per Save.

Audit protection remains at the application boundary; trusted host/database administrators can alter storage. Existing build-size warnings are retained. Employee access to this workflow requires Customer Finance View plus the appropriate Payments actions, with separate bill-detail permissions when needed.

## 12. Business decisions

The proposed deductions-before-cash priority and retain-oldest-allocation reconciliation were documented and presented for preference before implementation. The implementation uses that disclosed deterministic policy; no user reply confirming a different priority was received. Categories are user-entered text. Receipt customer changes require reversal/new entry, and cancelled deductions are never resurrected by bill restoration. These choices are listed explicitly rather than silently treating them as earlier requirements.

## 13. Phase 3 readiness

Phase 2 supplies actual receipts, distinct cash/deduction allocations, retained reversals, authoritative current balances, permissions and canonical reconciliation seams. Phase 2 verification is complete: all required checks passed. The foundations are ready for separately requested Phase 3 work under the disclosed allocation policy. Historical reporting can build on retained business dates and revisions without introducing a second billing/accounting model. No Phase 3 work, deployment, backup feature, Gmail or Google Drive integration was started.
