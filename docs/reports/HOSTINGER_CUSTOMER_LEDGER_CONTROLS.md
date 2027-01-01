# Ledger controls beside balance — 31-12-2026

Moved the date filters, refresh and PDF/Excel controls beside the final-balance card, above the tabs. On narrow screens they stack without page overflow. Removed the account section's “Current-state account movements” heading and accompanying cumulative-balance description from the embedded ledger only. Current-state column labels and existing Overview explanatory notes remain; standalone Reports and exports retain their existing labels and behavior.

Changed application files: `src/pages/Advances.tsx`, `src/components/FinancialReports.tsx`, `src/styles.css`. The existing acceptance test was updated for the accessible Account ledger region and now verifies that the controls align beside the balance card above the tabs and that both requested text lines are absent. No backend, formulas, permissions, schema, templates or OCR changes.

Exact candidate: `artifacts/releases/hostinger-customer-ledger-controls-20261231/candidate`.

- `npm run typecheck`: PASS.
- `npm run build`: PASS, existing Rollup annotation/chunk-size warnings.
- `node --import tsx tests/advance-balances-acceptance.mts`: PASS; real API/compiled browser, compact layout placement, tabs, desktop/mobile, advance CRUD, financial precision, receipt reversal/dishonour, permissions and balance preservation.
- `node --import tsx tests/phase3-corrections-ui.mts`: PASS; normal Reports pagination, short/empty sections, filter-specific resets, all-customer paging and complete authorized Excel export.
- Desktop/mobile screenshots inspected under candidate `artifacts/customer-ledger-tabs`.

Tests used generated isolated local databases/private directories and cleaned them up. No full server or full application browser suite rerun for this frontend-only change. No signed-in production browser session available.

Release: `artifacts/releases/hostinger-customer-ledger-controls-20261231/Union_Traders_Customer_Ledger_Controls_2026-12-31.zip`, SHA-256 `49fea3bfd01abdfe49e2e4f82091b5e5df48ecb54778d5451a54ead33b6b9701`.

Rollback: `artifacts/releases/hostinger-customer-ledger-tabs-20261231/Union_Traders_Customer_Ledger_Tabs_2026-12-31.zip`, SHA-256 `70b129a0b1a6ae788662585d830b4519e648c94af83ba3d17fb41c2f18994433`.

The release contains exactly three frontend source overlays and required compiled frontend assets, assembled from the verified current ZIP. All backend/unrelated files remain byte-identical. Both uploaded archives reauthenticated. Preflight/predeploy confirmed the current build, backup SQL/private ZIP integrity and prior isolated-restore evidence; 55 tables, 15 applied migrations, zero pending/unlocked. Private environment/key/encrypted connection, adapter, OCR selectors and 18 durable files unchanged. No manual migrations or production synthetic writes performed.

Managed deployment evidence is recorded under `artifacts/customer-ledger-controls-deploy`.

Deployment PASS: build `01a2cd12-fe45-7487-b240-c23148ceef28` completed through Hostinger managed Node 22 at 17:08:42 UTC / 22:08:42 Pakistan time. All 550 deployed files and served index/CSS/JS hashes match the release. Live health HTTP 200; unauthenticated business/balances/calculation APIs HTTP 401. New side-by-side controls styling verified in the served CSS. No rollback required.

Preflight, predeploy, postflight and final preservation SQL SHA-256 match: `f2b704ea427e34e5ac9ab7fa6ec99553f7958a9d92b103799c6ef607cae244c2`. Durable files, private configuration, adapter and migration state unchanged. Runtime retains the same two generic startup API-error entries seen in preceding releases, alongside successful API/stdio startup; logs are not claimed error-free.
