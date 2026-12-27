# Project Assessment Report

**Assessment date:** 25 December 2026, Asia/Karachi.  
**Project:** Union Traders Business Suite.  
**Scope:** Existing working tree, installed database metadata and record counts, private-storage inventory, deployment documentation, and relevant official backup/email/scheduler documentation.  
**Deliverable:** This report only. No implementation, schema changes, migrations, resets, package installation, backup generation, restore, email delivery, application startup, or test execution was performed for this assessment. SQL inspection used read-only transactions and metadata queries. Existing encrypted archives were decrypted in memory only to inspect their format and inventory; no restored files were written. Secrets, tokens, password hashes, and connection credentials are intentionally omitted.

The working tree already contained changes from the preceding bill-design, product-filter, and temporary-PO work. This assessment includes those source files; it does not assume that the last Git commit or the compiled `server/dist` directory represents the current application. Compiled configuration helpers were used only to read the installed database configuration; current TypeScript source is the behavioral reference. Database counts below are an observation of the connected installation, not a statement about a remote production installation.

## 1. Executive Summary

**The application is a reusable commercial-document system, but it is not yet the requested customer-accounting system.** Keep its React interface, Express API, Knex/MariaDB foundation, customer directory, canonical bill transactions, numbering, decimal arithmetic, document generation, and authentication. Extend these components rather than introducing a second billing application or a general-purpose accounting platform.

The critical gaps are customer balances, advances, receipts, bill settlements, deductions, cheque reversals, chronological customer ledgers, module-specific permissions, protected before/after auditing, and unattended nightly backup delivery. These are substantive financial capabilities, not simply additional report columns.

### Findings that control implementation readiness

| Finding | Verified evidence | Consequence |
|---|---|---|
| Bills are already created atomically as one canonical transaction plus Bill, Invoice, and Delivery Challan. | `createTransaction()` in [transaction.service.ts](../../server/src/services/transaction.service.ts); `uts_transactions`, `uts_transaction_documents`. | Extend the canonical bill once. Never count its three document representations as three receivables. |
| Financial calculations currently mean item subtotal plus sales tax. | `totals()` in [workflow-policy.service.ts](../../server/src/services/workflow-policy.service.ts); `saveLines()` and DECIMAL columns. | Reuse decimal handling, but add separate receipt/deduction/allocation rules. Sales tax charged on a bill is not tax withheld from a receipt. |
| No implemented advances, receipt, deduction, settlement, cheque, or customer-ledger storage/service/screen was found. | Source and route search; all 45 installed tables inspected. | New financial domain storage and services are required. |
| Current saves persist a `Draft` status, with a “Save as Draft” control and confirmation modal. There is no existing financial posting engine behind that label. | [DocumentEditor.tsx](../../src/pages/DocumentEditor.tsx), especially the action bar and save-confirmation text; `createTransaction()` and quotation routes. | Remove the draft financial workflow for the requested transactions. A successful save must apply financial effects immediately. Do not mistake changing the label for implementing accounting. |
| Permissions are action-wise **per firm**, not module-wise. | `uts_user_firms.permissions`, `permit()`, [settings.routes.ts](../../server/src/routes/settings.routes.ts), [UserManagement.tsx](../../src/pages/UserManagement.tsx). | Extend authorization across existing and new modules. Authentication alone is insufficient. |
| Audit events and document versions exist, but universal before/after coverage and immutable retention do not. | `audit()`, `snapshot()`, permanent-delete handler, and current audit schema. | Strengthen existing audit storage and all mutation paths before financial rollout. |
| Full encrypted backup/restore services exist; nightly scheduling, attachment delivery, retries, retention and run monitoring do not. | [backup.service.ts](../../server/src/services/backup.service.ts), [operations.ts](../../server/src/cli/operations.ts), recovery email service. | Extend the existing backup CLI and SMTP foundation, with an external scheduler. |
| The local installation is development-mode Windows; production hosting is deferred. | Runtime/configuration inspection and [DEPLOYMENT.md](../DEPLOYMENT.md). | Reliable unattended execution is not yet established. Do not assume a laptop or a Passenger web process stays available overnight. |
| Receipt cash treatment and later allocation reconciliation need precise decisions. | Confirmed requirements contain overlapping account-credit and selected-bill language; see Section 12. | Resolve these decisions before finalizing formulas or destructive edit/delete behavior. |

All operational transactions are classified as **test data by the requester**. No legacy-transaction conversion or obsolete-workflow compatibility project is recommended. Master/reference data and designs require separate treatment; their presence was inspected before considering a later reset.

## 2. Existing Technology Stack & Architecture

### 2.1 Verified stack

Versions below are resolved versions read from `package-lock.json`, not merely package.json ranges.

| Layer | Current implementation |
|---|---|
| Runtime | Node.js **24.13.0** in the assessment shell; server package requires Node >=20.19.0. |
| Client | React/React DOM **18.3.1**, TypeScript **5.9.3**, Vite **6.4.6**. |
| UI | Project-owned React components and CSS, Lucide icons, Framer Motion **11.18.2**. |
| API | Express **4.22.3**, Zod **4.6.7**, Helmet, CORS, express-rate-limit. |
| Database | Connected server: **MariaDB 10.11.16**. All **45** installed tables use **InnoDB**. Observed default isolation: **REPEATABLE-READ**. |
| Data access | Knex **3.3.0**, mysql2 **3.26.1**, DECIMAL values normally retained as strings (`decimalNumbers: false`). |
| Arithmetic | decimal.js **10.6.0**, including line rounding and tax calculations. |
| Documents | PDFKit **0.21.0**, `@cantoo/pdf-lib`, bounded worker-thread rendering, document templates, stationery and preserved print revisions. |
| Email | Nodemailer **10.6.5**, currently used for password recovery. |
| OCR | Bundled BuildTrack Python OCR, local-process orchestration or explicitly configured external API. |
| Validation assets | Node test suites and Playwright **1.65.2**. These were inspected, not run in this assessment. |

Evidence: [package.json](../../package.json), [server/package.json](../../server/package.json), [package-lock.json](../../package-lock.json), [knex.ts](../../server/src/database/knex.ts), [local-ocr.service.ts](../../server/src/services/local-ocr.service.ts).

`docs/AGENTS.md` describes Tailwind/shadcn, React Hook Form and TanStack Table as preferred technologies. The actual dependency manifests and inspected screens instead use custom CSS, React state, project-owned `DataTable`, `Modal`, `RecordSelect`, and `SearchableSelect`. Preserve the actual implemented component system; introducing those other libraries is not necessary to satisfy this request.

### 2.2 Structure and request flow

- `src/App.tsx` controls hash navigation, authentication startup, page layout and firm selection. Vite proxies `/api` to the loopback Express API in development.
- `src/pages/` contains operational screens; `src/components/` contains reusable tables, selectors, dialogs, navigation, document previews and transaction details.
- `server/src/app.ts` mounts versioned `/api/v1` route families. `business.routes.ts` authenticates through `findSession()` before mounting business, settings, editor and Studio routes.
- `server/src/services/` owns calculations, transaction creation, numbering, masters, printing, backup, recovery email and OCR. Validation uses Zod plus domain checks.
- `server/migrations/` contains the fresh baseline and subsequent editor/Studio changes. Ten migrations are recorded in the installed database.
- `uts_transactions` and typed line/link tables are canonical commercial records. `uts_business_records.data` supplies grids and saved representations; `uts_record_versions` supplies document history.
- Private PDFs, assets and backup files live outside the intended public web root. Database connection credentials are stored in encrypted private configuration, using the server-side encryption key.

### 2.3 UI and deployment facts to preserve

[styles.css](../../src/styles.css) specifies DM Sans body text, Manrope headings, navy/blue navigation, light neutral surfaces and gold accents. Preserve these tokens, responsive behavior, keyboard access and icon-only first-column row actions. [Sidebar.tsx](../../src/components/Sidebar.tsx) currently exposes Dashboard, Transactions, Document Studio for administrators, customer/product/firm directories, Reports, Recycle Bin and Settings.

[Transactions.tsx](../../src/pages/Transactions.tsx) now has **Transactions and Quotations**, not a separate Purchase Orders tab. [Documents.tsx](../../src/pages/Documents.tsx) has searchable product filtering and PO preview/download actions. The unused `PurchaseOrders.tsx` component and older PO-list APIs remain in the repository; their existence does not mean that tab is currently exposed.

[server/app.cjs](../../server/app.cjs) is a cPanel-oriented wrapper around compiled Node output. [index.ts](../../server/src/index.ts) starts the web server, local OCR and migration startup logic. **Do not launch it for a read-only inspection**: startup can apply migrations. Hosting documentation contains historical plans and stale examples; it is not proof of an executed deployment.

## 3. Existing Modules and Reusable Functionality

| Existing area | Reuse | Required extension or limitation | Main evidence |
|---|---|---|---|
| Customer directory | Stable IDs; names/contact data; shared customer master and firm associations; search, pagination, forms and soft deletion. | No account balances, statements, financial history or module-specific customer CRUD grants. | [MasterData.tsx](../../src/pages/MasterData.tsx), `uts_customers`, `uts_customer_firms`, [master-registration.service.ts](../../server/src/services/master-registration.service.ts). |
| Products and firms | Existing catalogues, firm-specific prices, identity matching and branding. | Advances/articles must not depend on this catalogue or create stock movements. | Master-registration and relational-master services; `uts_catalogue_items`, `uts_catalogue_firms`, `uts_firms`. |
| Bills/transactions | Canonical owner, DECIMAL totals, document-set links, version checking, idempotent create requests, locked numbering. | Add immediate financial effects, outstanding calculations and allocation-aware edits/deletes. | [transaction.service.ts](../../server/src/services/transaction.service.ts), [numbering.service.ts](../../server/src/services/numbering.service.ts). |
| Quotations | Independent documents and optional conversion to one bill transaction. | Remain non-financial until a bill is created; do not turn template publication or quotation editing into receipt approval workflows. | Quotation routes; `uts_quotations`, `uts_quotation_lines`, `uts_quotation_requests`. |
| OCR and attachments | Existing parser, review form, original-PDF authentication and transaction document links. Recent code keeps new unsaved uploads in bounded memory and retains them on a document save. | Keep optional OCR entry assistance, but no separate saved financial draft or approval state. In-memory sources expire after two hours/restart. Old persisted OCR test rows are separate from the new behavior. | [temporary-purchase-order.service.ts](../../server/src/services/temporary-purchase-order.service.ts), [editor-metadata.service.ts](../../server/src/services/editor-metadata.service.ts), [transaction-workspace.routes.ts](../../server/src/routes/transaction-workspace.routes.ts). |
| Tables and filters | Reusable `DataTable`, `RecordSelect`, `SearchableSelect`, sorting, pagination, date ranges and product IDs. | Add customer financial views and selected-bill controls without replacing the design system. | `src/components/`, [record-query.service.ts](../../server/src/services/record-query.service.ts). |
| Reports and PDFs | Commercial grids, CSV escaping, per-firm formatting, actual PDF generation, combined commercial documents. | Customer running ledgers, account statements, settlement summaries and balances are missing. | [Reports.tsx](../../src/pages/Reports.tsx), [pdf.service.ts](../../server/src/services/pdf.service.ts), [document-print.service.ts](../../server/src/services/document-print.service.ts). |
| Authentication | Salted scrypt passwords; hashed random session tokens; HttpOnly/SameSite cookies; active-user checks; recovery and session revocation. | Keep authentication; extend authorization and administrative audit coverage. | [auth.routes.ts](../../server/src/routes/auth.routes.ts), [password.service.ts](../../server/src/services/password.service.ts). |
| Audit/history | Actor references, timestamps, action names, metadata and saved document snapshots. | Not universal before/after audit; permanent deletion can remove version evidence. | `uts_audit_events`, `uts_record_versions`, `audit()` and `snapshot()`. |
| Backups | Compressed/encrypted schemas, rows and referenced private files; inspection and empty-target restore. | Nightly runner, attachment email, retry/delivery tracking, retention and stronger consistency/completeness verification. | [backup.service.ts](../../server/src/services/backup.service.ts), [operations.ts](../../server/src/cli/operations.ts). |

## 4. Requirement Coverage Matrix

**Legend:** **EXISTING** = verified capability already present for that specific item; **PARTIALLY EXISTING** = useful implementation exists but does not meet the full requested behavior; **MISSING** = no implemented capability found; **CONFLICTING** = current behavior or contract differs from the confirmed requirement. A partially covered row does not imply that its missing accounting effects exist.

### 4.1 Customer, advances and bills

| ID | Requirement | Classification | Evidence and precise gap |
|---|---|---|---|
| C1 | Customer add/edit/view/delete according to permissions | PARTIALLY EXISTING | Directory operations and soft delete exist; create/edit/delete of shared masters are Super-Admin-only rather than administrator-configurable per-module actions. Direct shared-record detail routes also require admin. |
| C2 | Customer balances and transaction history | PARTIALLY EXISTING | Transaction customer IDs and customer-name filters exist. Customer details show directory fields, not a financial history or balances. |
| C3 | Separate Customer Account and Outstanding Bills balances | MISSING | Neither balance is stored/calculated by current customer, transaction or summary services. |
| C4 | Customer-wise ledger and reports | MISSING | `Reports.tsx` reports commercial documents; no running customer ledger service or statement template. |
| A1 | Cash/articles advance, one amount/date/free-text remarks | MISSING | No advance entity/route/screen. Existing product lines are unsuitable and must not be reused as article inventory. |
| A2 | No article catalogue or inventory dependency | EXISTING | No stock/inventory subsystem was found. Keep the new advance form independent of product/catalogue registration. |
| A3 | Backdated advances | MISSING | Advance transactions do not exist; existing bill date validation can be reused. |
| A4 | Advance immediately increases account balance | MISSING | No advance/account movement calculation. |
| A5 | Edit/delete advances and recalculate | MISSING | Existing commercial soft-delete pattern supplies structure only. |
| B1 | Bill with amount/date/remarks | PARTIALLY EXISTING | Bills have dates/remarks and calculated amounts, but require line items; a simple amount-entry bill is not supported. Decide how it fits the existing document-set model. |
| B2 | Backdated bills | EXISTING | `transactionSchema.date` validates a real date without prohibiting past dates; editor date input exists. This does not provide backdated ledger recalculation. |
| B3 | Bill increases Outstanding Bills only, never account balance | MISSING | Bills currently create commercial totals only. No bill-balance engine or independent account effects exists. |
| B4 | Pending, partial and fully settled bill tracking | MISSING | `Draft`, `Issued`, etc. are document statuses, not settlement status. No allocations exist. |
| B5 | Authorized bill edits/deletion | PARTIALLY EXISTING | `updateTransaction()` and `changeDeletion()` enforce firm actions and linked-set lifecycle; no accounting reconciliation. |
| B6 | Reconcile allocations/balances after bill changes | MISSING | No payment/bill allocation relationship exists. |

### 4.2 Unified receipt and bill adjustment

| ID | Requirement | Classification | Evidence and precise gap |
|---|---|---|---|
| P1 | One module/screen for receipt and bill adjustment | MISSING | No receipt module exists; add one combined operation, not two modules. |
| P2 | Cash/cheque/bank/other methods | MISSING | No payment-method fields or validation. |
| P3 | Select zero, one or multiple outstanding bills | MISSING | No outstanding-bill selector or receipt-bill relationship. |
| P4 | Calculate selected bill totals | MISSING | Existing `totals()` calculates product lines, not remaining selected balances. |
| P5 | Full/partial settlement | MISSING | No allocated/remaining fields or settlement calculation. |
| P6 | Oldest selected bills first; partial allocation | MISSING | Need deterministic allocation by bill transaction date and stable tie-breaker, restricted to explicitly selected bills. |
| P7 | Prevent duplicate/excess settlement | MISSING | Existing idempotency and row-lock patterns are reusable, but no settlement constraints or locking exist. |
| P8 | Payment without bills | MISSING | Receipts do not exist. Zero selected bills must be valid; positive deductions in that case cannot be applied. |
| P9 | One payment can settle bills and repay advances | MISSING | Requires the account-cash rule in decision D1 and cash/deduction component tracking. |
| P10 | Excess cash reduces account balance without settling unrelated bills | MISSING | No selected-scope allocation or unallocated-cash calculation. |
| P11 | Negative account balance/customer credit | MISSING | No signed customer balance. Existing non-negative transaction inputs do not establish signed ledger support. |
| D1 | Tax and commission deductions | MISSING | Bill tax fields are sales-tax amounts, not payment deductions. |
| D2 | Multiple expenses and other deductions with remarks | MISSING | Need receipt-owned deduction rows; no new expense/article catalogue is required by this request. |
| D3 | Total deductions, actual receipt and settlement calculations | MISSING | No unified receipt arithmetic; gross/net entry convention needs confirmation. |
| D4 | Deduction settlement must not reduce account balance | MISSING | Must be represented separately from actual received cash. |
| D5 | Only actual money received reduces account balance | MISSING | No account calculation; all-cash versus residual-cash interpretation is unresolved in D1 below. |
| D6 | Deductions cannot exceed selected outstanding; reject before save | MISSING | Revalidate under locks against the server's current balances, not the displayed totals. |
| D7 | No deduction carry-forward or deduction credit | MISSING | Future reconciliation must distinguish released cash from invalidated deductions. |
| Q1 | Cheque number/date/clearance status | MISSING | No cheque fields or state transitions. |
| Q2 | Cheque affects balances on save, not clearance | MISSING | Must be implemented without a pending-posting stage. Clearance is cheque metadata, not permission to apply finance later. |
| Q3 | Dishonour reverses effects and reopens bills | MISSING | Need dated, idempotent reversal and allocation invalidation rules. |
| Q4 | Complete cheque audit | MISSING | Current generic audit can be extended; no cheque events exist. |
| X1 | Delete settled bill: remove its allocations, retain receipt | MISSING | `changeDeletion()` currently handles commercial links only. |
| X2 | Released allocated cash becomes unallocated credit | MISSING | Must not subtract the same receipt from the account twice. See D1/D4/D6. |
| X3 | Do not redistribute to unrelated bills | MISSING | Persist selected scope; no global FIFO customer auto-allocation. |
| X4 | Edit/delete receipt/bill without duplicate allocations | MISSING | Requires canonical ownership, revisions, locks and retry keys for every financial mutation. |

### 4.3 Ledger and immediate processing

| ID | Requirement | Classification | Evidence and precise gap |
|---|---|---|---|
| L1 | Positive/negative/zero account semantics | MISSING | Customer balance and its input movements do not exist. |
| L2 | Outstanding = bills less valid settlements, independent of account | MISSING | Commercial summaries currently sum document totals, not remaining bills. |
| L3 | Ledger shows advances, cash, deductions, bill adjustments, reversals | MISSING | No ledger query, movement schema or ledger UI. |
| L4 | Show both balances and pending/settled bills | MISSING | No customer financial overview or settlement status. |
| L5 | Date filtering | PARTIALLY EXISTING | Existing document report filters are reusable; opening balance plus chronological movement calculation is missing. |
| L6 | Printable statements/summaries | PARTIALLY EXISTING | PDF and formatting infrastructure exists; customer-statement model and layout do not. |
| L7 | Business date distinct from created/updated time | PARTIALLY EXISTING | Bill date is in transaction/document JSON; canonical transaction timestamps exist. A typed canonical transaction date and financial event dates are needed. |
| L8 | Correct balances after backdating | MISSING | No effective-date ledger, reversal chronology or rebuild/reconciliation logic. |
| I1 | No draft/approval/posting/release workflow | CONFLICTING | `createTransaction()` persists `Draft`; editor has “Save as Draft” and draft wording. Studio publishing concerns template design, not financial transaction authorization, and need not be removed. |
| I2 | Save immediately applies all finance | MISSING | Commercial saves are immediate, but no account/bill effects exist. |
| I3 | Atomic persistence | PARTIALLY EXISTING | Commercial creation/numbering/audit commonly use one DB transaction. New financial movements and allocations must join that boundary. |
| I4 | Authorized edits/deletes and automatic reconciliation | PARTIALLY EXISTING | Commercial authorization/lifecycle exists; allocation/account reconciliation is absent. |
| I5 | Prevent partial saves and duplicate submissions | PARTIALLY EXISTING | `uts_creation_requests`, quotation request hashes, locks and uniqueness exist; request IDs and version fields remain optional in important paths. No new-module coverage exists. |

### 4.4 Entire-application permissions, audit and backup

| ID | Requirement | Classification | Evidence and precise gap |
|---|---|---|---|
| S1 | Administrator-managed permissions | PARTIALLY EXISTING | User management configures firm-level actions and roles. |
| S2 | Module × View/Create/Edit/Delete | MISSING | No module dimension in `uts_user_firms`; `read` maps conceptually to View but is not module-specific. |
| S3 | Cover existing/new modules | PARTIALLY EXISTING | Existing services enforce firm checks; a grant to create currently spans commercial modules. Customer CRUD remains admin-only. |
| S4 | Sensitive user/backup/audit operations | PARTIALLY EXISTING | User/settings/Studio operations have admin gates. Backup is a CLI without application-user authorization; activity has firm filtering but no distinct audit-access grant. |
| S5 | Server-side enforcement and simple basic-user UI | PARTIALLY EXISTING | Authentication and `permit()` are server-side; extend consistently instead of relying on hidden buttons. |
| U1 | Actor/action/time | PARTIALLY EXISTING | `uts_audit_events` has actor reference, event type and timestamp; some system/read/temporary operations have different coverage. |
| U2 | Create/edit/delete/admin audit everywhere | PARTIALLY EXISTING | Many mutations call `audit()`, but there is no universal structured action coverage or protected backup-run history. |
| U3 | Before/after modification values | PARTIALLY EXISTING | Document snapshots exist; customer initial creation, users, settings and other changes do not universally record both values. |
| U4 | Module/entity/record ID/action/time | PARTIALLY EXISTING | Record IDs are embedded in summary text and sometimes metadata; there are no mandatory structured module/entity/record columns. |
| U5 | Deleted records remain traceable | CONFLICTING | Soft deletes retain rows, but permanent-delete removes `uts_record_versions` and record data while retaining only a summary/IDs audit event. |
| U6 | Ordinary users cannot change/delete audit | PARTIALLY EXISTING | No ordinary audit mutation API was found. The configured DB account nevertheless has global privileges, and no append-only DB protection was found. |
| U7 | Audit separate from operational views | PARTIALLY EXISTING | Activity/history are separate UI concepts, but `/activity` is a limited feed, not a permissioned forensic audit viewer. |
| K1 | Complete, consistent restorable database backup | PARTIALLY EXISTING | Existing v4 service captures `uts_*` schemas/rows/private files, with important limitations in Section 10. |
| K2 | Every night, unattended | MISSING | No backup scheduler/runner integration; no matching project Windows scheduled task; database event scheduler OFF. |
| K3 | Retain local backup | EXISTING | `createBackup()` writes exclusive encrypted files under private `backups`. Retention policy is missing. |
| K4 | Email backup attachment through Gmail | MISSING | Recovery mail is text-only; no backup attachment sender or recipient configuration. |
| K5 | Secure SMTP configuration | PARTIALLY EXISTING | Server-only SMTP variables and TLS-capable Nodemailer transport exist. Separate backup recipient/settings and credential lifecycle are missing. |
| K6 | Size-limit handling | MISSING | No backup-size/email-size preflight or oversized-delivery policy. |
| K7 | Backup encryption/protection | PARTIALLY EXISTING | AES-256-GCM, gzip, private paths and mode flags exist; key escrow, least privilege, lifecycle and independent recovery process are not established. |
| K8 | Retention, failures, retries, notifications | MISSING | CLI errors return a nonzero exit, but no durable run/delivery log, retry policy, retention runner or independent alerting. |
| K9 | Restore and verification | PARTIALLY EXISTING | Archive verification and empty-target restore exist. Current installation recovery was not rehearsed, and existing local archives do not cover current data. |
| K10 | Scheduler matched to actual hosting; reliable execution | PARTIALLY EXISTING | Windows local environment and planned cPanel deployment are identified; uninterrupted hosting, cron entitlement, paths and quotas remain unverified. |

## 5. Existing Database & Accounting Assessment

### 5.1 Observed installation and reference data

The connected database has **45 InnoDB tables**, ten applied migrations and 23 business-record registry rows.

| Area | Observed records | Assessment |
|---|---:|---|
| Firms | 3 | UMER TRADERS & GENERAL ORDER SUPPLIERS; Four Star And Company; M/S A.K Associates. Retain as configured business identities unless explicitly instructed otherwise. |
| Customers | 1 | `CUS-000001`, District & Sessions Judge, Rahim Yar Khan - LHC. No evidence establishes that this master itself is disposable. |
| Products/services | 7 | Chair Polish; Pump Revolving Chair; Sofa Polish; Table Polish; Bench repair; Chair Repair, polish and knitting; Machine Revolving Chair, with the stored “— Others” suffixes. All seven have Umer firm associations/prices. Review before any reset. |
| Canonical bill transactions | 1 | Has a customer reference, seven canonical lines and three linked commercial documents. No incomplete document set was found by a count-of-links query. |
| Bills / invoices / challans | 1 / 1 / 1 | All currently carry `Draft` status. These are three representations of one transaction. |
| Quotations / quotation lines | 0 / 0 | Implemented schema/services exist despite empty local tables. |
| Stored OCR sources | 9 | One converted and eight Review Required; these predate the new temporary-upload source behavior. |
| Users / firm-action assignments | 1 / 0 | One active Super Admin. Employee behavior cannot be inferred from the current user population; source/tests establish the available mechanism. |
| Audit events / record versions | 129 / 3 | Coverage is useful but is not proof of universal before/after history. |
| Studio templates / published versions / assets / assignments | 15 / 11 / 10 / 9 | Configuration/design assets to inventory and retain separately from operational test transactions. |
| Print snapshots / heads / durable PDF artifacts | 0 / 0 / 0 | The current test transaction has no captured print snapshot. Do not create a compatibility initiative to preserve its historical appearance. |

There are seven `uts_catalogue_firms` rows, one `uts_firm_settings` row and four numbering-setting rows. The customer has no explicit `uts_customer_firms` rows; current directory semantics allow customers without associations to be shared. No automatic broad master reset is justified.

### 5.2 Existing relationships and integrity

- `uts_transactions` references typed firms/customers, one optional unique OCR source and one optional unique quotation. `po_identity` is unique; the current identity is normalized **PO number + PO date across the workspace**, not per customer or per firm ([po-identity.service.ts](../../server/src/services/po-identity.service.ts)). Preserve unless a separately confirmed business requirement changes it.
- `uts_transaction_lines` uses `(transaction_id, position)` and DECIMAL quantity/rate/tax/total columns. Item references target `uts_catalogue_items`.
- `uts_transaction_documents` has one document per transaction/kind and a unique document ID. The service constructs the three required kinds. The database does not independently require all three kinds to exist.
- `uts_document_numbers` reserves unique `(firm_id, kind, number)` values. Number allocation locks a per-firm/type sequence. This is reusable for human-facing identifiers; financial allocation must use stable IDs rather than number text.
- `uts_customers` has no balance columns, opening-balance fields or ledger relationship. Customer references are nullable in the commercial schema, although current services register a customer during a normal save. New finance should require a valid customer.
- The canonical bill business date currently lives inside `uts_transactions.data`; `po_date` is a separate typed date. Do not use PO date or `created_at` as the bill's ledger date.
- No installed finance tables, deduction rows, cheque records, allocation uniqueness constraints or balance check constraints were found.

### 5.3 Existing calculation boundaries

`totals()` computes rounded line net amounts, bill sales tax and grand total using decimal.js. It neither calculates customer debt nor interprets receipt withholding. Migration [202612100001_remove_adjustments.cjs](../../server/migrations/202612100001_remove_adjustments.cjs) removed former transaction/quotation adjustment structures. **Do not resurrect them as payment deductions**: those belong to the new receipt operation and must not rewrite bill subtotal/tax history.

The existing report summary sums canonical bill representations for commercial value. It is not an outstanding-balance query because it never subtracts settlements. Invoice and challan values must remain excluded from independent debt creation.

### 5.4 Financial invariants required before implementation

Use these confirmed boundaries; settle the explicitly identified interpretation questions in Section 12 before fixing the remaining equations:

1. **Outstanding bills:** sum of nondeleted canonical bill amounts minus their valid active settlements. A bill's active settlements must never be negative or exceed its amount.
2. **Customer account:** advances increase this balance; actual received cash is the only receipt component eligible to decrease it. Bills and receipt deductions do not debit/credit this account. Whether all cash or only residual cash applies is D1.
3. **Selected scope:** a receipt never allocates to an unselected bill. Order selected bills by business date, then stable ID for equal dates.
4. **Deductions:** let selected remaining bills total `S`, actual cash `C`, and deductions `D`. Require `C >= 0`, `D >= 0`, and `D <= S` under locks. With no selected bills, `D` must be zero. If all entered deductions are applied, the maximum selected settlement is `min(S, C + D)`, cash used for those bills is that settlement minus `D`, and leftover cash is `C` minus the used cash. The per-bill cash/deduction split still needs D4.
5. **No deduction credit:** invalidated/released withholding is not received cash and cannot become an advance repayment or customer credit.
6. **No duplicate receipt effect:** releasing a bill allocation does not record the receipt cash again. Under an all-cash account interpretation, the account already reflects that cash; under a residual-cash interpretation, only the cash newly released from bills changes the account. These alternatives must not be mixed.
7. **Cheque reversal:** record a dated compensating effect once; reopen affected allocations in the same atomic operation. Merely changing a display label or filtering the original receipt out of all historical dates is insufficient.
8. **Backdating:** compute running balances in effective-date order. A date-range statement needs its opening balances from transactions before the range. Sorting a current aggregate by creation time cannot reconstruct these balances.

Do not combine the two displayed balances into a single “net due” amount without a confirmed rule. Do not implement a chart of accounts, inventory, approval pipeline or generic event bus to satisfy these specific customer-account requirements.

### 5.5 Concurrency and lifecycle risks

Commercial saves already use DB transactions, identity/number locks, duplicate-request records and optional optimistic versions. Reuse those mechanisms, but extend them:

- Two concurrent receipts can both display the same outstanding bill. Lock the customer finance boundary and affected canonical bills in a consistent order, re-read balances, allocate, write financial changes and audit, then commit.
- Lock old and new bill selections for receipt edits. A customer lock alone is sufficient only if **all** bill/advance/receipt/edit/delete/reversal paths consistently participate; document the chosen lock order.
- Make financial request keys and edit versions required, not optional. Use a unique request identity plus a hash of the request payload and return the original committed outcome for retries.
- Never allow a client to submit trusted `outstanding`, `accountBalance`, settlement status or allocation totals. Calculate them from locked server records.
- A backdated edit must affect chronological reporting and any policy-dependent allocations deterministically. Do not automatically spread freed funds to unrelated bills.
- `changeDeletion()` currently hides a commercial document set and records snapshots. It does not reverse account movements or remove financial allocations; extend that same lifecycle rather than adding a parallel bill-deletion path.
- Operational financial history must remain protected even if the Recycle Bin supports permanent deletion for other objects. The current purge path removes version data and cannot be used unchanged.

## 6. Required Database Changes

**These are proposed structures, not executed migrations or final DDL.** Names follow the existing `uts_` convention. Final column details depend on Section 12. Prefer extending canonical bills and the existing audit system over replacing them.

| Change | Already exists | Change/addition | Dependencies and risks |
|---|---|---|---|
| Canonical bill fields | `uts_transactions`, amounts, customer/firm IDs, timestamps, version/deleted fields. | Add an indexed canonical business `transaction_date` and suitable customer/firm/date indexes. Require valid customer/firm references for new finance. Derive settlement state from active allocations; do not independently maintain three document balances. | Resolve amount-only bill behavior and account scope. If the existing JSON grid projection remains, update it in the same transaction. |
| Advances and receipts | No corresponding storage. | A small shared `uts_customer_entries` table can hold entry kind `advance`/`receipt`, customer, firm/currency scope, effective date, one actual monetary amount, remarks, version, creator/updater and soft deletion. Receipt-only method/cheque fields can be nullable with server/DB validation. | No article-line or inventory tables. Resolve D1/D2/D3 and opening-balance requirements. Do not overload the current bill transaction table with entries that do not generate three commercial documents. |
| Receipt deductions | Bill tax columns only. | Add receipt-owned `uts_receipt_deductions`: category, amount, remarks, stable row identity/order and parent FK. Multiple expenses/other rows are allowed. | Sales tax and withheld tax stay distinct. Cross-row totals require transactional service validation; a simple CHECK cannot enforce the whole selected-bill cap. |
| Bill selections and allocations | No relationship. | Add `uts_receipt_bill_allocations`, referencing the receipt and canonical `uts_transactions.id`, with cash and deduction components, revision/validity information and uniqueness for each receipt/bill relationship. Preserve explicit selections, including zero allocation when needed, within this relation or the receipt's canonical selection snapshot. | Do not allocate against invoice/challan registry IDs. Preserve enough component detail to unwind one deleted bill without redistributing or turning deductions into credit. Final selection representation depends on edit policy. |
| Chronological ledger effects | Document versions and generic audit only. | Recommended: add a compact `uts_customer_ledger_movements` table as the signed-effect authority for chronological reporting: source entity/revision, effective date, account delta, bill-outstanding delta or clearly separated component type, reversal/source link and actor/timestamp. Deduction display rows must have zero account-cash delta. | Persist movements atomically with their canonical domain records. Reconcile movement totals against domain entries and active allocations; do not add both representations together when displaying balances. Explicit dated cheque reversal movements are required. Avoid a generic GL. |
| Module permissions | Users, roles and firm-action assignments. | Extend with module/action grants, preferably a constrained `uts_user_module_permissions` relation combined with existing firm scope. Define `read`/View mapping and administrative capabilities centrally. | Apply the same effective-permission rules to every route, including settings, Studio, exports, audit and backups. Preserve basic-user simplicity. |
| Audit detail and retention | `uts_audit_events`, `uts_record_versions`. | Extend existing audit storage with mandatory module, entity, record ID, actor ID/reference, request/correlation ID, sanitized before/after values and event time. Add query indexes and protected retention. | No operational FK cascade may destroy audit history. Redact secrets/password hashes, session and reset tokens. Separate migration authority from runtime permissions. |
| Backup execution history | No persistent runner state. | Add a minimal `uts_backup_runs` structure for scheduled period, start/end, archive size/hash, verification outcome, delivery attempts/acceptance, retry deadline, error category and retention outcome. | No transaction-approval states: these are operational backup-job states. Add overlap protection and unique scheduled-run identity. |

Use DECIMAL for money, integer/UUID stable IDs and actual DATE fields for business dates. Store UTC creation/update times and explicitly format business dates in the selected business timezone. Do not use JavaScript floating-point arithmetic for financial calculations or require article/product masters for advances.

Database constraints should cover valid kinds/methods/status values, nonnegative receipt/deduction/allocation input amounts, unique source/revision effects, unique request keys and valid references. Cross-customer/currency/firm allocation and aggregate over-settlement checks must also run inside the locked SQL transaction. Soft deletion should leave references valid; avoid cascading away receipts, ledger evidence or audit.

## 7. Required Backend Changes

| Area | Existing seam to extend | Required behavior |
|---|---|---|
| Finance rules | `workflow-policy.service.ts` and transaction Zod schemas. | Add separate advance/receipt/deduction validators. Keep signed ledger deltas distinct from nonnegative monetary inputs. Validate server-calculated selected-bill balances. |
| Bill save/edit/delete | `createTransaction()`, `updateTransaction()`, `changeDeletion()`; business routes. | Apply or reconcile outstanding-bill effects on the successful save. Never create customer-account bill debits. Update all document projections without duplicating finance. |
| Advances | Existing business-router authentication, IDs and transaction patterns. | Add create/update/delete/detail/list handlers for amount/date/remarks; immediate account effects and audit in the same DB transaction. |
| Unified receipt | Add one focused receipt/allocation service under `server/src/services/`. | One save accepts method/date/cash, deductions and selected bill IDs; computes FIFO within the selected set; applies cash/account and bill effects atomically. Preview calculation may assist entry but cannot reserve balances or substitute for save validation. |
| Cheques | Extend the receipt service, not a separate cheque-posting subsystem. | Save applies effects immediately. Dishonour is a permissioned, versioned, idempotent reversal with an effective date and audit. Clearance never posts the receipt a second time. |
| Customer ledger | Existing customer IDs and report routes. | Return two balances, opening/running/closing values, visible transaction date and separate recorded timestamps, active and settled bills, allocations/deductions and reversal links. |
| Query/export/summary | `record-query.service.ts`, `summary.service.ts`, `/export`, Reports. | Replace commercial-total interpretations with explicitly named accounting summaries where appropriate. Reuse date/pagination/customer/product controls; filter deleted finance consistently. Use the same authorization in downloads/print as in screens. |
| Authorization | `findSession()`, `permit()`, `admin()` and `UserManagement`. | Centralize module/action plus firm-scope enforcement. Add explicit administrative grants and a defined Super Admin policy; inspect every existing endpoint, not just new finance routes. |
| Audit | `audit()` and `snapshot()`. | Capture sanitized before/after values inside the mutation transaction, including allocations and administrative changes. Do not discover audit linkage by parsing a summary string. |
| Backup | `backup.service.ts`, `operations.ts`, `recovery-mail.service.ts`. | Add a one-shot scheduled runner, shared SMTP transport construction, encrypted attachment delivery, persistent execution/delivery metadata, retry/retention and failure alerts. |

Representative API extensions, **proposed rather than existing**, are customer finance summary/ledger routes, advance routes, receipt create/edit/delete/dishonour routes and a customer outstanding-bill selection endpoint. They should live under the existing `/api/v1/business` boundary. Keep receipt and bill adjustment a single API transaction; do not introduce separate “receive”, “approve”, “post” and “release” operations.

Existing application routes that require review include `/records`, `/records/:kind`, `/records/:id`, deletion/restore/permanent-delete, transaction detail/history, editor source/upload/preview, PDF/CSV exports, `/settings/:firmId`, `/users`, `/activity`, installation/recovery operations and `/document-studio/*`. Public health/install/auth routes need their own appropriate controls, not a blind requirement for a logged-in finance user.

## 8. Required UI Changes

Preserve `App.tsx`, hash routing, Sidebar conventions, current typography/colors, `DataTable`, dialogs, searchable selectors, first-column icon actions and responsive editor layout. Do not add a standalone Purchase Orders tab back into Transactions.

| Screen/component | Existing | Required change/addition | Dependency/risk |
|---|---|---|---|
| Customers / customer detail | Master directory and generic field modal. | Add clearly separate Customer Account and Outstanding Bills balance cards, transaction history, pending/settled bills and a printable statement action. Keep customer CRUD governed by customer-module permissions. | Account/firm/currency scope and D1 must be resolved. Never show a single ambiguous “Balance”. |
| Advance entry | No screen. | Simple amount/date/remarks form plus customer/scope selection. Support a free-text articles description, with no catalogue/grid of articles. | Advance domain service and immediate-save permissions/audit. |
| Bills / Transactions | Existing canonical editor, linked document actions, product filters and PO actions. | Remove financial Draft/Save-as-Draft behavior; successful Save immediately persists finance. Add remaining amount and derived settlement status. Resolve amount-only billing without fake product lines. | Keep Bill/Invoice/Challan generation consistent if retained as the existing commercial bill model. |
| Payment Received & Bill Adjustment | No screen. | Exactly one operation: customer/date/method, actual cash input or confirmed gross/net convention, selectable outstanding bills, selected total, repeated deduction rows, computed deduction/cash/settlement totals, and resulting two balances. | Do not split settlement into a second module or introduce a release button. Zero-bill receipt must be easy. |
| Cheque fields | No controls. | Conditionally show number, cheque date and clearance state for cheque method. Permissioned dishonour action; show its financial reversal clearly. | Metadata state must not delay the initial effects or reapply cash on clearance. |
| Reports / PDF | Commercial reports and document PDFs. | Extend Reports with customer ledger, customer statement, outstanding/settled bills and receipt summaries. Reuse PDF rendering/font/format infrastructure with a dedicated statement layout. | Carry opening balances into date filters; show deduction and actual-cash columns separately. |
| User management | Role and per-firm action checkboxes. | Add straightforward module View/Create/Edit/Delete controls, with sensitive administrative capabilities and consistent visible/disabled actions. | UI permissions must mirror server permissions, not replace them. |
| Audit / backup management | Limited activity/history; backup CLI only. | Add permissioned audit inspection and a compact Settings-area backup health/last-success view if interactive management is wanted. Automatic nightly execution must not require opening this view. | Avoid a new broad administration dashboard or approval workflow. |

A normal Save button may validate and explain the transaction, but there must be no separately stored draft, pending authorization, posting or release stage for these new financial entries. Template draft/publish and print-materialization states are technical document-design processes, not customer financial workflows.

## 9. Authorization & Audit Assessment

### 9.1 Authentication worth retaining

[auth.routes.ts](../../server/src/routes/auth.routes.ts) validates opaque hashed sessions against expiry and active users on each authenticated request. Cookies are HttpOnly, SameSite Strict and Secure in production. Passwords use per-password salts and scrypt; recovery tokens are hashed, short-lived and single-use. User permission/password changes revoke sessions. Login and recovery have rate limits. Do not replace this foundation merely to add module permissions.

These observations are code/configuration findings, not a penetration-test result. The local installation currently uses development mode and a non-HTTPS APP_URL. Production HTTPS, origin/proxy configuration, cookie behavior and deployment restrictions still need environment-specific verification.

### 9.2 Current authorization coverage and gaps

- The `business.routes.ts` router authenticates before mounting its route families. Financial actions commonly call `permit(db, actor, firmId, action)`; Super Admin bypasses firm-action checks.
- Supported firm actions are `read`, `create`, `edit`, `delete`, `restore`, `print`, `export`, `ocr`. The same create/edit grant is not distinguishable between bill, quotation or a future receipt.
- Shared directory create/update/delete and certain direct customer/product details are administratively gated, which conflicts with configurable customer-module permissions. Reuse the identity/CRUD service; change the permission policy, not the master IDs.
- Settings and user administration are Super-Admin-only. Studio authoring is primarily administrator-gated, while operational print access has its own permissions. These controls are useful but do not satisfy requested module delegation.
- `/activity` filters a recent feed by readable firm metadata. It has no independent Audit View grant; events without a firm may not appear for employees. `/transactions/:id` exposes history based on transaction read access. Decide whether ordinary record history and sensitive security audit need different visibility.
- Backup/restore is an OS CLI operation, not an authenticated browser endpoint. Its protection currently depends on host access and secrets. Future UI/runner management needs explicit capability checks; never expose restore merely because a user can view bills.
- The observed database account grants include **ALL PRIVILEGES ON `*.*` and PROXY**. This is a real local least-privilege gap. Separate schema/installation authority from routine application access, constrain runtime database scope, and protect audit from runtime UPDATE/DELETE where feasible. No new DB user or grant changes were made.

Use one central permission vocabulary and route/action inventory. Add module-level grants intersected with firm scope and a documented Super Admin override. Keep `print`, `export`, `restore`, `ocr`, audit and backup management as explicit sensitive capabilities where they remain relevant. Do not silently map “View” to permission to export all financial or user data.

### 9.3 Audit implementation limitations

The current event table contains `id`, `event_type`, `actor_type`, `actor_reference`, `summary`, JSON-validated metadata and `created_at`. It has no mandatory structured module/entity/entity-ID or before/after values. `audit()` builds summary text from action/reference. `snapshot()` records the new document state and action, not a universal paired before/after record.

Concrete coverage gaps:

1. New directory records return through `registerMaster()` before the general snapshot path. An audit event records registration, but not an initial full before/after customer snapshot.
2. User and settings update events record the operation/IDs, not all changed permission/settings values. A sequence reset logs some before/after numbering information, illustrating a useful pattern rather than universal coverage.
3. Profile changes and some authentication administrative effects are not all part of one transaction with their audit event.
4. Permanent deletion explicitly deletes `uts_record_versions` and `uts_business_records`, then records IDs in an audit summary. The remaining event cannot reconstruct deleted financial details.
5. Transaction-detail audit retrieval searches `summary LIKE ...` for IDs, which is not a reliable structured entity relationship.
6. Original PO file access has no dedicated audit call in the inspected file route; generated commercial PDFs and CSV exports do log events. Decide which read/export events are important and apply consistently.
7. No hash chain, immutable audit store, dedicated append-only runtime privilege boundary or audited retention procedure was found. JSON checks and hashes of print assets do not make financial audit events tamper-resistant.
8. Backup creation/verification CLI runs do not create an attributable application backup-run audit trail. Restore inserts certain technical recovery events, but there is no complete operation-level audit record.

Extend the existing event table and helper; do not create duplicate “finance audit” and “general audit” systems. Write sensitive mutation events in the same SQL transaction. Exclude secrets, password/token material and SMTP credentials from before/after fields. Preserve deletion evidence independently of operational FKs and Recycle Bin purge. Restrict audit viewing and search it by structured module/entity/customer/source IDs, actor and time.

## 10. Nightly Backup & SMTP Assessment

### 10.1 Existing capability and actual archive inventory

`createBackup()` in [backup.service.ts](../../server/src/services/backup.service.ts) captures the schema and rows of `uts_*` tables plus retained OCR PDFs, Studio assets and ready print artifacts. It compresses the logical archive and encrypts it with AES-256-GCM, then writes a new private file. `readBackup()` checks the envelope and Studio/print/plan relationships. `restoreBackup()` refuses nonempty targets, skips restoring sessions/password-reset rows, clears materialization leases and restores private files with integrity checks. [operations.ts](../../server/src/cli/operations.ts) additionally refuses the active database as a restore target.

Read-only storage inspection found:

| Storage | Count | Aggregate size / coverage |
|---|---:|---|
| Retained upload PDFs | 9 | **60,065,184 bytes** (about 57.3 MiB). |
| Studio assets | 10 | **21,896 bytes**. |
| Durable `studio-pdfs` directory | Absent | Consistent with zero ready artifact rows in this installation. |
| Backup files | 3 | **274,793 bytes** total; latest archive timestamp is **9 December 2026**, not a current nightly backup. |

The three existing archives were inspected in memory: one older `union-traders-encrypted-snapshot-v1` containing ten tables and no file manifest, and two `uts-encrypted-backup-v2` archives containing 19 and 31 tables respectively, with **zero files**. The v1 format is not accepted by the current `readBackup()` format whitelist. These are older test snapshots, not demonstrated coverage of the present 45-table installation and its uploads. No corruption finding is inferred merely from the v1 archive being uncompressed/unsupported. No restore was performed.

### 10.2 Consistency and completeness limitations

| Issue | Assessment / required change |
|---|---|
| Table coverage | All currently installed tables use the `uts_` prefix, so the current table selection covers those tables. It does not promise capture of future non-prefixed tables, views, triggers, routines, database events or host configuration. Currently no database triggers/events were found. Define the backup contract explicitly. |
| Isolation | The local observed default is REPEATABLE-READ and tables are InnoDB, useful for a consistent logical snapshot. The backup service does not explicitly set/check isolation or exclude concurrent DDL. Pin/verify the consistency strategy rather than depending on the deployment's default. |
| Files and database | The service locks Studio asset/artifact identities before reading the snapshot. It does not equivalently coordinate every original-upload unlink path. A purge can remove an upload file after the backup's DB view references it, causing failure. Extend file-lifecycle coordination and original-upload checksum verification. |
| Restore correctness | Foreign-key checking is disabled while creating/loading tables. Re-enabling it is not a comprehensive retroactive orphan check. Add explicit integrity reconciliation for commercial and new financial relationships after restore. |
| Scalability | Snapshot rows and base64 file bodies are accumulated in memory, then JSON/gzip/encryption produce further buffers. This is a material shared-hosting RAM risk as PDFs and audit grow. Assess streaming or a supported native logical dump rather than assuming the present tiny archive sizes will continue. |
| Encryption key | Archives depend on `APP_ENCRYPTION_KEY`, also used for private application configuration. Loss of that key prevents ordinary restoration. Keep separately protected recovery material and document rotation/recovery; never email the key with the archive. |
| File access modes | Private directory/file mode flags are a useful POSIX safeguard. Verify effective Windows ACLs and the eventual hosting permissions; mode values alone are not proof of the same boundary on every platform. |
| Restore exposure | Restore is intentionally non-transactional for DDL and must target an isolated empty database. Add post-restore checks and explicit cutover procedures. Do not execute restore against active data or call the web-server startup as a scheduler shortcut. |

A MariaDB-native logical dump is a possible scaling option **only if the actual host exposes the utility and privileges**. The official [mariadb-dump documentation](https://mariadb.com/docs/server/clients-and-utilities/backup-restore-and-import-clients/mariadb-dump) explains that single-transaction consistency is for suitable transactional engines and requires avoiding concurrent DDL. Reuse/improve the existing service initially where its resource footprint is acceptable; do not add a second permanent backup product without need. A database-only dump also needs a coordinated private-file manifest/archive for complete application recovery.

### 10.3 Gmail SMTP and attachment delivery

Server configuration currently contains Gmail SMTP host, port **587**, sender/user configuration and a populated password value; values were not printed. `LOCAL_MAILBOX` is false. This verifies configuration presence, **not successful authentication or mail delivery**. No email was sent.

`recovery-mail.service.ts` already uses Nodemailer, timeouts and TLS requirements, with server-side configuration. Refactor/reuse its transport settings for a **separate backup attachment message**. Do not reuse password-reset templates or send backup files to the recovered user's address. Add private configuration for backup recipients and relevant runner settings. Avoid logging credentials or embedding them in scheduler arguments/source control.

Google documents Gmail SMTP with implicit TLS on 465 or STARTTLS on 587: [Gmail SMTP protocol documentation](https://developers.google.com/workspace/gmail/imap/imap-smtp). If using the existing password-based transport with Gmail, confirm an eligible app password/2-Step Verification configuration; ordinary account passwords are not a sound assumption. OAuth2 is an alternative if required by the account's policy. Google documents eligibility restrictions and password-change revocation in [App passwords](https://support.google.com/accounts/answer/185833). Choose the supported account configuration, not an unverified credential workaround.

Google's current [attachment documentation](https://support.google.com/mail/answer/6584?hl=en) states a 25 MB personal-Gmail attachment limit; Workspace limits may be administrator-controlled. Gmail's browser UI can substitute a Drive link for large attachments. **A Nodemailer SMTP message does not thereby acquire automatic Drive-upload behavior.** Inspect the final MIME message size and the actual account/recipient limits, leaving transport overhead headroom. The envelope's base64 ciphertext and email MIME encoding add size on top of the compressed archive. Exact current full-backup size was not measured because generating a backup would violate this assessment's scope.

With approximately 57.3 MiB of retained PDFs already present, a complete single-file emailed archive **cannot be assumed to fit**; compressed size depends on the actual PDFs. Decide explicitly whether “complete database backup by email” means the database-only encrypted archive or a complete database-plus-files recovery package. If one complete attachment cannot fit, the requirement needs an agreed handling policy, such as an approved multipart delivery scheme. Do not silently omit private files, drop the attachment or replace it with a link while claiming compliance.

### 10.4 Scheduler appropriate to the environment

**Current environment:** Windows development machine, not an established always-on server. No project-matching Windows scheduled task was found by task name or project-path arguments. That check cannot rule out an unrelated remote scheduler. MariaDB event scheduler is OFF, and no schema events were found; DB events would not by themselves provide the required private-file packaging and Gmail delivery.

- For continued Windows operation, use an external **Windows Task Scheduler** task invoking the compiled one-shot CLI with a fixed working directory, explicit Node executable and least-privileged service identity. Configure noninteractive execution, missed-run behavior and wake/power conditions where appropriate. Microsoft documents [WakeToRun](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-waketorun) and [StartWhenAvailable](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-startwhenavailable). Those settings do not make an unavailable machine, database or network continuously available.
- For the documented future shared-cPanel deployment, use the provider's **cron** feature if enabled. Confirm the actual Node binary, private working directory, environment loading, quotas, SMTP egress and runtime limits. cPanel documents provider control and overlap risks in [Cron Jobs](https://docs.cpanel.net/cpanel/advanced/cron-jobs/). The historic paths/versions in `docs/DEPLOYMENT.md` are not current host verification.
- Do not use a web-process `setInterval` or a browser visit as the nightly guarantee. Passenger/runtime restarts and laptop sleep can miss work. No Redis, new daemon or queue framework is justified by this requirement alone.
- The existing `npm run backup` uses development dependency `tsx`. A production job should invoke the compiled `dist/cli/operations.js` through the supported runtime, with the configured working directory, without importing `index.js` or running migrations.

The exact nightly time, timezone confirmation, retained history, recipient list, hosting target and recovery targets remain decisions. Asia/Karachi is the current application timezone; it is a sensible proposed schedule timezone, not proof of a configured nightly schedule.

### 10.5 Required operational lifecycle

One scheduled job should acquire an overlap lock, record its run identity, create a consistent encrypted archive, verify it, retain the local copy, check email size, deliver the attachment, record accepted/rejected delivery and retry transient failures without recreating inconsistent duplicate runs. Protect successful archives from retention until a newer verified copy exists. Treat SMTP acceptance separately from proof of final inbox delivery.

Persist run status, duration, byte size/hash, verification results, last successful local backup and last successful email delivery. Log sanitized failures and retry boundedly. Notify on missed/failed/oversized jobs; SMTP cannot be the only failure channel when SMTP itself is unavailable, so expose backup health/host logs or an independently agreed alert route. Retention periods and retry intervals are to be agreed, not silently hardcoded in this assessment.

Verification should include archive authentication, schema/row/file manifests, original PDF checksums, financial reconciliation, and scheduled restore rehearsals into a separate empty database/private directory. A successful decrypt or a passing historical test is not proof that the current nightly restore will work.

## 11. Test Data and Obsolete Workflow Assessment

### 11.1 Potential later cleanup groups

| Group | Existing data/dependencies | Later treatment; nothing executed |
|---|---|---|
| Commercial test transactions | `uts_transactions`, `uts_transaction_lines`, `uts_transaction_documents`, bill/invoice/challan/quotation registry rows and quotation lines. | Eligible for an explicitly authorized test reset. No conversion of obsolete operational transactions is needed. Preserve the architectural canonical model. |
| Test OCR and files | Nine `uts_ocr_extractions`, 18 `uts_ocr_attempts`, upload identities and original PDFs; eight review-only rows remain from previous behavior. | Inventory and remove with their DB/file dependencies only in a later authorized cleanup. New temporary uploads need no migration into a saved PO queue. |
| Test numbering/retry state | `uts_document_numbers`, `uts_document_sequences`, `uts_numbering_settings`, creation/quotation request tables. | Distinguish historical reservations/request rows from configured numbering preferences. Reset only the test-dependent parts under an explicit numbering decision. |
| Test document history | `uts_record_versions`, print heads/snapshots/assets/artifacts and Studio reapplication plan references when populated. | Remove transaction-dependent references in a planned reset; no compatibility or baseline-recapture initiative for old test bills. Current print preservation tables are empty. |
| Financial test entries added later | Proposed advances/receipts/deductions/allocations/ledger movements. | Use isolated fixtures and deterministic cleanup, not shared master deletion. None of these tables currently exist. |
| Customers/products/firms | Three firms, one customer, seven catalogue items and firm prices. | Reference/master data: review with the owner before removal. Their association with test transactions does not alone prove they are obsolete. |
| Document designs/settings | Fifteen templates, eleven versions, ten assets, nine assignments; firm settings and branding. | Retain as configured reference/design data unless the owner specifically rejects them. Copy no bank/payment defaults from synthetic examples. |
| Users/security/audit/backups | One administrator, sessions, reset infrastructure, 129 audit events and three old archives. | Do not silently erase accounts/security history while resetting transactions. Define a test-environment audit boundary and archive policy; maintain protected audit for future financial activity. |

The 45 installed tables fall into these functional families: installation/migrations/app settings; users/sessions/recovery/firm permissions; business registry/typed masters/associations; transactions/lines/document links/numbering/creation requests; quotations/lines/requests; OCR sources/attempts/upload identities; document versions/audit; Studio templates/assets/versions/assignments/dependency/request tables; print snapshots/heads/dependencies/artifacts; Studio confirmation plans/items/assets. This dependency structure means “truncate all tables” would destroy useful configuration and foreign-key integrity.

### 11.2 Workflows to replace or retire

- Remove financial `Draft`, “Save as Draft” and any proposed posting/approval/release stage for the requested transactions. The current save-confirmation modal is a UI confirmation, but its draft wording is conflicting and unnecessary financial staging must not be added.
- Do not reinstate the separate Purchase Orders tab or retain every new OCR attempt as an operational PO record. The current temporary-upload service is reusable input assistance.
- Remove obsolete test-only transaction behavior during the later integration/reset rather than building runtime record-repair or legacy conversion branches.
- Do not reintroduce removed bill adjustments as receipt deductions, and do not add article inventory for advances.
- Keep template-authoring draft/publish and technical PDF generation states where useful. These are not financial posting workflows.
- Documentation asserting that the installation is empty, uploads are always retained before OCR, browser printing is the initial implementation, or certain old environment names are required is stale relative to source/database. Update those documents in a later implementation phase; only this report is changed now.

## 12. Contradictions, Risks & Missing Decisions

### 12.1 Genuine business decisions

These cannot be answered by inspecting existing code because the relevant accounting behavior has not been implemented. They belong in the implementation decision log; no questions about discoverable repository facts are being deferred to the requester.

| Decision | Exact ambiguity / why it matters | Required resolution |
|---|---|---|
| **D1 — Cash and the Customer Account Balance** | Requirements say actual money reduces the account, while also saying cash exceeding selected bill requirements goes to the account. Example: no advances; bill 100; cash receipt 100 fully settles it. All-cash interpretation produces account **-100**, outstanding bills **0**; residual-cash interpretation produces **0**, **0**. Both use only real cash, but represent very different obligations. With advance 50 and bill 100, a 120 receipt similarly gives account -70 versus +30. | Confirm whether **all actual cash** or only **cash remaining after selected bills** decreases the account, and what the displayed negative balance means when cash also settled bills. Do not add bill debits to the account to conceal this question; that is explicitly forbidden. |
| **D2 — Firm and currency boundary** | Customers are shared; firm settings can choose different currencies and display precision. Requirements do not say whether accounts/advances are per customer globally, per firm, or per customer/firm/currency, or whether payments may cross firms. | Confirm balance/allocation scope. Never aggregate different currencies or cross firm permissions implicitly. No FX module is justified unless requested. |
| **D3 — Receipt input convention** | “Calculate actual money received and bill settlement totals” does not specify whether the user enters actual net cash, gross receipt/settlement amount, or both. | Define the authoritative monetary input(s), resulting equations, zero-cash/deductions-only receipts, and whether zero-value advances/receipts are valid. Do not trust redundant client totals. |
| **D4 — Per-bill deduction components** | Oldest-selected-first determines total settlement order, but not how cash versus each deduction category is distributed among those bills. This matters when one selected bill is subsequently deleted or edited. | Agree a deterministic component-distribution rule and how invalidated deductions are represented. Only actual allocated cash can be released as cash credit. |
| **D5 — Which existing allocations change after edits** | Shrinking a settled bill, backdating a receipt or changing receipt deductions can invalidate several previous allocations. The request requires automatic reconciliation but does not define which receipts lose cash/deduction allocation first. | Define deterministic reconciliation within affected original selections, including overlarge historic deductions. Preserve received cash and prevent automatic settlement of unrelated bills. Do not silently choose a global replay of every customer receipt. |
| **D6 — Deletion and customer changes** | Settled-bill deletion releases cash and removes deductions from bill settlement. Changing the bill's customer/firm after settlement affects ownership of receipts and credits. | Define whether customer/firm may change on an allocated bill, and the exact active versus historical deduction presentation after deletion. Authorized delete must work without deleting the receipt. Restore behavior also needs a rule: it must not silently reapply freed funds. |
| **D7 — Dishonour and re-presentation** | The cheque must affect balances immediately and reverse on dishonour. The date of reversal, treatment of recorded deductions and whether the same cheque can later be re-presented/cleared are unspecified. | Confirm effective dishonour date, deduction treatment and permitted transitions. Repeated dishonour requests must have no duplicate effect; clearance must not double-post cash. |
| **D8 — Backdating and selection chronology** | A payment dated before a selected bill can create historically impossible settlements if allocated without an effective-date policy. Same-day order also affects running values. | Define bill eligibility as of receipt date and a visible deterministic tie-breaker. Decide whether backdating changes earlier allocation order or only ledger chronology. |
| **D9 — Amount-only bills and existing document set** | Current bills require product lines and generate Bill/Invoice/Challan. The new requirement describes amount/date/remarks only. | Confirm whether simple bills use the same canonical bill/document set and optional lines or a supported amount-only representation. Do not manufacture a catalogue “article” to make the schema fit. |
| **D10 — Opening values, financial history and refunds** | No opening account/bill balances, reporting as-of-edits policy or customer-credit refund operation is defined. Negative account balances are allowed, but paying them out is not specified. | Confirm whether opening values are needed at real-data start and whether statements mean current corrected history or history as known at an earlier time. Refunds are out of scope unless confirmed. |
| **D11 — Backup operations** | Hosting is deferred; exact nightly time, recipients, retention, recovery-time/data-loss targets, and oversized-attachment behavior are unspecified. | Confirm execution host/availability, schedule/timezone, local retention, recipient/account policy, key custody and acceptable file-delivery strategy. Do not silently replace attachments with links. |
| **D12 — Permission and audit policy** | Module-wise delegation and sensitive access are required, but user roles for restoring/deleting/exporting/auditing/backups and audit retention period are unspecified. | Define the minimal module/action matrix, firm intersection, Super Admin override and protected audit retention. Preserve audit after operational deletion. |

### 12.2 Verified technical risks

| Priority | Risk | Required response |
|---|---|---|
| Critical | Two-balance interpretation implemented inconsistently, or receipt/deduction cash counted twice. | Resolve D1; use explicit signed effects/component invariants and numerical acceptance cases before implementation. |
| Critical | Concurrent receipts over-settle the same bill. | Mandatory idempotency, customer/bill lock protocol and validation at commit boundary. |
| High | Current permanent purge destroys financial evidence. | Protect financial audit independently; reconcile soft deletion before any purge policy. |
| High | Global database privileges permit broad alteration of data/audit. | Separate runtime, installation and backup privileges; restrict audit mutation and protect host credentials. |
| High | Old local archives are mistaken for current complete backups. | Generate and verify a new current backup only in a separately authorized implementation/operations step, then rehearse restoration. |
| High | Full files exceed Gmail or host-memory limits. | Measure final encrypted/MIME size, agree oversized behavior and assess streaming/host capabilities. |
| High | Nightly job depends on a sleeping laptop or recycled web process. | Use external scheduling with monitored availability and missed-run handling; choose an always-on host if required reliability cannot be met locally. |
| High | Finance is implemented against JSON grid copies rather than the canonical bill. | Keep one financial owner and atomic projection updates; no invoice/challan duplicate debt. |
| Medium | Optional edit versions/request IDs permit stale writes or duplicate new financial requests. | Require them for new mutation paths and extend existing commercial paths as needed. |
| Medium | Shared-customer/global view leaks another firm's balances. | Enforce the chosen customer/firm/currency scope in summary, ledger, PDF, export and administrative endpoints. |
| Medium | Documentation and compiled output are treated as current source. | Update deployment/API docs after implementation and deliberately rebuild before deployment; do not execute startup/migrations during assessment. |

## 13. Recommended Implementation Phases

Use a small dependency-based sequence. Each stage produces integrated, testable behavior; none introduces a user-facing transaction approval or release phase.

| Phase | Existing functionality reused | Work to combine | Dependency / completion gate |
|---|---|---|---|
| **1. Confirm rules and establish shared boundaries** | Existing customer/firm IDs, canonical transaction ownership, `permit()`, `audit()`, Knex migrations and decimal validators. | Resolve D1–D9/D12; specify numerical examples and lock order; design the minimal schema; establish module permissions and protected audit contracts. Inventory master/design data and prepare an optional test-only cleanup plan. Agree backup operating requirements D11. | No final accounting implementation until cash scope and reconciliation semantics are approved. No automatic reset or obsolete-test migration. |
| **2. Implement customer finance, advances and immediate bills together** | Customer directory, bill editor/transaction service, projections, numbering, PDF layout and lifecycle. | Apply additive/versioned finance changes; customer account/ledger foundations; one-amount advances; bill-only outstanding effects; remove financial Draft behavior; implement backdating and basic edit/delete reconciliation; customer detail with two balances. Carry module authorization/audit through every changed path. | Save/rollback/idempotency/concurrency and balance-invariant tests pass. Bills affect only outstanding bills. Existing design and commercial document-set behavior match the confirmed amount-only choice. |
| **3. Add the single receipt/adjustment operation and cheque reversal** | Same customer finance services, locked transactions, selectors, dialogs and audit. | Receipt methods, deductions, selected-bill FIFO/component allocation, partial/excess/zero-bill receipts, protected receipt/bill edits/deletes, dated cheque dishonour and statements/reports. | Multi-receipt and edit/delete/reversal numerical scenarios reconcile exactly; no unrelated automatic redistribution; deductions never produce account credit. |
| **4. Operational readiness and cutover** | Existing backup/restore CLI, SMTP transport, deployment wrapper, test suites, Reports/Settings components. | Complete application-wide route audit/permission review; unattended backup runner, Gmail attachments, monitoring/retries/retention; isolated restore rehearsal; production runtime and scheduler verification; documentation and approved test-only cleanup/master retention. | Permission-negative tests, full financial/UI checks, successful monitored nightly run and restorable current database-plus-required-files package. No obsolete-test transaction preservation work. |

Backup design and scheduler verification can proceed alongside Phases 2–3 once D11 is settled; they need not wait for financial UI completion. Apply the audit/permission model from the first changed route rather than treating security as a final retrofit. Reuse the existing PDF service for statements; do not build a new document designer for them unless truly necessary.

## 14. Testing & Validation Strategy

**No tests were executed during this read-only assessment.** Existing tests were reviewed as reusable scaffolding: [business.test.ts](../../server/tests/business.test.ts), [authorization.test.ts](../../server/tests/authorization.test.ts), [workflow-policy.test.ts](../../server/tests/workflow-policy.test.ts), [temporary-purchase-order.test.ts](../../server/tests/temporary-purchase-order.test.ts), [purchase-order-product.test.ts](../../server/tests/purchase-order-product.test.ts), [print-preservation.test.ts](../../server/tests/print-preservation.test.ts), Studio suites, [ui-acceptance.mts](../../tests/ui-acceptance.mts) and [transaction-po-actions.mts](../../tests/transaction-po-actions.mts). Existing integration suites create/drop isolated databases and browser tests can rewrite sample artifacts, which is why they were not run here.

### Required financial acceptance cases

1. Advance 100: account rises by 100; outstanding bills unchanged. Editing to 80 and deleting produces the correct deltas with traceable history.
2. Bill 200: outstanding rises by 200; account unchanged; exactly one bill owner is counted despite three commercial documents.
3. Selected bills dated oldest-to-newest: partial receipt settles only the oldest selected bill first, including selection of a newer bill while an older **unselected** bill remains untouched.
4. Actual cash plus deductions: verify derived selected settlement, per-bill cash/deduction components and leftover cash. Assert that deductions have zero customer-account cash effect.
5. No selected bills: actual cash is accepted; positive deductions are rejected. Zero-cash/deduction-only behavior follows D3 explicitly.
6. Deductions equal the selected remaining amount, exceed it by the smallest currency unit, or become excessive due to a concurrent receipt: boundary-valid case saves; invalid cases leave no partial changes.
7. Cash exceeds selected bills: no unrelated allocation, no deduction credit and the two balances match the **approved D1** interpretation.
8. Two simultaneous full payments against one bill, duplicate submission, retry after response loss and changed-payload reuse of one request key: no over-settlement or duplicate ledger effects.
9. Receipt edit changes its selected set, amount, date or deduction rows; bill edit increases/decreases amount or changes date: recompute only the agreed affected scope with no duplicate active allocation.
10. Delete a settled bill: keep the original receipt, remove active effects against that bill, expose released actual cash as unallocated credit according to D1, and never redistribute it to unrelated bills. Restore follows the separately confirmed rule.
11. Delete a payment: reverse its account effect and reopen affected bills exactly once; preserve audit. Delete advance: reverse only its account effect.
12. Cheque save immediately affects finance; clearance does not apply it again; dishonour reverses it on the correct date and reopens the right allocations; repeated dishonour is idempotent. Test the agreed deduction and re-presentation policy.
13. Backdated advances/bills/receipts and later-dated dishonour produce stable chronological opening/running/closing values. Cover equal dates, midnight/timezone boundaries and any ban on settling a not-yet-issued bill.
14. Decimal rounding, large permitted values, negative/invalid inputs and per-firm display precision: no binary-float errors or currency mixing.
15. Every operational list, summary, product/customer filter, PDF and export excludes deleted entries while protected audit can reconstruct them. Ledger totals reconcile to active canonical entries and allocations.

### Application-wide authorization and audit checks

Build a route/module/action matrix covering existing and new modules. Test direct IDs, guessed IDs, list filters, exports, PDFs, old route aliases, history, Recycle Bin, user management, settings, Studio, backups and audit. Test denied create/edit/delete independently, firm intersections, revoked sessions, disabled users and Super Admin policy. Hidden controls must not be the enforcement boundary.

For each mutation and important administrative operation, assert actor/time/module/entity/source/revision, sanitized before/after values, the correct operation/request ID and atomic rollback of both business and audit effects. Verify that ordinary runtime paths cannot modify/delete protected audit and that operational purge cannot erase it.

### Backup, restore and operational checks

- Run backup during concurrent writes and permitted file activity; verify a coherent database/file manifest and no uncoordinated DDL. Simulate missing/corrupt original PDFs, failed encryption/write, disk quota and interrupted execution.
- Test empty-target restore, refusal of nonempty/active targets, session/reset invalidation, all financial FKs, per-customer balances, allocations, ledger history, cheque reversals, private files and expected configuration/key recovery.
- Verify the actual nightly scheduler with the intended noninteractive identity/environment, machine sleep/restart or host process recycle, overlap prevention and missed-run recovery.
- Test invalid/revoked SMTP credentials, TLS/connectivity errors, partial recipient rejection, account/recipient size limits and oversized archives. A failed email must preserve the verified local archive and create a visible failed-delivery record.
- Test retention only after the required newer verified coverage exists, failure notification when SMTP is down, and periodic isolated restore rehearsals within agreed recovery targets.

## 15. Final Readiness Assessment

| Capability | Readiness |
|---|---|
| Existing application architecture, UI and document foundation | **Suitable to extend.** No rewrite is justified. |
| Customer advances, account balance and running ledger | **Not implemented.** |
| Outstanding bills and settlement-aware lifecycle | **Commercial foundation exists; accounting is missing.** |
| Unified payment/deduction/adjustment operation and cheques | **Not implemented.** |
| Whole-application module permissions and protected audit | **Useful foundations, material gaps.** |
| Current complete nightly local-and-Gmail backup | **Not operationally ready.** Existing archives are older incomplete test coverage of the current installation. |
| Financial rule readiness | **Blocked on explicit decisions**, especially cash/account treatment, scope, allocation-component reconciliation and backdated/cheque semantics. |
| Environment readiness for unattended production use | **Unverified.** Local development is established; always-on hosting/scheduler/restore readiness is not. |

**Recommended direction:** extend the existing canonical bill/customer infrastructure with a small customer-finance layer and one receipt/adjustment operation; keep both balances explicit; implement permissions and audit alongside the financial work; complete monitored backup/restore operations before real financial use. Treat operational data as disposable test data only in a separately authorized cleanup, while preserving reviewed masters, numbering preferences, users and document designs as appropriate. Do not build legacy compatibility, duplicate billing modules, article inventory or financial approval/posting workflows.

This report is an assessment and implementation plan, not a certification of financial correctness or production readiness. Current code/database evidence is distinguished above from proposed design choices, historical documentation and unverified deployment assumptions.
