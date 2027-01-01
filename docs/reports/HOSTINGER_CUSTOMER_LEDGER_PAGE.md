# Dedicated customer ledger page — 31-12-2026

Status: implementation, scoped browser verification and managed production deployment PASS.

The customer balance View action navigates to `#/advances?view=ledger&customerId=<customer-id>` instead of opening a modal. The dedicated page supports refresh, direct links and browser Back/Forward; the topbar identifies Customer ledger. Back to balances returns to the balance list.

The page displays the selected customer's signed current balance and reuses the existing Customer Statement report for opening, current-state ledger movements, receipts, reversal/dishonour evidence, authorized bill settlements, deductions and allocation/reconciliation details. The customer and report scope are fixed; date filters and authorized PDF/XLSX exports remain available. Existing report labels distinguish current-state retained movements from historical balances. Unpaid bills remain separate and are not added to CAB.

Advance history is a section on the page, retaining existing edit/delete actions and the Add advance modal. Mutations refresh both the signed balance and embedded statement. No customer-view modal remains. Individual source-record drill-through dialogs retain existing behavior.

## Source scope

- `src/pages/Advances.tsx`: ledger route, page content, history section, navigation and existing advance CRUD.
- `src/components/FinancialReports.tsx`: optional fixed customer statement mode and mutation refresh. Normal Reports behavior remains available.
- `src/App.tsx`: Customer ledger topbar title.
- `tests/advance-balances-acceptance.mts`: dedicated navigation, no view modal, refresh, direct links, Back/Forward, fixed statement scope, retained editing/deletion and restricted-user checks.
- `tests/advance-customer-autocomplete.mts`, `tests/finance-ui-acceptance.mts`: existing entry interactions updated for the ledger page.

No backend, schema, financial formula, commercial rendering, OCR, private configuration or template changes. Release built from the last verified production ZIP with exactly three frontend source overlays. All backend files remain byte-identical.

## Permissions

Advances View and Customer Finance View continue to control the balance/ledger entry point. Reports View is required for the complete statement. Without it, authorized users can still view their advance history and global CAB, with an explicit permission message. The existing report backend continues to enforce Payments/Transactions/firm permissions before returning source details; no new endpoint or authorization bypass was introduced. Employee global exports remain unavailable; Super Admin retains existing PDF/XLSX exports. Missing mutation grants hide advance edit/delete/create controls.

## Executed verification

Exact candidate: `artifacts/releases/hostinger-customer-ledger-20261231/candidate`.

- `npm run typecheck`: PASS.
- `npm run build`: PASS; existing Rollup annotation/chunk-size warnings.
- `node --import tsx tests/advance-balances-acceptance.mts`: PASS, real API and compiled Chrome. Includes one signed CAB per customer, exact decimals, colors/negative-only note, immediate advance create/edit/delete, dedicated ledger without customer-view modal, deep links/refresh/Back/Forward, pinned statement despite injected report type, receipt reversal/dishonour, unpaid-bill exclusion and restricted API/UI behavior.
- `node --import tsx tests/advance-customer-autocomplete.mts`: PASS, real API/compiled browser, prefix search, keyboard/mouse, validation and safe customer reassignment from ledger history.
- `node --import tsx tests/phase3-corrections-ui.mts`: PASS, existing Reports independent section paging/sizes, short/empty sections, affected-filter resets, all-customer page 2 and complete authorized Excel export. Runs the candidate frontend through its isolated Vite test server.

All browser fixtures used generated isolated databases/private directories and cleaned up in finally blocks. No production synthetic records created. The full server suite and complete application browser suite were not rerun for this frontend-only change. The shared `finance-ui-acceptance.mts` helper was adjusted but not independently executed; the dedicated acceptance test executed the new edit/delete flow.

## Release and rollback

Release: `artifacts/releases/hostinger-customer-ledger-20261231/Union_Traders_Customer_Ledger_2026-12-31.zip`.

SHA-256: `cb190ddd68759f11526db3908a2c456543881df7bf70b14d1f02ec642e4f0f6f`.

Rollback: `artifacts/releases/hostinger-advance-balances-20261231/Union_Traders_Advance_Balances_2026-12-31.zip`.

Rollback SHA-256: `6bfd8b999e800ba873ae5b05dd393dc5fee800dcea6087f65f8a43d16c734669`.

Both uploaded archives reauthenticated. Preflight and immediate predeploy: current build/code manifest, backup checksums/private ZIP integrity and isolated-restore evidence PASS. 55 tables, 15 applied migrations, zero pending and unlocked. Existing private environment/key/encrypted connection, OCR selectors and 18 durable upload/Studio files unchanged. No manual migrations or private settings modified.

Evidence and managed deployment commands are under `artifacts/customer-ledger-deploy`.

Build `01a2ccfd-b6eb-7b60-9778-4e0b65ffb2a1` completed through Hostinger's supported managed Node 22 mechanism at 16:45:28 UTC / 21:45:28 Pakistan time. All 550 deployed release files and public index/CSS/JS hashes match. Live health returns HTTP 200; unauthenticated business, balance and calculation endpoints return 401. The live bundle includes dedicated ledger navigation, fixed-customer statement mode and Back to balances. No rollback required.

Runtime shows API startup and stdio-ready messages, plus the same two generic startup API-error entries observed in preceding releases; logs are not claimed error-free. No signed-in production browser session was available; authenticated workflows were tested against the real API in isolation.

Preflight, predeploy, postflight and final preservation show the same SQL SHA-256: `f2b704ea427e34e5ac9ab7fa6ec99553f7958a9d92b103799c6ef607cae244c2`. Private configuration, all 18 durable files, active templates, migration state and adapter remain preserved.
