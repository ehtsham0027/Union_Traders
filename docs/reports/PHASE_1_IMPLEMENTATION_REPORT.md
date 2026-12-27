# Phase 1 Implementation Report

Date: 25 December 2026. Local Union Traders workspace only.

## 1. Executive summary

Implemented the Phase 1 customer-finance foundation in the existing React/Express/Knex/MariaDB application. Customer Account Balance and Outstanding Bills Balance are independent. Existing canonical itemized transactions, three linked documents, numbering, OCR attachments, and preserved PDFs remain in use.

The latest display instructions are reflected in the UI: transactions show bill totals and taxes; account balances, advances, outstanding balances, and settlement information belong in Customer Finance. There is no financial posting, approval, or release workflow. A successful financial save commits its financial data and audit together.

No receipts, deductions, allocations, cheque processing, statements, new backup features, deployment, or cloud integration were implemented.

## 2. Implemented features

- Existing Add/Edit Customer forms accept signed PKR opening balances and dates. Zero is the default. Editing an opening requires the current opening version; advances remain separate.
- Advances have customer, date, positive amount, and remarks. Create/view/edit/soft-delete are available. Backdated dates are valid. No product or inventory grid is involved.
- Advance creation requires a UUID request key, bound to actor and normalized payload. Repeating a successful request returns the saved advance; reusing the key with different data conflicts. Repeating a deleted creation cannot recreate its effect.
- Advance edits and deletes require a matching version under a row lock. Deletion retains the entry and removes its active account effect.
- Customer Finance shows opening balance, advances, Customer Account Balance, and Outstanding Bills Balance in PKR across **all firms**. Changing the header firm does not scope these aggregates.
- Authorized bill details in Customer Finance show bill total, outstanding amount, and settlement status, scoped to the viewer's readable firms. A global finance grant alone cannot reveal bill details.
- The canonical `uts_transactions` row is the only outstanding debt source. Linked Bill, Invoice, and Delivery Challan are never summed separately.
- Bill save/edit/delete/restore immediately changes the outstanding aggregate through the canonical committed row. Bills never change Customer Account Balance.
- Newly saved transactions are Issued. The financial editor no longer has Save as Draft or a saved-as-draft message. The existing final save confirmation is a single save confirmation, not a separate financial state. Quotation and template design workflows remain intact.

Phase 1 formula: `Account Balance = signed opening + active advances`; Actual Money Received is explicitly zero because receipts are excluded from this phase. `Outstanding Bills = sum of active canonical bill grand totals`. Zero-value bills show Settled; positive bills without allocations show Outstanding.

## 3. Database migrations

`server/migrations/202612250001_customer_finance.cjs` adds:

| Structure | Purpose |
| --- | --- |
| `uts_customer_openings` | One versioned, dated DECIMAL(20,2) signed opening entry per customer |
| `uts_advances` | Positive DECIMAL(20,2) advances with customer FK, date, remarks, version, timestamps and soft deletion |
| `uts_finance_requests` | Actor-bound hashed request keys and payload hashes referencing saved advances |
| `uts_user_modules` | Module/action grants attached to existing users |
| Existing `uts_audit_events` columns | Module, entity, entity ID, action, before values, after values |

Existing customers receive zero opening entries. A customer without an explicitly saved opening entry is reliably treated as zero; the next authorized opening save creates its entry. New UI customers save the displayed zero and date explicitly.

`202612250002_finance_integrity.cjs` idempotently ensures the positive-advance database CHECK and initialization audit event. This follow-up also brings an installation already upgraded by the development startup migrator to the final integrity state.

Both migrations are forward-only to prevent rollback from silently deleting financial history. No existing business/master rows are rewritten or deleted by these migrations.

The local installation was migrated using `server/scripts/migrate-customer-finance.ts`, which prints non-secret preservation counts. Before/after counts matched:

| Existing records | Before | After |
| --- | ---: | ---: |
| Customers | 1 | 1 |
| Firms | 3 | 3 |
| Users | 1 | 1 |
| Catalogue items | 7 | 7 |
| Business records | 23 | 23 |
| Canonical transactions | 1 | 1 |
| Document templates | 15 | 15 |
| Template assignments | 9 | 9 |

The existing customer has one zero opening entry. Existing transaction/document statuses and template assignments were preserved.

## 4. Backend changes

`customer-finance.service.ts` owns signed money/date validation, openings, advance CRUD, exact decimal balance calculations, bill settlement projections, and firm-scoped financial bill details. Financial amounts remain decimal strings, not floating-point running balances. Totals are derived from committed source rows, avoiding a second mutable balance cache.

`customer-finance.routes.ts` adds authenticated endpoints under `/api/v1/business`:

- `GET /customers/:id/finance`: combined aggregates in a consistent database read transaction.
- `GET /customer-finance/customers`: minimal customer identity selector for authorized financial viewers.
- `GET /customer-finance/:id/bills`: authorized firm-scoped bill projections.
- `GET /advances` and `/advances/customers`: advance list and minimal customer selector.
- `POST /advances`, `PATCH /advances/:id`, `DELETE /advances/:id`: immediate transactional mutations.

Existing customer routes integrate opening saves into the master transaction and preserve directory identity locking. Customer edits serialize with the existing master mutex. Directory CRUD checks readable firm associations in addition to module grants, including direct IDs; new firm creation retains its Super Admin restriction. Financial customers cannot be permanently purged through the generic recycle route. Advances have no permanent-delete endpoint.

Existing transaction create/update/delete/restore now audit canonical financial before/after values. Record list and transaction detail APIs expose canonical outstanding projections for permitted integrations, while the transaction UI intentionally omits settlement/account displays.

All customer accounting is PKR. Settings reject non-PKR currency updates, and bill saves reject a pre-existing non-PKR firm currency instead of silently combining unlike currency values. Existing stored settings are not rewritten.

## 5. Frontend changes

- Customer Management reuses the existing modal/form/table design, with signed opening amount/date fields, load protection, and optimistic opening versions.
- Advances reuses Modal and DataTable, with existing icon actions, confirmation before deletion, customer filtering, backdated input, a stable create request ID, and disabled saves during submission.
- Customer Finance has a customer selector independent of the selected firm and explicitly labels combined PKR totals. Customer directory details and advance details link to financial views when permitted.
- Audit History is a paginated read-only screen with actor/time/module/entity/action and expandable before/after metadata.
- User Management adds module action checkboxes to the existing user editor; existing roles and firm assignments remain.
- Sidebar entries, page access guards, customer CRUD, transaction actions, settings saves, editor saves, and recycle actions use module grants alongside existing firm/role restrictions.
- Transactions retain product filtering and purchase-order view/download actions from the earlier work. The list now includes Tax and Grand Total. The editor retains item rates, tax inputs, line totals, subtotal, tax, grand total and PDF preview. Account/advance/outstanding/settlement displays are confined to Customer Finance.

## 6. Permission implementation

`permitModule()` grants Super Admin access and otherwise requires both View and the requested module action. Existing authentication and firm checks still apply. Module grants do not bypass firm print/export/OCR restrictions or existing Super Admin-only administrative protections.

Modules: Dashboard, Transactions, Quotations, Purchase Orders, Customers, Customer Finance, Advances, Products, Firms, Reports, Settings, Recycle Bin, Document Studio, Audit, Users, Backup, Restore. CRUD actions are View/Create/Edit/Delete; existing per-firm read/create/edit/delete/restore/print/export/OCR grants remain separate.

Customer opening edits require customer create/edit access plus Customer Finance Edit. Combined finance visibility requires Customer Finance View, even if the actor has no assigned firms. Global totals do not return transaction lines, uploaded PDFs, internal notes, or foreign-firm records. Financial bill-detail access additionally requires Transactions View and existing readable firms. Advances have explicit global module access because the confirmed advance/customer account model is global.

Existing employees receive conservative module defaults derived from their existing readable firm permissions. New financial, audit, and user-administration privileges are not granted automatically. Legacy user API clients that omit module grants retain the former firm-scoped commercial behavior; explicitly supplied module grants are authoritative. Updating an existing user without module fields preserves its current module grants. User updates retain last-administrator protection and revoke sessions.

Backup/Restore module names are reserved in the permission editor. There are **no browser backup/restore routes** to enable. Existing local backup/restore CLI operations remain trusted-host administrative tools, requiring filesystem/configuration/database access; application grants do not authenticate OS shell users. No new backup/restore workflow was introduced.

## 7. Audit implementation

The existing audit table/helper is extended, not replaced. New events include actor reference, database timestamp, module, entity, entity ID, action, sanitized metadata, before JSON, and after JSON where the operation has business state.

Financial opening/advance mutations and canonical bill financial effects write audit events in the same Knex transaction. Injecting an audit insert failure rolls back the financial write and request completion. Financial deletion audits retain the prior amount/customer/version. Ordinary record deletion and restoration retain state history, and record snapshots add before/after audits for existing versioned mutations.

Existing master creation, settings edits, user/permission changes, profile updates and key Studio mutations also receive structured state auditing. Profile writes/reset invalidation/audit now commit together. Studio draft edits, assignments, archiving, firm fields, creation and asset deletion retain relevant state. Operational events with no meaningful before/after state remain events; old historical audit entries are not fabricated or backfilled with invented values.

Secret-bearing keys (passwords, tokens, credentials, SMTP settings, cookies, encryption material) are redacted recursively. Audit reads require Audit View. No application endpoint updates, deletes or purges audit rows; ordinary record deletion does not cascade to the audit table. This protects application history, not against a database/root/host administrator with direct SQL privileges. There is no claim of tamper-evident external archival or database-admin immutability.

## 8. Test results

The isolated `server/tests/customer-finance.test.ts` exercises all 17 required scenarios, plus independent module actions, aggregate-versus-detail visibility, and directory firm boundaries. The latest completed finance run passed all 20 subtests (21 including the parent test):

1. +50,000 opening gives +50,000 account balance.
2. -10,000 opening gives -10,000 account balance.
3. Opening edits leave advances intact.
4. Opening never changes outstanding bills.
5. +20,000 advance increases the account by 20,000.
6. Editing to 15,000 leaves exactly 15,000 active effect.
7. Soft deletion reverses the advance.
8. 80,000 canonical bill immediately creates 80,000 outstanding.
9. Bills never alter the account balance.
10. Three linked documents count once.
11. Bill edit/delete/restore recalculates outstanding.
12. Backdated dates work; invalid dates/nonpositive or overprecision advances fail.
13. Unauthorized backend module operations fail.
14. Finance viewer sees cross-firm aggregates without unrelated workspace records.
15. Existing PDF generation and canonical document relationships work.
16. Concurrent retries create one advance; changed payloads and stale concurrent updates conflict.
17. Before/after history survives edits/deletions; audit failure rolls back writes; secrets are redacted.
18. Create permission does not imply Edit/Delete.
19. Global finance permission does not reveal unauthorized bill details.
20. Customer edit/delete module grants do not bypass directory firm visibility.

The new real-API browser acceptance covers opening edits, advance create/edit/delete, combined account balances, permission checkboxes, bill taxes/totals visibility, absence of financial account/settlement displays on transaction screens, and absence of financial Save as Draft.

Verification outcomes:

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS, client and server |
| `npm run build` | PASS, client and server; existing Vite chunk-size/Zod annotation warnings only |
| Finance integration | PASS, 20 subtests / 21 including parent |
| Latest billing integration | PASS |
| Financial + print-preservation integration rerun | PASS, 38 tests; all 18 print-preservation tests passed |
| Latest finance + authorization rerun | PASS, 33 tests including directory firm boundaries, revoked sessions and firm print/export restrictions |
| Temporary PO and product matching/filter tests | PASS |
| Updated Studio library/migration/recovery integration | PASS, 15 tests including parent |
| Studio authoring + renderer rerun | PASS, 17 tests; previously failed queue burst passes with reduced contention |
| `npm run test:ui` | PASS, complete real-API browser run including new financial acceptance and existing commercial/Studio/recovery flows |
| Initial unrestricted full server run | 138 tests: 128 pass, 10 fail including parent failures; not claimed green |
| Focused existing S3 schema-documentation test | FAIL: documented first JSON example is not a v1 example; untouched runtime/schema code |
| `git diff --check` | PASS |

The initial full run preceded the completed fixture/default-permission corrections. Its financial currency fixtures, older pre-migration audit fixture and employee published-history default were corrected and rerun. The renderer queue burst passed in the subsequent lower-contention run. The pre-existing S3 documentation-example mismatch remains outside this financial implementation. This report does not claim a subsequent all-files test command completed green.

## 9. Regression checks

Completed targeted billing/authorization, temporary-PO and PO-product tests cover authenticated/firm boundaries, editor documents, original PDF access, independent print/export grants, session revocation, idempotency, canonical relationships, retained attachments, rollback cleanup, filtering and pagination.

Studio migration rehearsal was updated to apply the additive audit columns before invoking the current audit helper against an older synthetic Studio fixture. PKR-specific tests replace old foreign-currency mutation fixtures with PKR formatting changes, preserving their configuration-lock/print-inheritance assertions. Fresh-install tests recognize the intentional system initialization audit event.

Browser checks wait for the actual restore response rather than assuming a transaction commits within 400 ms. The editor now waits for workspace authorization/context before rendering intake controls, preventing an early upload from using uninitialized permissions.

## 10. Changed files

Phase 1 files (earlier PO/design changes in the working tree are preserved):

- `server/migrations/202612250001_customer_finance.cjs`
- `server/migrations/202612250002_finance_integrity.cjs`
- `server/scripts/migrate-customer-finance.ts`
- `server/src/routes/customer-finance.routes.ts`
- `server/src/routes/auth.routes.ts`
- `server/src/routes/business.routes.ts`
- `server/src/routes/settings.routes.ts`
- `server/src/routes/transaction-workspace.routes.ts`
- `server/src/services/customer-finance.service.ts`
- `server/src/services/module-permissions.service.ts`
- `server/src/services/workflow-policy.service.ts`
- `server/src/services/master-registration.service.ts`
- `server/src/services/transaction.service.ts`
- `server/src/services/record-query.service.ts`
- `server/src/services/document-studio-library.service.ts`
- `src/App.tsx`, `src/business.ts`, `src/types.ts`
- `src/components/Sidebar.tsx`, `CustomerFinance.tsx`, `ModuleAccess.tsx`
- `src/pages/Advances.tsx`, `CustomerFinancePage.tsx`, `AuditHistory.tsx`
- `src/pages/MasterData.tsx`, `UserManagement.tsx`, `Settings.tsx`, `RecycleBin.tsx`
- `src/pages/Documents.tsx`, `DocumentEditor.tsx`, `Transactions.tsx`, `Dashboard.tsx`
- `server/tests/customer-finance.test.ts`, `business.test.ts`, `document-studio-library.test.ts`, `print-preservation.test.ts`
- `tests/finance-ui-acceptance.mts`, `tests/ui-acceptance.mts`
- `PHASE_1_IMPLEMENTATION_REPORT.md`

## 11. Known limitations or incomplete work

- Receipts do not exist in Phase 1; Actual Money Received is explicitly zero. There are no deduction/allocation/cheque tables or features.
- Balances are current aggregates, not dated statements or historical running-balance reports. Advances currently use a client-paginated list, rather than a new reporting system.
- A zero-value bill is Settled; positive bills are fully Outstanding. No paid/partial status is invented without allocations.
- Old audit events keep their original metadata; unavailable historical before/after values are not reconstructed. Nonfinancial operational events do not all have business-state snapshots.
- Audit protection is at the authenticated application boundary. Direct host/database administrators can alter storage.
- Backup/Restore grants are reserved, not a newly implemented authenticated web backup system. Existing CLI operations remain host-admin tools.
- Existing non-PKR stored settings are preserved, but require deliberate correction to PKR before financial bill saves. No currency conversion is performed.
- The wider pre-existing Studio schema-documentation test reads a different-version example than its v1 schema expects. That failure is separate from financial behavior; no schema/renderer redesign is included in this phase.

## 12. Phase 2 readiness

The two balances remain separate and decimal-safe. Canonical transaction identity and soft-deletion are authoritative; `billSettlement()` is the single bill projection seam for future active allocations, and `customerFinance()` is the aggregate seam for future actual receipt amounts. Existing canonical update locks and financial audit transactions provide reconciliation boundaries.

Phase 2 must add real receipt/settlement and allocation records, not replace advances or turn linked documents into separate debts. It must extend these projections with net active allocations, maintain actor-bound idempotency/version checks, and reconcile edits/deletes under canonical locks. No allocation engine or placeholder payment records were added.

Confirmed next-phase rules to preserve: selected-bill-only and oldest-selected-first allocation; zero-cash deductions-only settlement; no bill-date ordering restriction on payments; immediate cheque recognition; entire settlement reversal on dishonour, including deductions; released actual cash retained as unallocated after bill reconciliation; canceled deduction effects retained in audit history. These rules are documented, not represented as completed Phase 1 features.

## 13. Technical blockers requiring a decision

No unresolved business-model decision blocks the implemented Phase 1 financial functionality. Direct-OS backup authentication and database-admin tamper protection would require separate infrastructure/security scope; they are not claimed as delivered browser features. Wider-suite pre-existing Studio/documentation or environment-sensitive failures are identified explicitly in the verification results instead of marking the entire repository test suite green.
