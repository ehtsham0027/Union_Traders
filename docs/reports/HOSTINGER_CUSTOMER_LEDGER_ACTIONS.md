# Ledger source actions and contrast — 31-12-2026

The customer ledger's empty Actions cells now use actual source-entry controls. Advances have edit/delete icons, using existing versioned advance mutations. Signed opening rows have Edit opening balance and Clear opening balance; clearing sets the amount to zero through the existing audited correction endpoint rather than deleting the customer or erasing history. Opening changes still require Customers Edit and Customer Finance Edit and all existing directory/firm checks. Actual receipt rows have view/edit/reverse actions; edits reuse the existing payment form and reversal handler, preserving selected-bill, deduction, reconciliation, version and permission behavior. Cross-customer, inactive or restricted-bill receipt edits fail before opening the form; the server remains authoritative.

Ledger typography now uses darker navy/slate text, clearer table headings, stronger bordered navy edit and red delete icons, visible keyboard focus, right-aligned decimal-safe formatted money, green increases and red decreases. Changes are scoped to the customer ledger; existing commercial rendering and normal Reports styling remain intact. No new balance formula, database schema or mutation endpoint.

## Files

- `src/components/FinancialReports.tsx`: ledger source-action rendering, existing receipt-editor invocation and decimal money cells.
- `src/components/CustomerPayments.tsx`: optional source-entry action request reuses current editor/reversal handlers; normal payment UI unchanged.
- `src/pages/Advances.tsx`: advance source callbacks and opening correction modal using existing permission/version-protected APIs.
- `src/styles.css`: customer-ledger-only contrast, typography, money alignment and icon styling.
- `tests/advance-balances-acceptance.mts`: direct Ledger advance edit/delete, opening correction/clear, receipt edit/reversal, icon visibility/contrast and read-only action suppression.

## Verification

Exact candidate: `artifacts/releases/hostinger-customer-ledger-actions-20261231/candidate`.

- `npm run typecheck`: PASS.
- `npx vite build`: PASS, existing Rollup annotation/chunk-size warnings.
- `node --import tsx tests/advance-balances-acceptance.mts`: PASS, real API and compiled browser; direct Ledger-source edits/deletions, immediate balances, advance history, opening correction, receipt edit/reversal, exact decimals, existing financial edge cases and restricted permissions. Desktop screenshot visually inspected; visible source icons and stronger text confirmed.
- Candidate server `node --import tsx --test tests/customer-finance.test.ts tests/payment-settlement.test.ts`: **41 passed, 0 failed, 0 skipped**, 47.420 seconds. Existing audit-failure injections emitted expected generic API errors; rollback assertions passed.
- Repeated `node --import tsx tests/advance-balances-acceptance.mts` with an added Reports/Payments/Advances/Finance read-only user: PASS; no edit/delete/opening-clear/reversal controls exposed to that viewer.
- `node --import tsx tests/phase3-corrections-ui.mts`: PASS; standalone Reports independent section paging, short/empty sections, filter resets, all-customer page 2 and complete authorized Excel export.

Tests use generated isolated local databases/private directories and clean up afterward. No production synthetic writes, opening corrections, receipt changes or advance deletions performed. No full server suite or entire application browser suite run. No signed-in production browser session available.

## Release

Release: `artifacts/releases/hostinger-customer-ledger-actions-20261231/Union_Traders_Customer_Ledger_Actions_2026-12-31.zip`.

SHA-256: `e91e414ad2634bfcbdf1d7a17fc5b4d10f74d364b2e44d16d7c369d06e7ffcce`.

Rollback: `artifacts/releases/hostinger-customer-ledger-compact-20261231/Union_Traders_Customer_Ledger_Compact_2026-12-31.zip`.

Rollback SHA-256: `2cc1e82f952abacc7bbaeba81727880cdaad946bceb4fae09e92e9acea2b0db7`.

Built from the verified active release plus exactly four frontend source overlays and rebuilt frontend assets. All backend, commercial templates/renderers, OCR and adapter files remain byte-identical. Both uploaded ZIPs reauthenticated. Preflight/predeploy confirmed code baseline, 55 tables, 15 migrations, zero pending/unlocked, backup SQL/private ZIP integrity and prior isolated-restore evidence, protected private environment/key/encrypted connection, OCR selectors and 18 durable files.

Deployment evidence: `artifacts/customer-ledger-actions-deploy`.

Deployment PASS: build `01a2cd22-efd4-7f5c-b8f0-2d8b2a6f0e2b`, Hostinger managed Node 22, completed 17:26:09 UTC / 22:26:09 Pakistan time. All 550 deployed files and served frontend hashes match. Source-action labels and contrast styling verified in served assets. Health HTTP 200; unauthenticated business/balances/calculation endpoints HTTP 401. No rollback required.

Preflight/predeploy/postflight/final SQL SHA-256 match: `d7895153fb9d0c2dcda9f2f68450d447f74072004638bc4a4b8abe66b95473a6`. All 18 durable files, private configuration, adapter, migration state and templates unchanged. Runtime shows API/stdio startup and the same two generic startup API-error entries as preceding releases; logs are not represented as error-free.
