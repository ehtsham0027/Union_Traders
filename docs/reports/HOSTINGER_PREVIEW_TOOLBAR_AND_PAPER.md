# Preview toolbar and three-firm Bill paper setting

Deployed: 2026-12-28T16:29:53Z; build `01a2bd7c-5a65-7a08-9f90-9b420ac4d251`; firms.mzpospro.com, u963318110, managed Node 22/Express.

## Findings and corrections

Read-only production inspection found that only Four Star had saved preprinted settings; A.K. and Umer had no saved Bill paper preference, so defaulted to designed. The user's screenshot was an A.K. Bill. No rendering override was introduced. The user explicitly selected preprinted Bills for all three firms.

- Moved Bill/Invoice/Delivery Challan buttons into the modal header with an optional reusable `headerActions` slot.
- Preview subtitle identifies the actual selected firm and returned paper mode.
- Scoped responsive CSS keeps the buttons in the header, with wrapping on narrow screens.
- Set only `templates.bills.printMedium=preprinted` for A.K. and Umer. Four Star was already correct and received no redundant update. All other firm preferences, custom margins, document paper choices and numbering remain unchanged.
- Applied both settings atomically with existing `settings.updated` system auditing and private before-state `/home/u963318110/uts-bill-paper-arqfIo/settings-before.json` (0700 directory, 0600 file). No user identity impersonation or session creation.

Changed application files: `src/components/Modal.tsx`, `src/pages/DocumentEditor.tsx`, `src/pages/DocumentEditor.css`. Permanent regressions: `tests/document-preview-layout.mts`, `tests/letterpad-acceptance.mts`.

## Executed tests

Isolated candidate built from the exact previous production ZIP, with only the three scoped frontend files overlaid:

- `npm run typecheck`: exit 0.
- `npm run build`: exit 0; existing annotation and large-chunk warnings.
- `node --import tsx tests/document-preview-layout.mts`: exit 0; real Chrome at 1366?768, 1920?1080, 1024?568 and 390?844; buttons in header, absent from body, no outer vertical scrollbar, Escape/focus trap preserved. Desktop frame starts at 88px after animation.
- `node --import tsx tests/letterpad-acceptance.mts`: exit 0, generated isolated database cleaned up. Real API and browser: paper save/reload, selected-firm labeling, header buttons, cross-tab refresh, automatic/manual/sibling tentative numbers, exact decimals, original/history byte preservation, firm authorization and all-three-firm Bill paper settings. Non-Bill settings unchanged.
- Live synthetic unsaved previews before and after deployment: all three returned preprinted; branding omitted, tentative number visible, exact total 120.25 retained, no business records saved.
- Exact 527-file deployed manifest verification, public hashed HTML/JS/CSS and health 200; unauthenticated business endpoint 401. Served bundle includes header action markup.
- 55 tables, 15 applied migrations, zero pending. All table counts unchanged except two authorized settings audit events (57?59). Schema, seven durable files, private environment, encryption configuration, backend and Hostinger adapter preserved. OCR remains stdio. Existing backup SQL/ZIP verification and isolated restore evidence passed.
- Runtime shows API listening and stdio ready; two generic API startup error entries and two managed startup sequences, as observed with prior deployments. No claim that runtime logs are error-free.

## Package and recovery

Release `artifacts/releases/hostinger-preview-toolbar-20261228/Union_Traders_Preview_Toolbar_2026-12-28.zip`; SHA-256 `23d90a47d87ace5525a6aad4a162748aea64b81fc20572b1a32cfd0e95a01e2b`.

Code rollback `artifacts/releases/hostinger-preview-layout-20261228/Union_Traders_Preview_Layout_2026-12-28.zip`; SHA-256 `d89218ae9068e74217c487c2ec3a8de70d93703a358da146443e8579d99f474d`. Both uploaded archives remotely hash-verified. Existing supported managed archive deployment used, no manual restart or migration. Rollback not needed; code rollback should retain the user's newly authorized Bill preferences.

## Limits

No authenticated production browser session was available. Actual candidate UI was browser-tested with isolated synthetic data; live assets were hash-verified and actual deployed rendering services tested with synthetic unsaved data. No production OCR or saved business transactions were created. Existing Invoice, Delivery Challan and Quotation paper preferences remain independent.

Evidence: `artifacts/preview-toolbar-paper/` and the release manifest beside the ZIP.
