# Compact ledger export controls — 31-12-2026

Changed embedded customer-ledger button labels to PDF and Excel. Reduced button spacing and prevented desktop toolbar wrapping, with flexible date fields so From date, To date, refresh and exports share one row. Narrow mobile screens retain responsive wrapping. Standalone Reports labels/behavior, exports, calculations and authorization remain unchanged.

Changed application files: `src/components/FinancialReports.tsx`, `src/styles.css`. Updated existing `tests/advance-balances-acceptance.mts` for the short labels and actual same-row coordinates. No backend/schema/private configuration changes.

Exact candidate: `artifacts/releases/hostinger-customer-ledger-compact-20261231/candidate`.

- `npm run typecheck`: PASS.
- `npx vite build`: PASS; existing annotation/chunk-size warnings.
- `node --import tsx tests/advance-balances-acceptance.mts`: PASS. Real API/compiled-browser acceptance includes same-row date/export coordinates, compact labels, mobile width, tabs, financial precision, advance CRUD and restricted users. Desktop screenshot inspected. Isolated generated database/private directory cleaned up.

No full server/application suite or authenticated production browser run for this label/CSS change. Backend and unrelated source files remain byte-identical to the verified prior release.

Release ZIP: `artifacts/releases/hostinger-customer-ledger-compact-20261231/Union_Traders_Customer_Ledger_Compact_2026-12-31.zip`, SHA-256 `2cc1e82f952abacc7bbaeba81727880cdaad946bceb4fae09e92e9acea2b0db7`.

Rollback ZIP: `artifacts/releases/hostinger-customer-ledger-controls-20261231/Union_Traders_Customer_Ledger_Controls_2026-12-31.zip`, SHA-256 `49fea3bfd01abdfe49e2e4f82091b5e5df48ecb54778d5451a54ead33b6b9701`.

Both uploaded archives reauthenticated. Preflight/predeploy verified active code, existing backup SQL/private ZIP integrity and successful isolated restore evidence, 55 tables, 15 migrations, zero pending/unlocked, existing private environment/key/encrypted connection, adapter/OCR selectors and all 18 durable files. No manual migrations, configuration changes or production synthetic records.

Deployment evidence: `artifacts/customer-ledger-compact-deploy`.

Deployment PASS: build `01a2cd17-9803-7791-bb56-bbab2845c353`, managed Node 22, completed at 17:13:45 UTC / 22:13:45 Pakistan time. All 550 deployed manifest files and served index/CSS/JS hashes match; health HTTP 200; unauthenticated business/balances/calculation APIs HTTP 401. Rollback not required.

Preflight, predeploy, postflight and final SQL SHA-256 match: `d7895153fb9d0c2dcda9f2f68450d447f74072004638bc4a4b8abe66b95473a6`. Durable files, private configuration, adapter and migration state preserved. Runtime shows successful API/stdio startup and the same two generic startup API-error entries seen in preceding releases; logs are not represented as error-free.
