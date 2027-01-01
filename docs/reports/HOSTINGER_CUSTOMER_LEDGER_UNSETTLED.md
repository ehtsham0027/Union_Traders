# Customer ledger cards and tabs - 31-12-2026

Removed the embedded customer ledger Overview tab and its content. Ledger, Advances, Receipts and Bills & Adjustments retain existing source actions, authorization, keyboard navigation and section pagination.

Added a separate compact Unsettled bills (PKR) card beside Final balance. It uses the existing authorized statement report summary.outstandingBills (OBB), formatted with Decimal; it does not add unpaid bills to CAB or introduce a new formula. Both cards remain adjacent on desktop/mobile. Desktop date/export controls remain in the same summary row. Pending reports show Loading and failed/unavailable totals show Unavailable rather than fabricated zero. The summary is current-state and is not restricted by movement date filters. The existing fallback for users without Reports View remains their authorized advance history; it does not acquire report access.

## Changed files

- src/components/FinancialReports.tsx: remove Overview and show separate authorized OBB card.
- src/styles.css: compact adjacent cards, responsive sizing and existing toolbar alignment.
- tests/advance-balances-acceptance.mts: permanent four-tab, adjacent-card, runtime settlement/reversal, date-filter and existing regression assertions.

## Executed verification

Executed in the isolated release candidate using generated local test databases/private directories:

- npm run typecheck: PASS, frontend and server.
- npx vite build: PASS. Existing large-chunk and Zod annotation warnings remain.
- node --import tsx tests/advance-balances-acceptance.mts: PASS. Real API + compiled Chrome browser, restricted users, source edits/deletions, opening edits, exact large money values, receipt reversal, repeated cheque dishonour, desktop/mobile screenshots and no page overflow.
- node --import tsx tests/phase3-corrections-ui.mts: PASS. Standalone report section pagination, short/empty sections, filter-specific resets, all-customer paging and full authorized XLSX export.

Synthetic direct card evidence: bill 1000.00, receipt cash 40.10 plus deduction 5.00 -> OBB 954.90; reversal -> OBB 1000.00. CAB independently 135.76 -> 95.66 -> 135.76. Filtering movement dates into 2030 leaves both current balances unchanged while movement rows become empty.

The first added date-filter assertion incorrectly assumed synthetic advances were before 2021; those advances correctly use today's 2026 date. Corrected the test cutoff to 2030 and reran successfully; no application date behavior changed.

Desktop and mobile screenshots visually inspected. No full server suite or complete application browser suite was run for this frontend-only change. No signed-in production session is available; authenticated behavior was tested against isolated local real APIs, not production business data.

## Release and rollback

Release: artifacts/releases/hostinger-customer-ledger-unsettled-20261231/Union_Traders_Customer_Ledger_Unsettled_2026-12-31.zip

Release SHA-256: ad78656b8fe6199b53e308d38e7d799c691882e770848819e228548b17c8149f

Rollback: artifacts/releases/hostinger-customer-ledger-actions-20261231/Union_Traders_Customer_Ledger_Actions_2026-12-31.zip

Rollback SHA-256: e91e414ad2634bfcbdf1d7a17fc5b4d10f74d364b2e44d16d7c369d06e7ffcce

550-file archive validated against its per-file manifest. Only the two listed application sources and frontend artifacts differ from the previous live ZIP. All backend files, commercial document templates, OCR worker, dependency locks and Hostinger adapter are byte-identical. Both uploaded archives were independently hashed through SSH before requesting managed deployment.

Deployment evidence and test summaries: artifacts/customer-ledger-unsettled-deploy/.

## Production result: PASS

Managed Hostinger Node 22 / Express build **01a2cd36-d4f6-7eb8-94e2-0d219097834d** completed 31-12-2026 at 22:47:50 Pakistan time (17:47:50 UTC).

Postflight and final preservation: 550 deployed files match the release manifest, 55 active tables, 15 applied migrations, zero pending; 18 durable upload/Studio files unchanged. Protected environment, encryption-key dependency and encrypted database configuration checks passed. Adapter and durable inventory hashes equal predeploy. Database SQL SHA-256 before and after: c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7. Existing stdio OCR configuration and verified backup remain intact. No manual migrations or production business mutations performed.

Public live HTML/CSS/JS hashes match the release. Health returns 200, installed true. Unauthenticated records, calculation and balances routes still return 401; existing CSP remains enforced. Runtime logs show API start and stdio_ready. Two generic startup API-error entries also appear, consistent with the prior deployment; a subsequent API/stdio startup appears in the same interval. Health and final preservation passed, but logs are not error-free. No new migration log entries were observed. No rollback was needed; verified previous code package and supported managed rollback options are retained.

Authenticated production visual acceptance was not performed because no signed-in production session was available. Actual feature behavior and layout were verified through the isolated real-API browser suites and screenshots. Full server tests were not rerun for the two-file frontend-only update.
