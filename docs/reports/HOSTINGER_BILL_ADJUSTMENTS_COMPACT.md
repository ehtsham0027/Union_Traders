# Compact bill adjustment modal - 31-12-2026

Removed the requested Saving records explanation. Settlement date, Payment method and Remarks now share one desktop row; Remarks receives the remaining width. Cheque mode adds cheque details to the same row on wide screens. The long implementation-oriented table caption is replaced by Bills (PKR). Header/body/footer padding and form/table gaps are reduced. Narrow mobile fields stack and the existing table scrolls within its container.

Changed application files: src/components/BillAdjustments.tsx and src/styles.css only. Permanent browser assertions updated in tests/advance-balances-acceptance.mts for removed text, three-field and cheque alignment, remaining-width Remarks and compact gap before the table. No calculations, receipt behavior, permissions or backend files changed.

## Executed checks

- npm run typecheck: PASS, frontend/server.
- npx vite build: PASS, existing Zod annotation and large-chunk warnings remain.
- node --import tsx tests/advance-balances-acceptance.mts: PASS, isolated real API + compiled browser, including layout checks, commission validation, save/reversal, separate CAB/OBB, existing edit/delete actions and restricted users.
- Desktop/mobile screenshots visually inspected at candidate/artifacts/bill-adjustments-compact/.
- Package manifest/integrity and explicit assertion that every backend file is byte-identical to prior live package: PASS.
- No full server suite rerun for this presentation-only correction. No signed-in production session is available. Browser mutations used only generated isolated local database/private directories; cleanup completed.

## Release

Package: artifacts/releases/hostinger-bill-adjustments-compact-20261231/Union_Traders_Bill_Adjustments_Compact_2026-12-31.zip

SHA-256: e9e56ee55db20610e0d86c5f9f3e351c6e15e2d3459d9951ac5d1952d20aa3f4

559 files. Only the two stated application sources and rebuilt frontend assets differ. Backend, dependency locks, financial calculations, templates, OCR and Hostinger adapter are byte-identical. No migrations or production configuration changes.

Rollback: artifacts/releases/hostinger-bill-adjustments-20261231/Union_Traders_Bill_Adjustments_2026-12-31.zip

Rollback SHA-256: aeee957881ff65d401b7c4df370c5a772cc6310710bc3f77211e069d8e64dedf

Release/rollback uploaded through supported Hostinger TUS uploads; their remote hashes independently verified through SSH. Evidence: artifacts/bill-adjustments-compact-deploy/.

## Production result: PASS

Managed Node 22 / Express build **01a2cd62-0421-7208-b7c0-ed2e3ba4e876** completed 31-12-2026 at **23:35:01 Pakistan time** (18:35:01 UTC).

All 559 deployed files match the release manifest. Live HTML/JS/CSS hash checks and removed-explanation/short-caption bundle assertions passed. Health HTTP 200, installed true; unauthenticated business/calculation/balances/adjustment-list/adjustment-save routes remain 401. Existing security headers retained.

Predeploy/final database SQL SHA-256: c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7. Adapter/durable inventory hashes match; private environment/key/encrypted database configuration checks passed. 55 tables, 15 applied migrations, zero pending migrations and 18 durable files retained; verified backup and stdio OCR settings intact. No production business mutations or manual migrations performed.

Runtime shows API start and stdio_ready, the same two generic startup API errors seen before this frontend correction, and a subsequent API/stdio startup. Logs are not error-free; health and final preservation passed. No rollback needed. Authenticated production visual acceptance was not performed; isolated real-API browser screenshots and functionality were verified.
