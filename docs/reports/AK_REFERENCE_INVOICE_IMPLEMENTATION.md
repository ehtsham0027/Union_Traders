# A.K. reference-inspired Invoice ? implementation

Date: 2026-12-30. Status: implemented locally and activated live.

## Scope

The user requested the uploaded INV-000040 invoice style using only existing supported fields. Applied to A.K.'s **Invoice**, consistent with the preceding plan. Bill preprinted-letter-pad mode, DC, Quotation and other firms remain unchanged.

The template is monochrome portrait A4 with firm details and Invoice metadata, side-by-side Seller/Buyer sections separated by rules, supported item columns and a right-hand summary immediately following actual rows. Flow layout supports wrapping and continuation pages without a fixed empty table area. No FBR, QR, HS code, discount, cashier, payment status, payment method, paid amount or balance-due fields were added. Buyer address/NTN are omitted because the current core print context does not expose them. Optional firm NTN, address, contact details and PO values use existing bindings and disappear when absent; no reference-document identity or financial values are hard-coded.

## Files

- `server/src/services/ak-invoice-design.service.ts`: deterministic, schema-validated existing V1 Studio flow template.
- `server/scripts/install-ak-invoice.ts`: passive JSON export by default; explicit `--apply` publishes and assigns only the uniquely name-matched A.K. Invoice through DocumentStudioLibrary. Backs up previous assignment and preserves firm settings.
- `server/tests/ak-invoice-design.test.ts`: three permanent layout/Decimal/optional-field/pagination regressions.
- `tests/ak-invoice-acceptance.mts`: isolated generated-database real API test for publication, assignment, previews, saved invoices, old PDF preservation, other-firm isolation and existing Bill letter-pad preferences.

No renderer, API, financial formula, schema or production application source change was required. Unrelated existing working-tree changes were not deployed.

## Activation

- Local firm `FIR-000003`, template `43efc3e3-cf6c-4e70-ad83-1472c3da28ed`, published version `249d165b-9895-4843-aed7-98d9cafdc3c7`.
- Live firm `FIR-000001` / M/S A.K. Associates, template `ce9bbd40-6402-492e-b4d7-91b826b5aafb`, published version `6697cc5b-6333-4f1a-94aa-b249725831ff`.
- Template: A.K. Monochrome Sales Invoice.
- Layout SHA-256: `a74adb33b9198b757476fc7bb0600a1953809a83ff2bf1d81db967ebbb140aef`.
- Live assignment activated `2026-12-30T07:11:37.131Z`.
- Existing managed build `01a2bd7c-5a65-7a08-9f90-9b420ac4d251` remains unchanged. No deployment, restart or migration.
- Private recovery state: `/home/u963318110/uts-ak-invoice-kd1eYR/state.json`. The previous Invoice assignment was absent (legacy); an audited rollback is available via `install.mjs rollback`, restoring legacy assignment semantics and retaining all published versions. Do not delete template versions or reset data.

The production operator verified the exact deployed 527-file release manifest, target name/ID, existing backup integrity and prior isolated restore evidence, 55 tables, 15 applied migrations, unlocked and zero pending migrations. The library rechecked authorization and ownership and ran its normal short, 100-row and tall-row publication renders. Activation is invoice-specific and revision-checked.

A post-activation preservation comparison initially reported a false difference because MySQL Date objects were compared with timestamps deserialized from the private JSON checkpoint. The operator checker was corrected to compare canonical serialized complete rows; no fields or timestamp values were excluded. Verification then passed. No rendering/application workaround or assertion relaxation was used.

## Executed checks

- `node --import tsx --test server/tests/ak-invoice-design.test.ts`: 3 passed, 0 failed (standalone).
- `node --import tsx tests/ak-invoice-acceptance.mts`: exit 0. Generated isolated database and private directory cleaned up. Original PDF bytes, saved print snapshots, other firm and non-Invoice assignment/settings preservation verified.
- `node --import tsx --test server/tests/ak-invoice-design.test.ts server/tests/studio-renderer.test.ts server/tests/letterpad.test.ts`: 15 passed, 0 failed; 73,986 ms. Includes 1,000 rows, wrapped/tall rows, page and queue budgets, DC visibility, letter-pad margins and exact large decimals.
- `npm run typecheck`: exit 0, repeated after installer changes.
- `npm run build`: exit 0. Existing Rollup annotation/chunk-size warnings only. Built working-tree artifacts were not uploaded to production.
- Local explicit installer from `server/`: exit 0. The initial root-directory attempt could not find the server-relative private configuration and made no database changes; normal server working directory was used successfully.
- Live normal assignment/render path: synthetic unsaved Invoice, portrait A4, Seller/Buyer, number and exact 97,392.40 subtotal + 17,530.63 tax = 114,923.03 total verified. No production transaction/number was saved or reserved.
- Actual local synthetic and deployed synthetic PDFs rendered to PNG and visually inspected.
- Live health: HTTP 200, status ok.

All 50 non-template/audit tables have unchanged full row fingerprints, including firm settings, financial data, business masters, commercial documents, print heads/snapshots and artifacts. Only template, template-version, template-request, Invoice assignment and audit tables changed. Other template assignments, existing durable files, private environment and encrypted database configuration are unchanged.

## Preview and limitations

- `artifacts/ak-invoice/live-ak-invoice-preview.pdf`: actual deployed renderer, synthetic buyer and invoice data, real A.K. firm identity.
- `artifacts/ak-invoice/reference-preview.pdf` and `multipage-preview.pdf`: synthetic local layout verification.
- `artifacts/ak-invoice/template.json`: reproducible passive template.
- A new A.K. transaction's **Invoice** preview uses this template. Previously saved invoices retain their pinned layouts and original PDFs. No automatic historical reapplication was performed.
- No authenticated production browser session was available. Live verification used the actual assigned-template rendering service; UI/API behavior was exercised against an isolated generated database. Full server suite was not run for this passive template addition; focused renderer, letter-pad and real-API regressions above were executed.


## Tax Rate follow-up ? 2026-12-30

Added a separate Tax Rate column bound to `items[].taxRate` using the existing percent formatter; renamed the existing tax column Tax Amount and adjusted column widths. Unknown rates remain blank; zero prints 0% and fractional values retain their precision. No rate is derived from amounts and no totals are recalculated.

- Live published version: `8e7cb253-d56e-4409-9efb-f366a4bd9b74` (same template ID, new immutable version).
- Layout hash: `1105d2f24a45a51f67aa78cd8a0ce6b71213d9683bea3241d9baad5923e81487`.
- Local template updated through an explicit reviewed expected-draft hash; original published versions retained.
- `node --import tsx --test server/tests/ak-invoice-design.test.ts`: 4 passed, 0 failed, including null/zero/fractional rates and unchanged monetary values.
- `node --import tsx tests/ak-invoice-acceptance.mts`: exit 0; real API rate-bearing preview displays 18% and exact 141.61, previous preservation checks remain passing.
- `npm run typecheck` and `npm run server:build`: exit 0.
- Existing library publication short/multipage/tall renders passed. Actual live synthetic preview shows 18%, tax 17,530.63 and total 114,923.03; downloaded PDF rendered and visually inspected.
- Exact production source manifest, non-template table fingerprints, other assignments, private configuration and durable files preserved. No application deployment, restart or migration.
- Updated sample: `artifacts/ak-invoice/live-ak-invoice-tax-rate.pdf`.
- Private template rollback checkpoint and operator: `/home/u963318110/uts-ak-invoice-b0JkWq`; rollback restores the previous Invoice version through the existing audited library.
