# Grand Total and Advance autocomplete deployment

31-12-2026. **DEPLOYED / VERIFIED** at https://firms.mzpospro.com, account u963318110.

Build `01a2ccdb-1855-7239-8b4b-8259f4ed08f2`, state completed. Node 22 / Express, existing server/hostinger.cjs adapter, supported Hostinger managed archive deployment. No manual restart, migration, configuration or firm preference changes.

## Active fixes

- Unnamed unsaved editor rows calculate numerical totals, including Rs. 0.00. Readable Check amounts / Calculating... text replaces the Grand Total fallback/status. Decimal validation, tax-override rules, save and preview description requirements remain intact.
- Add/Edit Advance customer field supports case-insensitive prefix autocomplete, keyboard/mouse selection and stable IDs. Typing a different name clears the old selection; a suggestion must be selected. Existing customer is retained when focused/Enter selected without typing. The main-page filter remains unchanged.

## Package and scope

Release `artifacts/releases/hostinger-editor-advance-20261231/Union_Traders_Editor_Advance_2026-12-31.zip`

SHA-256 `1758d3fdf33aaae2b5741105c4895ab1514fc4086337ac45878622b08aa8150e`; 3681743 bytes; 550 manifest files.

Rollback `artifacts/releases/hostinger-umer-layout-20261231/Union_Traders_Umer_Layout_2026-12-31.zip`

SHA-256 `9be598a2b5ca70b162f62692d02b26e3ea2b77ddbb0bee1a557111ccea7087f8`. Both archives uploaded/hash-verified. Rollback source options: artifacts/editor-advance-deploy/source-options-rollback.json; redeploy through the supported managed build mechanism if needed. No data/config restore required for code rollback.

Release created from the prior verified Umer-layout ZIP plus only:
- server/src/routes/transaction-workspace.routes.ts
- src/pages/DocumentEditor.tsx
- src/pages/Advances.tsx
- src/components/AutocompleteSelect.tsx

Required compiled artifacts included. Adapter, OCR, core financial services/formulas, document rendering/templates, package dependencies and migrations preserved. Unrelated dirty working-tree changes, tests, credentials and private/business data excluded.

## Executed validation

Exact candidate: artifacts/releases/hostinger-editor-advance-20261231/candidate.

- npm run typecheck: PASS.
- npm run build: PASS; existing annotation/chunk-size warnings.
- node --import tsx tests/editor-grand-total-acceptance.mts: PASS, exit 0. Real API and compiled Chrome: zero/unnamed rows; 100.25 + 18.05 = 118.30; numeric/rate/override validation; blank-description save/preview rejection; readable invalid-input fallback/recovery; no business records created. Generated isolated local DB/private directory cleaned up.
- node --import tsx tests/advance-customer-autocomplete.mts: PASS, exit 0. Real API and compiled Chrome: case-insensitive prefix matches, excludes substring-only matches, no results, keyboard/mouse, Enter/Escape, required suggestion selection, correct ID on add/edit, safe customer reassignment, unchanged amount. Synthetic advances existed only in the generated isolated local test DB, removed in cleanup.
- Uploaded release/rollback archive SHA checks: PASS. Every deployed manifest file and served index/CSS/JS hash verified.
- Live health: HTTP 200 / installed. Unauthenticated business and calculation endpoints: HTTP 401. Existing CSP/frame controls retained; served bundle contains the new autocomplete and total fallback.
- Seven pure deployed calculation-handler probes: PASS under remote Node 22. Zero/blank descriptions, exact 118.30 and invalid numeric/tax overrides. Strict persisted transaction schema still rejects blank descriptions. Probe imported the deployed route without starting a listener, backend bootstrap, migration, DB access or business write. This complements real authenticated API/browser testing in isolation; it is not a signed-in production browser test.
- Preflight, predeploy, postflight and final preservation: PASS.

No full server suite or new signed-in production browser acceptance run. Runtime shows API startup and stdio_ready plus the same two generic startup API-error entries observed in prior releases; health and scoped acceptance pass. Logs are not represented as error-free.

## Data and configuration preservation

55 InnoDB tables, 15 applied migrations, zero pending, lock zero. Existing verified backup SQL/private ZIP hashes, ZIP integrity and isolated restore PASS evidence rechecked; no backup overwritten. production.env, APP_ENCRYPTION_KEY, database-config.enc, OCR/thread selectors and all 18 durable upload/Studio files unchanged.

During preparation an independent live advance was created: counts increased by one in uts_advances, uts_finance_requests and uts_audit_events, with exactly one advance.created audit delta. Code/schema/private state remained verified. This was reviewed as ongoing live business activity; it was preserved, not reverted. The reviewed predeployment SQL hash became the preservation baseline. Evidence: data-drift-review.json.

SQL SHA before deployment, after deployment and after final probes is identical:
`d6c051ef96b6d3443240e6b781db45ec33d0826a7d6001cf0fddd546798ab2cd`.

All firm preferences, rows, original documents, financial records and audit history?including the newly created advance?retained. No production synthetic transaction or advance created by these checks.
