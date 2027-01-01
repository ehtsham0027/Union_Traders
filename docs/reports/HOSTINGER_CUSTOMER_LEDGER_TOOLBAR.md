# Compact ledger filter and export layout - 31-12-2026

The ledger summary uses two desktop columns: adjacent balance cards, followed by compact date filters and exports. PDF and Excel form a vertical column with refresh beside it. Explicit grid sizing removes the 600px flex basis that previously moved the toolbar below the cards at narrower desktop widths. Below 800px the controls move beneath the adjacent cards; narrow mobile dates stack while the exports retain their vertical column. Financial calculations, report requests, authorization and mutation behavior are unchanged.

## Files and tests

Application file changed: src/styles.css only. Permanent assertions updated in tests/advance-balances-acceptance.mts for vertically stacked exports and adjacent cards/toolbar at 1280px and 1024px, in addition to existing 1440px and 390px checks.

Executed in an isolated candidate based on the exact current live ZIP:

- npm run typecheck: PASS (frontend and backend).
- npx vite build: PASS, existing Zod annotation and large-chunk warnings remain.
- node --import tsx tests/advance-balances-acceptance.mts: PASS, real API and compiled Chrome browser; responsive layout, no page overflow, CAB/OBB separation, settlement/reversal, date filters, advance/opening/receipt source actions, exact decimals, repeated cheque dishonour and restricted users.
- Desktop/mobile screenshots visually inspected at candidate/artifacts/customer-ledger-toolbar/.

Generated isolated local databases/private directories only; test cleanup completed. No full server suite rerun for this CSS-only application change. No authenticated production browser session is available.

## Release

Package: artifacts/releases/hostinger-customer-ledger-toolbar-20261231/Union_Traders_Customer_Ledger_Toolbar_2026-12-31.zip

SHA-256: 48adbb4cd0852f3bc33516c623a0c74a1bc9fe72d0ca2bde6da0a9b96a6c8678

Rollback: artifacts/releases/hostinger-customer-ledger-unsettled-20261231/Union_Traders_Customer_Ledger_Unsettled_2026-12-31.zip

Rollback SHA-256: ad78656b8fe6199b53e308d38e7d799c691882e770848819e228548b17c8149f

550-file manifest verified locally and both uploaded ZIP hashes independently verified through SSH. All backend, dependencies, commercial PDF rendering, OCR, adapter and other application source files are byte-identical to the prior release. Production preflight/predeploy passed: 55 tables, 15 applied migrations, no pending migrations, 18 durable files, verified backup, unchanged protected environment/key/configuration and same database SQL hash.

Deployment evidence: artifacts/customer-ledger-toolbar-deploy/.

## Production result: PASS

Managed Node 22 / Express build **01a2cd3d-504d-7d60-b461-bc86cd5d050a** completed at **22:54:55 Pakistan time**, 31-12-2026 (17:54:55 UTC). Live HTML/JS/CSS match the release hashes, health HTTP 200, installed true, unauthenticated business/calculation/balances access HTTP 401. Security headers remain enforced. Final deployed-file and private preservation checks passed; no manual migrations, data writes or configuration changes.

Predeploy/final database SQL SHA-256: c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7. Adapter and durable inventory hashes also match. All 55 tables, 15 migrations and 18 durable files retained; zero pending migrations. Existing stdio OCR and thread settings preserved.

Runtime logs contain API start/stdio_ready plus the same two generic startup API errors observed before this CSS update; a subsequent API/stdio startup is present. Health and final preservation passed. Logs are not error-free. No rollback needed; verified prior package and supported managed rollback options remain ready. Authenticated production visual checks were not performed; isolated real-API browser screenshots verified the implemented layout.
