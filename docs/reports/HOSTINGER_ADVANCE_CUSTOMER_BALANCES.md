# Customer balances on Advances — implemented and deployed 31-12-2026

Status: PASS for scoped acceptance. Live at https://firms.mzpospro.com/#/advances.

Build: `01a2ccf5-086f-74e9-b493-e1e8e1667f0e`, Hostinger managed Node 22; completed 16:36:00 UTC / 21:36:00 Pakistan time.

## Confirmed behavior

The user confirmed that an advance is money given to the customer. Positive CAB means the customer owes the business; negative CAB means the business owes the customer. The main table now shows one row per customer and their final account balance, rather than separate advance entries. Positive amounts use green and `+`; negative amounts use red and `-`, with muted “You owe customer” text below only negative amounts. Zero balances are omitted from All customers; explicitly selecting a settled customer shows neutral `0.00` without a note.

The existing formula is unchanged: signed opening + active advances − actual money received. Unpaid bills, allocations and deductions are not added to CAB. Existing payment/reversal/dishonour mechanisms remain authoritative. No new bill-offset or balance storage was introduced.

View details opens that customer's advance history, retaining edit/delete access. Saving or deleting waits for a balance reload, and existing business-change events refresh the summary. Request generations prevent older responses from overwriting newer results. Money formatting uses Decimal and strings, avoiding Number conversion.

## Changed files

- `src/pages/Advances.tsx`: customer summary, signed display, history modal, immediate refresh and permission-aware fallback.
- `src/styles.css`: scoped balance colors, muted note and numeric alignment.
- `server/src/services/customer-finance.service.ts`: minimal customer/CAB projection through existing batched authoritative service.
- `server/src/routes/customer-finance.routes.ts`: `GET /advances/balances`, generated in a database transaction.
- `server/tests/customer-finance.test.ts`: authoritative parity, exact projection and negative permission tests.
- `tests/advance-balances-acceptance.mts`: permanent real API/compiled-browser financial, display, refresh and restricted-user regression.
- `tests/advance-customer-autocomplete.mts`, `tests/finance-ui-acceptance.mts`: existing advance-entry interactions updated to use the customer history modal.

Both Advances View and Customer Finance View are required for the summary. Authorized global finance summaries remain available without granting bill/payment/firm detail. Only customer identity and CAB are returned; no receipt, allocation, audit, deleted-record or bill details. Advances-only users retain their authorized entry list, without finance balances. Other mutation permissions remain unchanged.

## Verification executed against exact release candidate

Candidate directory: `artifacts/releases/hostinger-advance-balances-20261231/candidate`.

- `npm run typecheck`: PASS.
- `npm run build`: PASS, existing Rollup annotation/chunk-size warnings.
- `node --import tsx tests/advance-balances-acceptance.mts`: PASS. Real API and compiled Chrome: positive/negative/zero openings; exact +1,000,000,000,000.01; one customer row after multiple advances; green/red CSS and negative-only muted note; filtering; immediate create/edit/delete; history; unpaid bill exclusion; actual receipts/deductions; reversal; cheque dishonour/repeat; restricted API and browser checks; minimal global projection. Synthetic records existed only in an isolated generated database, removed with its private directory in cleanup.
- `node --import tsx tests/advance-customer-autocomplete.mts`: PASS. Prefix matching, keyboard/mouse, Enter/Escape, selection validation and safe customer reassignment preserved through the history workflow.
- In candidate `server`: `node --import tsx --test tests/customer-finance.test.ts tests/payment-settlement.test.ts`: **41 tests passed, 0 failed, 0 skipped**, 44.104 seconds. Includes existing concurrency/reconciliation, allocation policy, deleted/restored bills, audit rollback, permission and migration regression tests.
- Desktop/mobile screenshots captured under candidate `artifacts/advance-balances`; desktop inspected visually. The snapshot at the end shows surviving positive balances; negative styling was independently asserted earlier in the browser run.

No full server suite or complete application browser suite was run for this scoped change. The adjusted shared `finance-ui-acceptance.mts` helper was not separately executed; the dedicated acceptance test executed the new summary/history flow. No signed-in production browser session was available.

## Production package and checks

Release: `artifacts/releases/hostinger-advance-balances-20261231/Union_Traders_Advance_Balances_2026-12-31.zip`.

SHA-256: `6bfd8b999e800ba873ae5b05dd393dc5fee800dcea6087f65f8a43d16c734669`.

Rollback: `artifacts/releases/hostinger-advance-filter-20261231/Union_Traders_Advance_Filter_2026-12-31.zip`.

Rollback SHA-256: `1fa00c05c7d78c9573a5557b23c868217c72707568318be4c9986761ef0538f7`.

Release assembled from the verified previous ZIP plus exactly four application source overlays and required compiled files. Unrelated working-tree changes, tests, private data and secrets excluded. All unrelated backend files, commercial renderers, templates, OCR components and Hostinger adapter remain byte-identical. Both uploaded archives reauthenticated; all 550 deployed files match the release manifest. Managed deployment completed; rollback not required.

Executed deployment checks: `verify-archives.mjs`, `deploy-tools.mjs preflight`, `deploy-tools.mjs preflight predeploy`, `build.mjs start/poll`, `deploy-tools.mjs postflight`, `public-verification.mjs`, `check-live-balances.mjs`, and final preservation under `artifacts/advance-balances-deploy`.

Live health HTTP 200; served frontend hashes match; new balance markup and endpoint reference present. Unauthenticated balances, business records and calculation APIs return 401. CSP controls retained. A separate streamed operator check ran the deployed service under Node 22 with a **read-only database session**, compared all four active customers' summaries with authoritative `customerFinance()`, and verified the minimal DTO. PASS; no customer identities or amounts printed. This verifies deployed computation and is not represented as authenticated production UI acceptance.

Runtime logs show API startup and stdio ready, plus the same two generic startup API-error entries observed before this release. Logs are not represented as error-free.

## Preservation

Production environment, APP_ENCRYPTION_KEY, encrypted database connection, OCR stdio/thread selectors, all 18 durable upload/Studio files and active templates unchanged. Existing backup checksums/ZIP integrity and successful isolated-restore evidence rechecked. 55 tables, 15 applied migrations, zero pending and migration lock zero. No manual migrations, configuration changes or production synthetic financial writes.

Preflight, predeploy, postflight and final SQL SHA-256 are identical:
`f2b704ea427e34e5ac9ab7fa6ec99553f7958a9d92b103799c6ef607cae244c2`.

Scope limits: current global CAB only, no unpaid-bill netting or historical as-of balance. Summary uses existing batched financial services and the existing client-paginated DataTable; very large customer directories would warrant a separately scoped server-pagination optimization.
