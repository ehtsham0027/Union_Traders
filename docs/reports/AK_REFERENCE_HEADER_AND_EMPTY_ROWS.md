# A.K. reference header and fifteen-row commercial tables

Date: 2026-12-31. Subsequently deployed and activated. See HOSTINGER_FIRM_TABLE_ROWS_DEPLOYMENT.md for final live firm-specific row counts/heights; the chronology below records the earlier local stage.

## Behavior

A.K. Bill/Invoice normal output now offers `reference-v1` under Settings > Document templates. The title is **BILL** or **SALE INVOICE** on the first full-width row. Number and DD-MM-YYYY date share the second row, followed by a rule, side-by-side Seller/Buyer boxes, and the document's existing table. Bills remain itemized; Invoices summarize the linked Bill by stored tax rate. Cash, deductions, financial formulas, precision and number allocation are unchanged.

Plain-paper copies print the top firm header. Preprinted copies omit only that top header; the Seller box still prints the firm details, as explicitly requested. Optional address, phone, email, NTN and GST use retained context values only. Buyer currently has retained customer name and PO reference/date; unavailable buyer address/NTN is not invented. No FBR/QR, HS code, cashier, discount, paid/balance/payment-status fields are fabricated.

The local A.K. settings were configured using `server/scripts/configure-ak-reference.ts --apply` from `server/`; only its Bill/Invoice `documentLayout` preferences changed. Existing paper modes/margins, other firms, DC/quotation preferences, template assignments and original/exact print history are preserved. Restricted settings backup is under `artifacts/ak-reference-implementation/settings-before-*.json`. The script defaults to read-only without `--apply`.

All bordered/reference normal Bill, Invoice and Delivery Challan tables now have a **minimum of 15 item slots**. Real rows are counted first; missing slots are fully bordered blank cells, with no serial number, quantity, zero amount or fabricated record. Totals follow the blank slots. More than 15 actual rows remain complete and paginate normally. Invoice slots count actual tax-summary rows, not underlying item count. Wrapped/tall rows retain their measured heights. Blank slots are 16 pt high to keep the requested writing space compact. This is a minimum per document, not fifteen extra rows per continuation page. Uploaded PDFs and immutable original/history artifacts are not redrawn.

The earlier requested removal of the 65 mm top-margin limit is retained locally, with the physical A4 geometry check. Excessive margins/long headers still fail safely when no content can fit.

## Files

- `server/src/shared/commercial-grid.ts`: optional reference header style, default preserves bordered layout.
- `server/src/services/commercial-grid-print.service.ts`: opted-in reference rendering and layout metadata.
- `server/src/services/commercial-grid-pdf.service.ts`: measured two-row reference header, Seller/Buyer boxes, paper-specific top header, fifteen-slot padding.
- `server/src/services/document-print.service.ts`: returns actual selected layout metadata.
- `server/src/routes/settings.routes.ts`: validates the new preference.
- `src/components/PrintPaperControls.tsx`: reference format selection and accurate preprinted help.
- `src/pages/DocumentEditor.tsx`: recognizes reference preview and explains paper mode.
- `server/scripts/configure-ak-reference.ts`: audited, A.K.-only settings configuration and backup.
- `server/tests/ak-reference-header.test.ts`: layout, table, two paper modes, coordinates, tall content, bounds and immutability coverage.
- `server/tests/commercial-empty-rows.test.ts`: rectangle counts prove every slot has every column bordered; one/three/fifteen/seventeen real rows covered.
- `tests/commercial-grid-acceptance.mts`: isolated API/browser coverage for reference formats, originals, settings, preview titles, 80 mm margins and other-firm isolation.

No database schema or migration. No real transaction/receipt was created. Synthetic tests use generated isolated databases, removed in cleanup. Local sample rendering reads only A.K. firm identity; customer/items/numbers are synthetic.

## Executed checks

- `npm run typecheck`: passed.
- `npm run build`: passed after the empty-row change; existing annotation and chunk-size warnings remain.
- `node --import tsx --test server/tests/ak-reference-header.test.ts server/tests/commercial-grid.test.ts server/tests/letterpad.test.ts`: 11 passed before the fifteen-row addition.
- `node --import tsx --test server/tests/print-preservation.test.ts`: 18 passed, zero failed, 124758 ms.
- `node --import tsx tests/commercial-grid-acceptance.mts`: passed with the reference feature before padding; real API plus compiled Chrome UI verified both paper modes, titles/tables, Seller identity, original bytes, no snapshot/number changes, other firms unchanged and restricted access denied. Settings saved/reloaded with an 80 mm top margin.
- After padding: `node --import tsx --test server/tests/commercial-empty-rows.test.ts server/tests/ak-reference-header.test.ts server/tests/commercial-grid.test.ts`: nine passed and one new test assertion failed because searching for the substring `0.00` also matched legitimate `10.00`. Corrected the assertion to detect a standalone zero amount; no implementation/assertion weakening.
- Corrected `node --import tsx --test server/tests/commercial-empty-rows.test.ts`: two passed, zero failed, 26729 ms. Rectangle counts verify all fifteen rows and each column, with no added values or mutation. Other nine checks in the combined run passed.
- Local generated Bill/Invoice plain/preprinted PDFs and bordered DC sample rendered to PNG and visually inspected. All four A.K. short samples occupy one A4 portrait page and place totals below the blank rows.
- Final `node --import tsx tests/commercial-grid-acceptance.mts` rerun after padding: exit 0. Existing all-firm API checks, date entry, original/history bytes, restricted-user checks and full reference-format browser acceptance all passed with the final fifteen-row implementation.

Samples: `artifacts/ak-reference-implementation/ak-{bills,invoices}-{plain,preprinted}.pdf`; generic fifteen-row samples: `artifacts/empty-document-rows/`. No full server suite or production acceptance was run. No deployment, restart, production settings change or production database operation was performed in this task.
