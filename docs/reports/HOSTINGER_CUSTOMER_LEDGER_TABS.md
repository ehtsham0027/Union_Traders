# Compact customer ledger tabs — 31-12-2026

The customer ledger now uses Ledger, Advances, Receipts, Bills & Adjustments, and Overview tabs, showing one category at a time. The final signed balance occupies a compact 280px card, without repeating the customer name. Back to balances and Add advance share an aligned header action group. Dates and export/refresh actions use a compact responsive toolbar.

The empty space came from using `.settings-content`, whose global minimum height is 520px. Ledger cards, filters and section headings now use scoped classes without that minimum. Existing standalone Reports styling is preserved.

Application files changed: `src/pages/Advances.tsx`, `src/components/FinancialReports.tsx`, `src/styles.css`. FinancialReports shares the existing authorized section renderer between layouts; no backend, formulas, permissions, schema, templates, document rendering or OCR changes. The complete statement remains the authorized PDF/XLSX export source. Tabs support arrow/Home/End keyboard navigation. Advances retain existing editing/deletion and immediate balance refresh. Positive green/plus and negative red/minus with negative-only muted text are unchanged.

## Verification

Exact candidate: `artifacts/releases/hostinger-customer-ledger-tabs-20261231/candidate`.

- `npm run typecheck`: PASS.
- `npm run build`: PASS; existing Rollup annotation/chunk-size warnings.
- `npx vite build`: PASS after the mobile sizing correction.
- `node --import tsx tests/advance-balances-acceptance.mts`: PASS after correction. Permanent assertions cover tabs, compact card bounds, aligned header actions, absence of Settings panels, keyboard navigation, mobile document width, only selected sections present, navigation/deep links, financial precision, immediate advance CRUD, receipts/reversals/dishonour and restricted access.
- `node --import tsx tests/advance-customer-autocomplete.mts`: PASS with the new Advances tab interaction.
- `node --import tsx tests/phase3-corrections-ui.mts`: PASS; normal Reports independent pagination, empty/short sections, filter resets, all-customer paging and complete authorized Excel export preserved.

Final desktop (1440px) and mobile (390px) screenshots were inspected under candidate `artifacts/customer-ledger-tabs`. The card is compact, header buttons align, mobile refresh/PDF/Excel share one row, the sidebar is hidden at the mobile breakpoint, and table/tab scrolling stays inside its container. The complete balance/API/browser acceptance passed again against the final CSS build.

Initial mobile acceptance failed on horizontal overflow. Diagnostics identified the new grid's intrinsic minimum track width; corrected with `minmax(0, 1fr)` and bounded children. The rejected ZIP is retained locally as `rejected-mobile-overflow.zip` and was never deployed. Subsequent screenshots wait for the existing sidebar/margin responsive transitions to settle and dismiss synthetic toasts; the overflow assertion remains intact. Synthetic records use isolated generated local databases/private directories, cleaned up after tests. No full server/application suite rerun for this frontend-only change.

## Packages

Release: `artifacts/releases/hostinger-customer-ledger-tabs-20261231/Union_Traders_Customer_Ledger_Tabs_2026-12-31.zip`.

SHA-256: `70b129a0b1a6ae788662585d830b4519e648c94af83ba3d17fb41c2f18994433`.

Rollback: `artifacts/releases/hostinger-customer-ledger-20261231/Union_Traders_Customer_Ledger_2026-12-31.zip`.

Rollback SHA-256: `cb190ddd68759f11526db3908a2c456543881df7bf70b14d1f02ec642e4f0f6f`.

Both uploaded archives reauthenticated. Package assembled from the verified current release plus exactly three frontend source overlays and compiled frontend assets; all backend and unrelated files remain byte-identical. Production preflight verified 55 tables, 15 applied migrations, zero pending/unlocked, existing backup SQL/private ZIP integrity and prior isolated-restore evidence. Private configuration, adapter, OCR settings, templates and 18 durable files are protected. No manual migrations or production synthetic writes authorized or performed.

Operational evidence is under `artifacts/customer-ledger-tabs-deploy`; final managed deployment results are recorded below.

## Production result

PASS: build `01a2cd0b-69b7-76cc-adeb-487e7d342a11` completed via Hostinger's managed Node 22 deployment at 17:00:29 UTC / 22:00:29 Pakistan time. All 550 deployed manifest files and public index/CSS/JS hashes match. Live health HTTP 200; unauthenticated balances/business/calculation APIs HTTP 401. Live bundle contains the tabbed ledger and compact layout classes. Rollback was not required.

Preflight, predeploy, postflight and final preservation SQL hashes match: `f2b704ea427e34e5ac9ab7fa6ec99553f7958a9d92b103799c6ef607cae244c2`. Private configuration, durable inventory, adapter and migration state remain unchanged. Runtime shows API/stdio startup plus the same two generic startup API-error entries seen in preceding releases; logs are not represented as error-free. Authenticated workflows were verified in isolation, not through a signed-in production browser session.
