# Phase 3 Architecture & Requirements Assessment

Assessment date: 26 December 2026, Asia/Karachi. Scope: Customer Ledgers, Statements and Financial Reports. **Read-only assessment; no Phase 3 implementation.** Only this repository file was created.

## 1. Executive summary

**The system is ready to extend with reporting, but it cannot presently promise complete historical statements for arbitrary past dates.** Corrected Phases 1–2 supply signed openings, advances, actual receipts, categorized deductions, retained allocation/reversal history and authoritative current CAB/OBB. Reuse those services, canonical IDs, decimal arithmetic, permissions, React components and PDF infrastructure. Add reporting projections of the same accounting facts, never a second accounting model.

Three prerequisites control implementation:

1. Define business date versus recorded/change time and information cutoff. Current APIs do not record a separate effective date for reversals/corrections.
2. Establish a verified historical coverage boundary and capture complete financial revisions going forward. Existing evidence can recover some history, but older audit rows lack structured states and operations are not grouped atomically for replay.
3. Preserve global customer-finance totals without exposing restricted firm/bill/payment/audit detail. CAB cannot be split by firm: advances and receipts have no owning firm.

Recommended sequence: coverage/capture and current reports; recorded-history ledgers/statements; approved business-date/as-of reporting and aging; exports and complete regression acceptance. A date filter on current rows is insufficient for historical accounting.

### Confirmed accounting rules

- CAB = signed opening + active advances − actual money received.
- OBB = active canonical bills − active cash allocations − active deduction allocations.
- Bill/Invoice/DC represent one debt; PKR accounting; customer totals combine firms.
- Deductions first, then cash; only selected bills; oldest selected bill date then canonical ID; unallocated cash stays unallocated.
- Dishonour reverses the entire receipt settlement. Save has immediate effects. No approval, posting, clearance or draft stage is proposed.

Evidence: [`customerFinance()`](../../server/src/services/customer-finance.service.ts#L24), [`paymentTotals()` / `billFinancials()`](../../server/src/services/payment-settlement.service.ts#L17), [`planPayment()`](../../server/src/shared/payment-allocation.ts), [`writeReceipt()` / `reconcileBill()`](../../server/src/services/payment-settlement.service.ts#L50). Older “proposed priority” wording in earlier reports is historical; the current request and correction report finalize the allocation policy.

### Inspection and installed facts

Read the five requested reports: `PROJECT_ASSESSMENT_REPORT.md`, `PHASE_1_CORRECTION_REPORT.md`, `PHASE_2_ALLOCATION_POLICY.md`, `PHASE_2_IMPLEMENTATION_REPORT.md` and `PHASE_2_CORRECTION_REPORT.md`. Inspected actual services, frontend, migrations, permissions, dependencies and installed schema. SQL used a standalone connection with `SET SESSION TRANSACTION READ ONLY`, consistent snapshot and rollback. No application startup, migration, mutation/export API, tests or build was invoked. Prior test passes are historical evidence, not new certification.

Observed installation: MariaDB 10.11.16, REPEATABLE-READ; 55 tables including two migration-bookkeeping tables. Corrected Phase 2 migrations through `202612260003_deduction_order.cjs` are recorded. There is one customer/opening, one canonical transaction, three document-version rows, zero advances, zero receipts/deductions/allocations/reversals and 130 audit events. The versions are version-1 creation snapshots of Bill, Invoice and DC—not three financial changes. No captured print snapshots exist. The old `transaction.created` audit contains only `firmId` metadata and no structured before/after/module values. Inspected existing creation timestamps have zero fractional-second precision.

These are actual data-availability limits; they do not prove missing historical activity was zero. No personal fields, credentials or document contents are included. External inspection evidence: `C:/Users/hp/AppData/Local/Temp/uts-phase3-assessment-ag2kml_t/database-inspection.json` and `baseline.json`. Schema sources: [finance migration](../../server/migrations/202612250001_customer_finance.cjs), [payment migration](../../server/migrations/202612260001_payment_settlements.cjs), [revision repair](../../server/migrations/202612260002_receipt_revision.cjs), [ordering migration](../../server/migrations/202612260003_deduction_order.cjs).

## 2. Existing reporting foundations

| Foundation | Reuse and limit | Source |
|---|---|---|
| Customer summary | Combined opening, advances, receipts, allocated/unallocated cash, deductions and CAB/OBB. Current state only; no historical parameters. | [`customerFinance()`](../../server/src/services/customer-finance.service.ts#L24), [`paymentTotals()`](../../server/src/services/payment-settlement.service.ts#L25). |
| Bill financials | Canonical amount, active allocations, outstanding and status. Uses current deletion/allocation state. | [`allocationTotals()` / `billFinancials()`](../../server/src/services/payment-settlement.service.ts#L17). |
| Canonical history | Three linked documents, synchronized version snapshots, audited lifecycle and reconciliation. Deduplicate to one canonical/Bill financial revision. | [`snapshot()` / canonical mutations](../../server/src/services/transaction.service.ts). |
| Receipt history | Content revision distinct from optimistic version; retained allocation cancellations/reversal links; deduction categories and stable order. Not a temporal query engine. | [`snapshot()` / `reverseAllocations()` / `readReceipt()`](../../server/src/services/payment-settlement.service.ts#L31). |
| Opening/advance evidence | Latest state in operational tables; corrected mutation audits contain before/after states. Opening has no dedicated version table. | [`saveOpening()` / `writeAdvance()`](../../server/src/services/customer-finance.service.ts#L14). |
| Audit isolation | Source module, all represented firms, deleted-bill checks, unknown-scope denial and authorized pagination. | [`auditVisibility()` / `auditEvents()`](../../server/src/services/audit-query.service.ts). |
| Existing Reports | Commercial counts/totals, search, firm/date filters, server paging and CSV. Financial ledgers are missing. KPI query is separate from filtered list; do not duplicate that mismatch. | [`Reports`](../../src/pages/Reports.tsx), [`workspaceSummary()`](../../server/src/services/summary.service.ts), [`queryRecords()`](../../server/src/services/record-query.service.ts). |
| Finance UI | Searchable customer, global summary, visible bills, payments/reversals and advances. Current receipt/bill lists load all rows with repeated entity queries. | [`CustomerFinancePage`](../../src/pages/CustomerFinancePage.tsx), [`CustomerFinance`](../../src/components/CustomerFinance.tsx), [`CustomerPayments`](../../src/components/CustomerPayments.tsx), [`Advances`](../../src/pages/Advances.tsx). |
| Components/navigation | Reports route, module guard, custom React/CSS tables, selectors, modals, date fields and icon actions. Preserve actual implementation; do not introduce the unused libraries described in older stack guidance. | [`App`](../../src/App.tsx), [`Sidebar`](../../src/components/Sidebar.tsx), [`DataTable`](../../src/components/DataTable.tsx), [`business.ts`](../../src/business.ts). |
| CSV | Authorized commercial export, quoted cells, formula-prefix defense, UTF-8 BOM, audit and client Blob download. No financial/native Excel exporter. | [`/export`](../../server/src/routes/business.routes.ts#L119), [`exportCsv()` / `exportRecords()`](../../src/business.ts#L50). |
| PDF/Studio | PDFKit, measured flow/fonts, worker admission/resource limits, private artifacts and commercial authorization. Four commercial kinds; no ledger/statement schema. | [`renderPdf()`](../../server/src/services/pdf.service.ts), [`runPdfWorker()`](../../server/src/services/studio-render-runner.service.ts#L18), [`renderPrintContext()`](../../server/src/services/print-dispatcher.service.ts#L10), [`authorizedDocument()`](../../server/src/services/document-print.service.ts#L9). |

Existing CSV accumulates records in memory across separate paged queries; reuse its escaping/download patterns, not its snapshot strategy for statements. Existing commercial UI converts amounts to Number. Financial computation must retain DECIMAL/decimal.js strings through aggregation and rendering. [Export route](../../server/src/routes/business.routes.ts#L119), [Reports](../../src/pages/Reports.tsx), [database client](../../server/src/database/knex.ts).

## 3. Requirements coverage matrix

| Requirement | Available foundation | Missing for completion |
|---|---|---|
| A. Account ledger | Opening/current advance/receipt amounts and dates; CAB formula; edit/reversal evidence. | Complete movements, running CAB, date basis, carry-forward/opening/closing, customer/all-customer filtering and consistent paging. All-firm is inherent; no firm split of CAB. |
| B. Bill settlement ledger | Canonical identities/current amount, active/cancelled allocations, categories, revisions/reversals, document versions. | Unified timeline, verified original amount, past ownership/lifecycle, operation grouping, past outstanding/status and protected firm/date filters. |
| C. Statement | Customer summary and authorized detail components. | One dated consistent DTO, separate CAB/OBB, range carry-forward, visible-scope disclosure, printable/downloadable report. |
| D. Outstanding/aging | Current OBB, customer/firm IDs and allocation sums. | Historical states, buckets/as-of, grouping, future-date handling and due/overdue policy. No canonical due date/terms exists. |
| E. Financial summaries | Current advances/receipts/cash allocation/unallocated/deduction totals. | Set-based customer totals; period flows versus cutoff stocks; category and dishonour/reversal summaries; applicable firm filters. |
| F. Exports | CSV safety/download; bounded PDF engines. | Financial DTO/rendering, consistent full-range export, permission/audit policy and optional native workbook writer. Preserve bill layouts. |

Sources: [finance](../../server/src/services/customer-finance.service.ts), [payments](../../server/src/services/payment-settlement.service.ts), [commercial query](../../server/src/services/record-query.service.ts), [Reports](../../src/pages/Reports.tsx), [CSV](../../server/src/routes/business.routes.ts#L119), [dependencies](../../server/package.json).

## 4. Historical reconstruction feasibility

### 4.1 Evidence classes

**P:** directly provable retained fact/current observation, within its scope. **R:** conditionally reconstructible from a complete validated audit/version/reversal chain. **N:** new forward capture/schema required for a guarantee. **U:** unavailable or ambiguous evidence; never infer zero.

| Historical value | Feasibility and safe rule | Source |
|---|---|---|
| Past/running CAB | Current CAB is P. Past opening/advance/receipt states are R with complete chains, N for guaranteed future capture, U before gaps. Latest entry-date filtering fails after edits/deletions. | `saveOpening()`, `writeAdvance()`, `customerFinance()` in [finance](../../server/src/services/customer-finance.service.ts); `writeReceipt()` in [payments](../../server/src/services/payment-settlement.service.ts). |
| Past OBB | Current OBB is P. Historical bill state AND contemporaneous allocation/lifecycle states are R together. Never mix old bill totals with current allocations. | `billFinancials()` / `reconcileBill()` in [payments](../../server/src/services/payment-settlement.service.ts), `updateTransaction()` in [transactions](../../server/src/services/transaction.service.ts). |
| Bill total before edits | Saved snapshot values are P. Canonical chronological history is R after linked-document deduplication/lifecycle validation. First retained snapshot need not be original. | [`snapshot()`](../../server/src/services/transaction.service.ts#L18), [`selectPrintSnapshot()`](../../server/src/services/document-print.service.ts#L15). |
| Allocation before reconciliation | Allocation IDs/amounts/revisions/cancellation links are P. Recorded-cutoff state is R; same-second cancellations/replacements require snapshots/grouping, not UUID order. | [`reverseAllocations()` / `reconcileBill()`](../../server/src/services/payment-settlement.service.ts#L44), [allocation schema](../../server/migrations/202612260001_payment_settlements.cjs). |
| Receipt edits/reversals | R from prior full reversal states, next submitted content and current revision. Deduction-free content revisions still exist; MAX(deduction revision) is insufficient. | [`writeReceipt()`](../../server/src/services/payment-settlement.service.ts#L50), [revision repair](../../server/migrations/202612260002_receipt_revision.cjs). |
| Dishonour timing | Current full reversal is P. Retained reversal/audit timestamps are R for recorded time. A separate earlier bank-return/effective date is U: API does not capture one. | [`writeReceipt(...,'dishonour')`](../../server/src/services/payment-settlement.service.ts#L50), [routes](../../server/src/routes/customer-finance.routes.ts). |
| Backdating | Current business date/recorded evidence P; earlier changed dates R through complete states. Prior issued reports cannot be reproduced from today's rows alone. Knowledge cutoff is N. Future dates also pass validation. | [`validDate()` / `transactionSchema`](../../server/src/services/workflow-policy.service.ts#L11), finance/payment schemas. |
| Historical categories/order | Category/amount/remarks and allocation links P. New submitted order P; recovered edited order R. `legacy-display` original submission order U. Never reallocate history using that fallback. | [ordering migration](../../server/migrations/202612260003_deduction_order.cjs), [`writeReceipt()`](../../server/src/services/payment-settlement.service.ts#L50). |
| Customer/firm ownership | Bill firm cannot change; bill customer can, cancelling allocations. Receipt customer is fixed; advance customer can change. Past ownership is R from adequate versions, not current directory associations. | [`updateTransaction()`](../../server/src/services/transaction.service.ts#L115), [`writeReceipt()`](../../server/src/services/payment-settlement.service.ts#L50), [`writeAdvance()`](../../server/src/services/customer-finance.service.ts#L41). |
| Names/firm associations | Current relation rows are replaced without validity dates. Corrected snapshots/audits may recover names/associations (R); missing older states U. Display historical labels with IDs and current access checks. | [`syncRelationalMaster()`](../../server/src/services/relational-master.service.ts), [`registerMaster()`](../../server/src/services/master-registration.service.ts), [`snapshot()`](../../server/src/services/transaction.service.ts#L18). |
| Deleted/purged evidence | Soft-deleted states often R. Print/settlement/customer-finance history blocks many purges. Operational purge can remove versions/scrub data; corrected purge audit can retain states, but old coverage is not guaranteed. | [permanent handler](../../server/src/routes/business.routes.ts#L246), [`changeDeletion()`](../../server/src/services/transaction.service.ts#L154). |

No populated active receipt/advance history exists locally to validate operational replay. Installed legacy creation audit lacks financial states; the three creation versions prove saved document values, not universal completeness. The finance migration's aggregate zero-initialization event is not a per-customer opening revision chain. A pre-capture report cannot silently assume zero receipts/advances. [Finance migration](../../server/migrations/202612250001_customer_finance.cjs), installed inspection above.

### 4.2 Recommended temporal contract

Distinguish three named views:

1. **Operational current:** precisely the existing all-active-record formulas, no date cutoff. Reconciliation reference; includes future-dated active records today.
2. **Recorded-history:** state after complete committed financial operations through cutoff. Show business date alongside recorded/change date. Backdated Save affects this timeline when recorded. Recommended first guaranteed historical view from coverage start.
3. **Business-date statement:** proposed effective movements with explicit information cutoff. Later edits may restate prior periods. Always show both `asOf` and `knownAt`/operation cutoff; never imply today's restatement is an unchanged previously issued statement. Owner decision required.

Capture UTC `DATETIME(6)` operation time; use Asia/Karachi dates/boundaries. Inclusive user ranges become `[midnight(from), midnight(to+1 day))`, not UTC midnight or 23:59:59. Existing session timezone is SYSTEM and old timestamps are second-resolution: validate old conversion assumptions. Timestamps alone do not prove commit order.

Proposed effective rules for confirmation: corrections supersede old content at original/new business dates; opening revisions replace rather than add openings. Advance customer transfer removes old-customer and adds new-customer effects. Deletion/dishonour takes effect on recorded Karachi day unless a separate validated reversal business date is deliberately added. Capture compensating/restated changes without double-counting old/new receipt versions.

A receipt predating a bill changes CAB on receipt date, but allocation cannot reduce debt before the bill exists. Proposed allocation effective date is no earlier than both bill and receipt dates; cancellation cannot precede application. Date edits must revise dependent effective intervals atomically. This changes reporting dates only, never allocation targets or operational effects. Reject ambiguous histories instead of hiding impossible negative states.

**Future dates:** effective today-cutoff may differ from operational current. Show a future-dated bridge instead of changing existing Save behavior or claiming a reconciliation failure. Recorded-history can include a future business date already recorded. [`validDate()`](../../server/src/services/workflow-policy.service.ts#L11), current aggregate functions above.

### 4.3 Coverage/recovery policy

Track per-domain/customer/source `complete`, `partial`, `baseline-only`, `unavailable` and coverage start. Missing evidence is not zero. Unsupported cutoffs return proposed HTTP 422 `HISTORICAL_COVERAGE_UNAVAILABLE`, or clearly partial evidence with unavailable opening/closing amounts—not a normal exact statement.

Create an observed activation baseline from authoritative state. It means observed now, never inferred original creation. Extend coverage backwards only after deterministic source-version validation and equality to the baseline. Retain evidence/provenance; do not alter old audits, backdate baselines, invent missing originals or overwrite deduction `order_source`. Report completeness is the weakest required domain. [Audit service](../../server/src/services/audit-query.service.ts), [ordering migration](../../server/migrations/202612260003_deduction_order.cjs), [original selection](../../server/src/services/document-print.service.ts#L15).

## 5. Missing schema/data requirements

The following are **proposed additive migrations**, not implementation files or executed migrations. Keep canonical financial tables authoritative.

### 5.1 Financial reporting capture

| Proposed storage | Minimum fields/constraints | Purpose |
|---|---|---|
| `uts_financial_operations` | Ordered BIGINT ID, unique UUID operation key, UTC recorded_at(6), actor, kind, request reference, linked audit references, schema version. | Group all financial changes in one committed Save/reversal/reconciliation. Stable cutoff and duplicate-replay protection. |
| `uts_financial_state_versions` | Operation FK + deterministic position; source type/ID and domain revision; customer ID, firm ID when applicable; business date; action/reversal reason; typed indexed DECIMAL amounts; bounded before/after detail; ownership, lifecycle, deduction order/source and affected allocation IDs; source provenance. Unique source-transition identity. | Append-only historical projection, including allocation application/cancellation versions. Never overwrite old historical rows. |
| `uts_financial_history_coverage` | Domain/customer/source scope, observed baseline operation/time, completeness intervals, unknown reason, provenance and versioned recovery result. | Prevent unsupported precision and record deterministic recovery coverage. |

Snapshot names/labels required by statements, not credentials or unrelated master fields. Capture canonical changes, historical facts and existing audit in the **same Knex transaction**; any failure rolls back all three. Validate factual deltas against states, but never maintain independently spendable balances. These are projections, not extra receipts or credit. Hook `saveOpening()`, `writeAdvance()`, every `writeReceipt()` branch, `createTransaction()`, `updateTransaction()`, `changeDeletion()` and `reconcileBill()`; also capture relevant master identity/association changes. Sources: [finance](../../server/src/services/customer-finance.service.ts), [payments](../../server/src/services/payment-settlement.service.ts), [transactions](../../server/src/services/transaction.service.ts), [relational master](../../server/src/services/relational-master.service.ts).

**Ordering:** auto-increment audit IDs do not establish commit order. For stable operation cutoffs, extend existing financial serialization to every financial mutation, including opening, advance and canonical creation. Assign operation sequence while holding the settlement lock through transaction completion; gaps from rollback are harmless. Preserve master/firm-before-settlement lock order and inspect any locks taken after admission. Current-read rules after waiting remain essential. Test deadlocks and races, including paths that previously lacked this lock. No new worker/approval/posting stage. [`lockSettlements()`](../../server/src/services/payment-settlement.service.ts#L16), [`updateTransaction()`](../../server/src/services/transaction.service.ts#L115), [`lockPrintFirm()`](../../server/src/services/print-context.service.ts).

### 5.2 Query indexes and optional fields

- Add measured customer/date/ID indexes to advances and receipts; receipt/time/ID on reversals. Reuse allocation active-state indexes and deduction revision/position uniqueness.
- Canonical bill date is in JSON, with no typed bill-date index. Propose additive `bill_date DATE`, backfilled only from valid persisted canonical dates and maintained by canonical writes. Candidate indexes: `(customer_id, deleted_at, bill_date, id)` and `(firm_id, deleted_at, bill_date, id)`, subject to EXPLAIN. Never substitute PO date.
- History indexes: `(customer_id, operation_id, position)`, `(source_type, source_id, domain_revision)`, `(firm_id, operation_id)` and effective-date keys if approved. Avoid parsing every audit JSON on every request.
- No due-date field is needed for bill aging. True contractual overdue requires approved due-date/terms fields and unknown—not fabricated—legacy values.

Evidence: installed indexes, [record date queries](../../server/src/services/record-query.service.ts), [payment migration](../../server/migrations/202612260001_payment_settlements.cjs), [PO identity](../../server/src/services/po-identity.service.ts).

### 5.3 Activation and migration safety

Deploy capture hooks and schema together, excluding new financial migrations from unattended startup as Phase 2 does. Apply explicitly, create baseline/coverage marker under the financial mutation boundary, then resume writes. Prevent successful uncaptured mutations during activation; hooks must fail safely if required schema/activation is missing.

Guard each DDL stage, commit per-entity recovery atomically, use idempotent source keys/restart markers and separately guarded indexes. Never reset the active database or rewrite old audit/reversal/deduction content. Reconciliation discrepancies stop recovery; they do not justify changing balances. Rehearse populated upgrades and interruptions at ALTER/backfill/activation in generated databases. [Phase 2 correction report](PHASE_2_CORRECTION_REPORT.md), [restartable revision repair](../../server/migrations/202612260002_receipt_revision.cjs).

## 6. Proposed report designs and calculations

All reports visibly state PKR, scope, date basis, range/as-of, information cutoff and coverage. These are proposed designs using the existing visual system.

### A. Customer Account Ledger

Filters: customer ID or paged all-customer summary, from/to, date basis. Columns: recorded date, business date, source type, permitted reference/remarks, increase, decrease, running CAB. Use neutral signed-account labels; do not assume a positive CAB is conventional receivable debt.

Carry-forward is CAB strictly before range start; closing = carry-forward + eligible signed movements. Compute carry-forward across all prior eligible history, not just the page. The saved opening is not automatically the selected period's opening.

Recorded-history deltas: advance create +amount; edit −old for old customer +new for new; delete −old. Receipt create −actual amount; edit +old actual −new actual; reverse/dishonour +full current actual once. Opening correction = new signed opening −old. Bills/deductions/allocations have zero CAB effect; reconciliation belongs in settlement history, not cash rows. Business-date mode uses Section 4's supersession/reversal rules. [Finance writers](../../server/src/services/customer-finance.service.ts), [receipt writer](../../server/src/services/payment-settlement.service.ts#L50).

Without source View, do not return pseudo-redacted rows containing receipt IDs/types/timestamps. Offer summary-only output or deny a requested complete ledger. Requiring an extra module to view detail must not remove the existing global summary exception.

### B. Customer Bill Settlement Ledger

Filters: customer, readable firms, bill-date range, as-of/basis, status. Columns: canonical/Bill ID, date/firm, original amount **only with verified original provenance**, amount at cutoff, cash, categorized deductions, remaining and status. Expand authorized operation/revision history with cancellation/reversal reasons, category/remarks and before/after outstanding. Name first observed amount separately from original amount.

At cutoff: `outstanding_b = active_bill_amount_b − active_cash_b − active_deductions_b`; deleted/nonexistent bills contribute zero. Negative reconstruction signals inconsistency; do not conceal it with a report-only clamp. Sum canonical IDs once. Positive debt without settlement is unpaid; settlement plus positive remaining is partial; zero remaining with settlement is fully settled. A zero-value bill is zero-value/settled, not unpaid. Preserve operational labels while defining report wording. [`billFinancials()`](../../server/src/services/payment-settlement.service.ts#L21), [`changeDeletion()`](../../server/src/services/transaction.service.ts#L154).

### C. Customer Statement

A4 portrait with existing typography/colors: customer, period/basis/scope; separate CAB and OBB; account carry-forward/movements/closing; outstanding bills grouped by allowed firm; allocation/unallocated and categorized/reversal sections only with source rights. This is a report snapshot, not a new Bill/Invoice/DC or debt.

Label **all-firm customer totals** separately from **bills visible to you**. Do not add invented balancing rows for hidden firms or suggest visible rows equal global OBB. Full-detail mode requires all participating source/firm permissions; summary-only mode explicitly omits detail. Compute sections in one snapshot, following the current component's global/visible distinction. [CustomerFinance](../../src/components/CustomerFinance.tsx).

### D. Outstanding Bills & Aging

Use bill and allocation state at the same verified cutoff, include remaining > 0 and group by customer/firm/bill. Group totals must equal included canonical rows. Effective mode excludes bills not yet effective; recorded mode displays any already-recorded future-dated bills separately.

Recommended disjoint elapsed-calendar-day buckets: 0–30, 31–60, 61–90, **91+**. Requested “90+” overlaps 61–90; label the last bucket “Over 90” unless another split is confirmed. Age = Karachi as-of date −bill date. Place the entire remaining amount of a partial bill in its bill-age bucket; receipts are not independently aged debt. Never force a negative age into 0–30.

There is no due date/terms field, so contractual overdue cannot be proven. Initially show age/partial settlement and “due date not recorded”; add true overdue only after Section 12's decision. [Transaction schema](../../server/src/services/workflow-policy.service.ts#L20), [canonical service](../../server/src/services/transaction.service.ts), [bill financials](../../server/src/services/payment-settlement.service.ts#L21).

### E. Financial Summary Reports

Separate **stocks at cutoff** from **flows during period**:

- Stocks: CAB/OBB, active advances, active actual receipts, cash allocated/unallocated, active deduction allocations by stored category.
- Flows: named gross/net creation/edit/reversal/dishonour and allocation/cancellation effects in range. Never sum every receipt snapshot/revision or count bill reconciliation as cash received.
- Categories sum **active allocated deductions**, not all original deduction entries; reconciliation may cancel part of an original entry. Original/cancelled evidence is a separately permitted view. Retain category text and relevant revision/order source; no implicit renaming or UUID chronology.
- Dishonour counts distinct reversal operations, full cash reversed and deductions cancelled. Repeated requests count once. Multi-row reconciliation can create multiple reversal records in one Save; operation counts require grouping.

`unallocated = active actual receipts −active cash allocations`. CAB and OBB remain separate; no netting credit against unpaid bills. [`paymentTotals()`](../../server/src/services/payment-settlement.service.ts#L25), [`reconcileBill()`](../../server/src/services/payment-settlement.service.ts#L146), [`planPayment()`](../../server/src/shared/payment-allocation.ts).

**Firm filters:** scope debt, cash allocations and deduction allocations tied to that firm's canonical bills. Openings/advances/receipt money/unallocated money are global; receipts may span firms. Never duplicate full receipt amounts into each firm or prorate cash ownership. Display non-applicable metrics as global separately or suppress them; CAB remains all-firm. [Finance schema](../../server/migrations/202612250001_customer_finance.cjs), [receipt schema](../../server/migrations/202612260001_payment_settlements.cjs).

## 7. Permission and information-isolation matrix

Existing modules grant View/Create/Edit/Delete; firm actions include read/print/export. No existing global report-export capability exists. Reports View cannot bypass Finance, Payments, Transactions, firm, Recycle or Audit boundaries. [Module service](../../server/src/services/module-permissions.service.ts), [business middleware](../../server/src/routes/business.routes.ts#L51).

Every row below requires an active authenticated user:

| Projection | Required module View | Firm/deletion boundary | Audit View |
|---|---|---|---|
| Combined current/covered historical customer totals | Reports + Customer Finance | Global exception; no receipt/bill identity, hidden-firm grouping or event metadata. Customer identity uses existing finance allowlist. | Not required. |
| Complete CAB ledger | Reports + Customer Finance + Advances + Payments | Global account sources. No bill/allocation snapshots without their rights. Without source grants: summary-only or deny complete detail. | Only for raw evidence drill-through. |
| Bill debt/outstanding/aging | Reports + Customer Finance + Transactions | Every represented firm Read. Currently deleted sources require Recycle Bin View even for an earlier cutoff; do not revive denied IDs through history. | Not required for normalized financial rows. |
| Allocation/category/receipt-reversal detail | Above + Payments | Apply retained bill scope as `readReceipt()` does; no other firm's before/after states. Finance global deduction total stays summary-only. | Required for raw audit snapshots. |
| Customer/firm bill groups | Reports + Customer Finance + Transactions | Only readable firms; count/sum after authorization. Arbitrary excluded-firm filters must not expose hidden aggregates. | Not required. |
| Combined statement | Union of requested section/source View grants | Explicit global summary + authorized detail; full-detail request denies if required scope is unavailable. No hidden data embedded in JSON/PDF/CSV. | Only for requested raw evidence; omit by default. |
| Audit/history aliases | Audit + source modules | All represented firms, deleted-state and legacy-scope restrictions. | Required. |
| Commercial document PDF link | Transactions/source permission | Existing document authorization and firm print/export; existing deleted-print behavior unchanged. | Not required. |

**Export recommendation:** firm detail print/download also requires existing firm print/export on every represented firm, including historical scope. Initial global/all-firm account/combined-statement exports remain Super-Admin-only, consistent with `/export`; authorized employees retain global summary viewing. Enabling employee global exports requires an explicit global capability, not misuse of Reports Create/Delete or inference from firm assignments. This is an essential decision below. Expose download eligibility before preparation. [Existing export](../../server/src/routes/business.routes.ts#L119), [`authorizedDocument()`](../../server/src/services/document-print.service.ts#L9).

Authorize before counts, pagination, grouping, rendering and serialization. Use current permissions on historical identities; historical membership grants no current access. Protect IDs, event types/timestamps, filenames, remarks, evidence references, cursors and export errors as well as amounts. Filter combinations must not become aggregate-differencing bypasses. Recheck permission on download/link; no public artifact URL. Super Admin remains authorized; unknown legacy scope fails closed. [Audit visibility](../../server/src/services/audit-query.service.ts), [`readReceipt()`](../../server/src/services/payment-settlement.service.ts#L125), [adversarial tests](../../server/tests/phase2-corrections.test.ts).

## 8. Recommended backend/frontend architecture

### 8.1 Proposed service boundaries

- `financial-history.service.ts`: transactional capture, baselines, chain validation, coverage and ordered source-state reconstruction. Reporting GETs never perform recovery writes.
- `financial-report-access.service.ts`: shared report/source/firm/deletion capabilities using existing grants/permit and receipt/audit restrictions.
- `customer-ledger-report.service.ts`: CAB movement, carry-forward and running totals.
- `bill-settlement-report.service.ts`: canonical state, allocation history, status and verified original amount.
- `financial-summary-report.service.ts`: set-based stocks/flows, categories, aging and customer summaries.
- `financial-report-export.service.ts` / `statement-renderer.service.ts`: same authorized immutable DTO to PDF/CSV/workbook; no separate calculations.
- `financial-reports.routes.ts` plus shared Zod query/DTO definitions. Explicitly gate/mount `/reports/financial`; current prefix middleware does not establish these combined permissions automatically.

These are plans, not files created. Keep existing current services as reconciliation reference; reuse decimal/planner helpers, not all-row `listReceipts()` N times or raw private snapshots. [Routes](../../server/src/routes/customer-finance.routes.ts), [middleware](../../server/src/routes/business.routes.ts#L51), [`listReceipts()`](../../server/src/services/payment-settlement.service.ts#L139).

### 8.2 Proposed API contract

Under `/api/v1/business/reports/financial`:

| GET endpoint | Purpose |
|---|---|
| `/customers` | Paged customer balance/search summaries. |
| `/customers/:id/account-ledger` | Complete or explicitly summary-only CAB output. |
| `/customers/:id/bill-ledger` | Authorized bill/settlement rows. |
| `/customers/:id/statement` | Consistent combined DTO and capabilities. |
| `/outstanding` | Customer/firm/bill grouping, aging, as-of. |
| `/summary` | Cutoff stocks and explicitly named period flows. |
| `/.../export?format=pdf|csv|xlsx` | Identical filters/cutoff/DTO plus export rights; reject unsupported format. |

Parameters: validated customer IDs; authorized firm IDs only where meaningful; real from/to/asOf with from ≤to; `dateBasis=recorded|effective`; `knownAt`/cutoff token; allowlisted grouping/status/sort; bounded search and limit ≤100; cursor. Reject a firm filter on CAB and contradictory date options. Effective mode stays unsupported until its policy/capture are ready.

Metadata: currency, scope, timezone, basis/range/as-of, capturedAt, snapshot cutoff, coverage/completeness, authorized sections, counts/totals. Amounts are fixed two-decimal strings. Evidence refs are caller-safe only; raw IDs require source permission. Opaque/user-bound signed cursors encode allowed scope/sort/cutoff and reject tampering or scope changes; a client operation ID cannot bypass authorization.

### 8.3 Calculations and performance

Use one consistent read transaction for report facts/totals/coverage. Across requests, pin the ordered operation cutoff so later writes do not shift pages; immutable capture supports replay. MAX(audit.id) alone is insufficient. Before capture, current reports may use one atomic read but cannot claim cross-request historical reproducibility.

Push authorized indexed filters into SQL; preaggregate allocations by canonical bill; group customer totals set-wise. Compute running totals over full eligible sequence plus carry-forward before paging. Cursor order: `(chosen date, operation_id, within-operation position)`; UUID is identity, not chronology. Display state after whole operation, not intermediate receipt-edit/reconciliation states. Historical stock reports select state at cutoff, not sum all snapshots.

Bound interactive pages at 100. Set documented measured export row/page limits and reject before truncation; split large PDFs by period. Rendering uses captured DTO after releasing DB transaction, through existing worker bounds. Measure EXPLAIN/query counts on large isolated datasets; no active-data load experiments. [Query pagination](../../server/src/services/record-query.service.ts), [current finance N+1](../../server/src/services/customer-finance.service.ts#L76), [render limits](../../server/src/services/studio-flow-renderer.service.ts#L13).

### 8.4 Frontend

Extend Reports with financial selector/subviews while preserving Commercial Reports. Link Customer Finance to ledger/statement with customer preselected. Proposed components: `CustomerAccountLedger`, `CustomerBillLedger`, `CustomerStatementPreview`, `OutstandingAgingReport`, `FinancialSummaryReport`, shared `FinancialReportFilters`.

Reuse `SearchableSelect`/`RecordSelect`, `useSavedState`, date fields, server-paged `DataTable`, `Modal`, `IconAction`, `StatusPill`, `DocumentPreview`, existing title/back controls, responsive tables and DM Sans/Manrope navy/light/gold styling. Show separate CAB/OBB, scope/date/coverage near filters and inline errors. CAB must remain visibly all-firm despite an incompatible header firm. No new transaction-page finance panel, document design, Studio kind or navigation system. [Reports](../../src/pages/Reports.tsx), [CustomerFinancePage](../../src/pages/CustomerFinancePage.tsx), [DataTable](../../src/components/DataTable.tsx), [App](../../src/App.tsx), [styles](../../src/styles.css).

## 9. PDF/Excel export strategy

**PDF:** report-specific A4 portrait rendering with installed PDFKit/approved fonts and bounded worker infrastructure. Reuse measured wrapping, repeated table headers, page numbers and resource validation patterns; do not fabricate an invoice or fifth Studio commercial kind. Add a narrowly scoped worker report task. Preserve 2 active slots, queue 4, 20-second time/wait budgets and existing memory/page/byte limits. Fail clearly or narrow period instead of relaxing existing commercial protection. [`runPdfWorker()`](../../server/src/services/studio-render-runner.service.ts), [worker dispatch](../../server/src/services/studio-render-worker.ts), [`RENDER_LIMITS`](../../server/src/services/studio-flow-renderer.service.ts#L13).

Header/footer include customer, scope, dates/basis, generated/captured time, coverage and partial-detail status; right-aligned amounts and repeated carry-forward/column headings. Support required long/RTL text with existing supported font paths, never silent glyph loss. `savedDocumentPdf()` remains independently authorized and unchanged. [Document printing](../../server/src/services/document-print.service.ts).

**CSV:** reuse BOM, quoted escaping, formula neutralization and download helpers, but add a shared tested cell sanitizer including whitespace/control-prefixed malicious strings. Export the same pinned report DTO, not changing `/records` queries. Free text remains literal; no raw audit JSON. Distinguish signed numeric fields from user-controlled text and test negative balances. [Server CSV](../../server/src/routes/business.routes.ts#L119), [client helper](../../src/business.ts#L74).

**Native Excel:** no workbook writer/exporter exists in [dependencies](../../server/package.json). CSV is Excel-compatible but remains `.csv`, never renamed `.xlsx`. If native Excel is in first-release scope, select a maintained server-side streaming OOXML writer during implementation after official-documentation/runtime/security review. No package was selected/installed here. Sheets: scope/metadata, summary, account ledger, bills and permitted settlements/categories. Literal text, no user formulas/macros/external links, typed date/money cells and frozen headers; totals come from DTO. Preserve exact decimal source values where Excel numeric precision is insufficient; round-trip test them.

Export audit: actor, report kind, permitted customer/scope, filters, basis, cutoff, coverage, format and count—not full sensitive rows. No extra financial effects. Prefer immediate authenticated bounded response/stream; no scheduler/background worker/public URL. Any future retention must remain private and reauthorize download; do not repurpose commercial print artifacts. Global versus firm export rules remain Section 7's explicit decision. [Audit writer](../../server/src/services/workflow-policy.service.ts#L67), [artifact service](../../server/src/services/pdf-artifact.service.ts).

## 10. Implementation sequence and verification gates

| Step | Concrete work | Acceptance gate |
|---|---|---|
| 1. Freeze semantics | Confirm only Section 12's decisions; version temporal/scope/coverage and stock/flow contracts. | Backdating, dishonour, future entries and multi-firm receipt examples have unambiguous expected outputs. |
| 2. History foundation | Additive schema/indexes; capture hooks and ordered operations; explicit activation baseline. | Populated/interrupted migrations preserve source data; canonical/capture/audit transaction atomicity; retry/idempotent activation. |
| 3. Legacy validation | Deterministic source-chain validation, evidence classes, incomplete intervals. | Recovered end-state equals authoritative services; missing/corrupt/ambiguous inputs return incomplete, not fabricated zero. |
| 4. Current reports/access | Batched customer summary, bill/settlement and current outstanding/age. | Exact equality to `customerFinance()`/`paymentTotals()`/canonical totals; direct restricted API tests pass. |
| 5. Historical reports | Recorded cutoffs/carry-forward/running balances; approved effective mode/aging; stable paging. | Temporal counterexamples pass; unsupported dates fail explicitly; page/summary/closing values agree. |
| 6. Existing UI | Financial subviews and finance links with existing components/styles. | Full real-API admin/restricted/global-only and mobile tests; no protected payload/DOM content. |
| 7. Exports | PDF/CSV, native workbook if required; same DTO, rights and audit. | Screen/export totals/cutoff/coverage identical; fonts, size bounds, formula safety and revoked access tested. |
| 8. Closure | Adversarial report/finance, full server/browser, typecheck/build and preservation. | Executed evidence; no waived financial/security/history failure; no pass claimed from inspected-only tests. |

### Required test inventory

Extend existing [finance tests](../../server/tests/customer-finance.test.ts), [payments](../../server/tests/payment-settlement.test.ts), [Phase 1 adversarial tests](../../server/tests/phase1-corrections.test.ts) and [Phase 2 corrections](../../server/tests/phase2-corrections.test.ts); add report/history/export suites:

- Positive/negative/zero opening; opening corrections/date changes; boundary carry-forward; advance edit/delete/customer transfer; distinguish an empty report from unavailable history.
- Established opening 100,000 / bill 80,000 / cash 70,000 / deduction 10,000 →CAB 30,000 and OBB zero; three commercial representations counted once. Credit CAB with unpaid bills never auto-offsets OBB.
- Multiple firms; selected-only oldest/date-ID ordering; deductions before cash; excess/unallocated cash; no change to unselected bills; category sums after partial deduction cancellation.
- Receipt before bill, late/backdated Save, future date, changed date/amount, advance/bill customer reassignment, Karachi midnight and inclusive ranges; recorded/effective/known-at differences; names changed after cutoff.
- Bill increase/reduction/delete/restore, customer change, partial allocation replacement; full cheque dishonour/repeat; receipt edits/reversal; same-second operations; multiple reversal rows in one Save; original amount unavailable versus first observed.
- Submitted/recovered/legacy-display ordering, fallback unchanged edit and indistinguishable duplicate entries; missing initial event/reversal, corrupt JSON, old unversioned audit, missing original, purged versions and ambiguous timezone. Never invent chronology.
- Held-lock concurrency barriers; receipt/bill/advance/opening races against reports; idempotent retries/stale conflicts; capture/audit failure rollback. Verify revised lock order does not introduce deadlocks.
- Direct API negative cases: Reports-only, Finance-only/no firms, missing Payments, missing Transactions, one of two firms, no Recycle, no Audit; alternate activity/history/PDF/export routes and cursor/cache errors. No hidden IDs, event types/times, category remarks, counts or filter-differencing leak. Positive Super Admin/legitimate non-payment controls.
- Full carry-forward before page 2; authorized count/paging; stable cutoff while writes occur; all-customer grouping; screen/summary/export totals; query-count/EXPLAIN checks on large generated datasets.
- A4 portrait multipage headers, long/RTL text and fonts, negative balances, separate CAB/OBB and coverage; worker queue/time/page/byte bounds. CSV formulas/quotes/newlines/control prefixes. Workbook literal text/no external links, typed cells and exact large-decimal round trips.
- Preserve commercial originals/Studio matrices, taxed bills, PO/OCR and all browser flows. Full server suite, real-API restricted/global-only acceptance, typecheck/build, exact changed-file and data preservation evidence.
- Migration interruptions after each DDL/backfill/activation boundary; safely rerun populated fixtures without duplicate operations/allocations/effects. Generated databases/private directories only; never reset the active installation.

These are proposed acceptance tests, not executed Phase 3 results. The earlier 207 passing server tests and browser/build checks in [Phase 2 correction report](PHASE_2_CORRECTION_REPORT.md) are a regression baseline, not proof that this proposed reporting layer works.

## 11. Risks and limitations

| Risk | Control and impact | Evidence |
|---|---|---|
| Incomplete pre-capture evidence | Arbitrary historical balances may be unknowable. Require coverage, observed baseline and per-source validation. | Installed old audit shapes; [audit writer](../../server/src/services/workflow-policy.service.ts#L67), [versions](../../server/src/services/transaction.service.ts#L18). |
| Date confusion | Backdating may restate business periods; future records separate current versus dated views. Explicit basis/cutoff and approved effective rules. | [`validDate()`](../../server/src/services/workflow-policy.service.ts#L11), aggregate services, Section 4. |
| No firm ownership for cash/advances | A firm CAB or duplicated/prorated receipt money fabricates ownership. Scope firm filters to bill/allocation facts. | [Finance](../../server/migrations/202612250001_customer_finance.cjs) / [receipt](../../server/migrations/202612260001_payment_settlements.cjs) schemas. |
| Historical disclosure | Reports/exports could expose deleted/mixed-firm snapshots. Source/firm/current deletion checks before projection/aggregation. | [`auditVisibility()`](../../server/src/services/audit-query.service.ts#L7), [`readReceipt()`](../../server/src/services/payment-settlement.service.ts#L125). |
| Ambiguous chronology | Old second-resolution timestamps and UUIDs cannot prove every intra-second balance. New ordered operation capture; unavailable ambiguous legacy states. | Installed precision; [`reconcileBill()`](../../server/src/services/payment-settlement.service.ts#L146). |
| Migrated opening provenance | Initialized zeros are not recovered original business history. Mark initialization/observation boundary. | [Finance migration](../../server/migrations/202612250001_customer_finance.cjs). |
| Volume/resource limits | All-row lists/in-memory CSV unsuitable for unbounded histories. Indexed set queries, stable paging and measured export caps. | [`listReceipts()`](../../server/src/services/payment-settlement.service.ts#L139), [CSV route](../../server/src/routes/business.routes.ts#L119), [worker](../../server/src/services/studio-render-runner.service.ts). |
| Reporting drift | Capture must not become an independently editable cashbook. Transactional source projection; continuous equality checks. | Existing authoritative aggregate functions; Section 5. |
| Lock/upgrade complexity | Complete capture is more than a SELECT page. Review every financial path, activation and interruption. | [`lockSettlements()`](../../server/src/services/payment-settlement.service.ts#L16), [D3 correction](PHASE_2_CORRECTION_REPORT.md). |
| Missing due date/global export grant/XLSX | Do not claim these exist. Age-only reporting, restrictive global exports until confirmed, native writer only when implemented. | Schema, [permission service](../../server/src/services/module-permissions.service.ts), [manifest](../../server/package.json). |

Audit protection is application-enforced; trusted host/database administrators can modify storage. This is not immutable-archive certification, production load testing or a penetration test. No Phase 4 backup/scheduler, hosting, deployment, Gmail or Google Drive work is included.

## 12. Only essential unresolved business decisions

Finalized accounting/allocation rules are not reopened. Three decisions materially change report correctness or access:

1. **Historical date policy:** approve recorded-history as the first exact timeline from verified coverage, and confirm whether business-date statements restate earlier periods after edits. Recommended effective mode uses explicit known-at cutoff, corrected content on business date and reversal/dishonour on recorded Karachi day unless a separate reversal date is deliberately added. Confirm future-date bridging. No exact legacy claims before coverage. This is reporting semantics, not approval/posting.
2. **Aging versus overdue:** approve disjoint 0–30 / 31–60 / 61–90 / 91+ bill-age buckets. Is true contractual overdue required now? Recommended first release is age with due date unavailable. If overdue is required, define due date/terms and leave unknown legacy due dates unknown; never silently assume due on issue.
3. **Employee global exports:** retain current Super-Admin-only global/all-firm export restriction for initial statements, or explicitly introduce a global export capability? Recommended default preserves restriction; firm detail retains source View + firm print/export. Global customer summary viewing remains Finance + Reports View without protected detail.

Native XLSX can be included as a delivery requirement under Section 9; it is not another accounting decision. Styling, exact index names, component names and package selection are implementation choices, not reasons for more business approvals.

## 13. Phase 3 implementation readiness

**CONDITIONALLY READY for separately authorized implementation.** Reusable foundations and schema/service/API/UI/export boundaries are identified. Current reports and forward capture can extend the corrected model. Complete arbitrary legacy as-of statements are **not** ready and cannot be guaranteed from present evidence.

Before enabling historical statements: resolve Section 12's three choices, establish atomic capture/coverage, and prove replay equality/authorization with the specified tests. Historical completeness must be a visible report contract. With no populated active receipts/advances, isolated comprehensive fixtures are essential; do not manufacture operational data to fill that gap.

Only `PHASE_3_ARCHITECTURE_ASSESSMENT.md` was created. No source, UI, schema, migration, dependency, prior report or database data was changed. No tests, build, migrations or server startup were run. Final verification: 1,107 existing project files hashed, zero changed/missing files, this report the sole addition; all 55 database-table counts/content fingerprints unchanged; all report link targets exist; `git diff --check` passed. Evidence: `repository-preservation.json` and `database-preservation.json` in the external assessment evidence directory above. **This is the planning deliverable; stop without implementing Phase 3.**
