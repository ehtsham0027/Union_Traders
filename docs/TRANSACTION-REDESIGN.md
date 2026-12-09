# Transaction workspace implementation report — 2026-12-09

The subsequent [two-column editor delivery](EDITOR-REDESIGN.md) replaces main
creation/review/conversion modals with shared full-page editing. Its additive
migration and newer test coverage extend this report.

## 1. Preliminary audit and preserved functionality

Reviewed frontend routes/pages/components/styles, backend routes and services,
database migrations, API/security/business/architecture/testing documents and
existing acceptance tests before modifying business code. The existing canonical
transaction, financial arithmetic, numbering, conversion, authentication,
private-file and backup services were reusable and retained.

Preserved the approved login and navy/gold branding, secure first Super Admin
initialization, session/profile/password controls, firm settings and directory
management, service tax exemption, original private PDFs, saved commercial
snapshots, atomic numbering and linked deletion/restoration.

The audit identified separate document navigation, shallow relationship search,
document-oriented details, non-downloadable PDF actions, missing automatic master
registration and lost OCR failures as the principal gaps. Implementation followed
that order: storage/services, workspace/components, overview/search, then tests.

## 2. Implemented functionality

- One Transactions sidebar item with Transactions/Quotations/Purchase Orders tabs.
  Filter, sort, pagination and column state persist; previews keep workspace state.
- One transaction row uses the bill number with a separate stable TXN identifier.
  Related-reference search includes generated numbers, source quote/PO, firm,
  customer and item snapshots. Actions stay first and sticky.
- Manual creation, PO review and quotation conversion share canonical services.
  The editor includes lines, tax percentage/amount, per-firm tax defaults, review
  before confirmation and unsaved-change warnings. Services remain tax-free.
- New customer/catalogue registration occurs atomically with documents. A locked
  normalized identity prevents concurrent duplicates. Existing master fields and
  historical prices are not silently overwritten; type/unit/contact conflicts
  are reported. Firm prices and customer associations persist relationally.
- Details provide Overview, Documents and actual History. Document cards/chips
  open individual previews; selected documents download as a combined PDF.
  Document-only numbers/remarks stay independent from commercial transaction edits.
- Preview, print and download use the same actual PDF renderer, with firm identity,
  templates, headers/footers, signature labels, independent DC visibility and
  repeating headers across pages. Original POs are retrieved from retained files.
- Uploads create PO source records immediately. Checksums coordinate duplicate
  files; Uploaded/Processing/Review Required/Failed/Converted states, OCR attempts,
  review drafts and retries persist. PO grids have server paging/sort/date/status
  filtering. No OCR result posts without human confirmation.
- Independent quotations can attach/reconcile a new or saved PO during conversion.
  Original quote commercial data is preserved; repeat conversion is rejected.
- Dashboard, firm summaries, reports and search reflect transactions without
  adding the same commercial value again as invoice/challan value.

## 3. Modified files for this redesign

- `src/App.tsx`, `types.ts`, `data.ts`, `business.ts`, `ocr.ts`, `styles.css`.
- `src/components/Sidebar.tsx`, `Topbar.tsx`, `DataTable.tsx`, `RecordSelect.tsx`.
- `src/pages/Documents.tsx`, `PurchaseOrders.tsx`, `QuotationConversion.tsx`,
  `Dashboard.tsx`, `Reports.tsx`, `Settings.tsx`, `MasterData.tsx`.
- `server/src/app.ts`, `middleware/api-contract.ts`, `routes/business.routes.ts`,
  `routes/settings.routes.ts`, `services/transaction.service.ts`,
  `services/record-query.service.ts`, `services/summary.service.ts`,
  `services/installation.service.ts`.
- `server/package.json`, root lockfile, existing backend/browser tests,
  README/API/deployment/database/architecture/status documentation.

## 4. New files

- `src/pages/Transactions.tsx`.
- `src/components/DocumentPreview.tsx`, `TransactionDetails.tsx`.
- `server/src/routes/transaction-workspace.routes.ts`.
- `server/src/services/master-registration.service.ts`,
  `relational-master.service.ts`, `ocr-intake.service.ts`, `ocr-query.service.ts`,
  `pdf.service.ts`.
- `server/src/shared/ocr.ts` (shared normalization; frontend re-exports it).
- `server/migrations/202612090001_application_schema.cjs`.
- `server/scripts/build.mjs`, `server/tests/pdf-text.ts`, this report.

## 5. Schema and reset

The user explicitly requested no legacy support and authorized a fresh local
installation. An encrypted recovery snapshot was saved privately, then local
application tables, accounts, encrypted active connection configuration and active
uploads/mail/restore files were cleared. `.env` and unrelated workspace files were
preserved. The application starts at first-run setup.

One fresh-install baseline creates authentication/configuration, typed firm,
customer, catalogue, firm association/price and quotation tables; canonical
transactions/lines; explicit generated document relationships;
number reservations/settings; versions/idempotency; PO metadata/private-file
references, upload identities, OCR attempts/review state and audit history.
Financial columns use SQL DECIMAL and backend decimal arithmetic. Canonical
relationships target typed entities; the generic registry serves UI projections
and immutable JSON snapshots, without name-based relationship inference.

There is no legacy migration/backfill path and no business/account seed data.
Subsequent deployed schema changes must add versioned migrations rather than edit
this baseline. Old encrypted snapshots are recovery artifacts, not automatic
upgrade inputs to this schema.

## 6. Removed or replaced

- Expandable Documents sidebar and individual generated-document navigation.
- Old navigation aliases and unversioned `/api` compatibility mounts.
- Runtime repair/adoption and UUID conversion modules/old migration chain.
- Empty sample-state exports and obsolete converted-only PO table/modal.
- Separate HTML print engine and print-as-download behavior; all generated output
  now comes from PDFKit. Builds clear stale backend output before compilation.
- Duplicate backend total-calculation path; canonical decimal calculations remain
  authoritative. Existing user administration is preserved without new roles.

## 7. Verification

Final result: backend test command passed all six top-level tests (including the
database integration flows), real API browser acceptance passed, and frontend/
backend build passed. The browser suite additionally verifies pagination after
reload/tab switching, actual individual/combined PDF downloads, and zero page
overflow at 390/768/1440px. Intermediate failures were fixed and rerun.

- `npm test --workspace server`: isolated integration plus financial/PDF tests.
  Covers clean baseline down/up, empty installation, secure auth/recovery,
  document atomicity/rollback, concurrent numbering and master registration,
  per-item tax defaults, stale edits, private PDFs, duplicate PO identity,
  source conversion, permissions, independent number/remarks, history, related
  search, paging, encrypted restore, OCR failure/retry and unfinished review.
- `npm run test:ui`: real API/MySQL and Chrome, synthetic OCR only. Covers login,
  centralized navigation, manual pricing, linked edits/delete/restore, PO review,
  quote conversion, actual PDF attachment downloads and combined selected output,
  history, tab filters, refresh, employee restrictions and local recovery.
- Browser layout checks and synthetic screenshots at 390, 768 and 1440px.
  Three firm PDF outputs are written under ignored `.tmp/acceptance`.
- `npm run build`: frontend TypeScript/Vite and clean backend TypeScript build.
  Generated outputs are reproducible from the current source.

## 8. Limits and environment checks

Current deployment target is localhost. Public SMTP, cPanel runtime, HTTPS,
private-directory hosting permissions and a physical printer were not tested in
this local run. Existing live OCR configuration was preserved; automated
acceptance uses synthetic responses so real PDFs are not repeatedly submitted.
PDF typography uses the renderer's supported built-in fonts; uploaded WebP logos
are normalized to PNG in the browser for printable output.

No inventory, stock, warehouse, payment ledger, partial-delivery or additional
approval/role hierarchy was added.

## 9. Installation

Run `npm install` and `npm run dev`, then open http://localhost:5173. Select an
empty local database in the installer and use INSTALLATION_SECRET from the
preserved server/.env. Blank database passwords are allowed. Initialize the
first Super Admin; no default credentials exist. Add real firms/master data or
start a transaction with automatic customer/catalogue registration.

See server/README.md for encrypted backup/verify/restore commands. Do not apply
the fresh baseline over an obsolete populated schema.

## 10. Future hosting

Migration is deferred at the user's request. When requested: build both
workspaces, choose a supported Node runtime, keep private data/.env outside the
public root, configure HTTPS APP_URL/SMTP, use server/app.cjs and optionally
SERVE_FRONTEND=true, then verify runtime, OCR, PDF output and backup restoration
on the actual host. The local mailbox is disabled in production.
