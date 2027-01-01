# Preview number and saved paper-mode correction

Date: 2026-12-28. **PASS — implemented, tested and deployed** to
https://firms.mzpospro.com.

Managed Node 22 build: `01a2bd45-9803-72d9-8fcb-a4d38586e698`.
Completed: **15:30:05 UTC / 20:30:05 PKT**.

## Findings and corrections

The editor preview route used `Assigned on saving` whenever no explicit number
override was supplied, although the editor displayed a tentative number. It also
applied a bill override to Invoice/DC preview tabs. The route now accepts a bounded
preview-only `previewNumber`, uses the displayed primary number, and otherwise
reads the next tentative number through the existing authorized defaults service.
Invoice/DC use their own sequences. No allocation/reservation/sequence update is
performed. Saved document previews continue to inherit saved numbers.

Read-only live inspection confirmed Four Star's Bill/Invoice/DC paper settings
were already `preprinted`; A.K. and Umer were `designed`. The old GUI retained an
existing PDF Blob when settings changed outside the editor. A real browser test
against the old compiled frontend reproduced this: after a successful paper
setting change, the focus-triggered preview response never occurred and the
regression timed out at 30 seconds. The same test passed with the corrected GUI.

The editor and saved-document viewer now refresh on window focus, visible-tab
return and successful business-change notifications. Opening the full editor
preview explicitly refreshes it. The editor sends the primary on-screen number
only to its matching preview kind, retains manual number entry and labels the
returned PDF as letter-pad or full-design output. The backend returns
`X-Print-Medium` from the actual selected renderer. Preview remains non-cacheable.

This does not change original/exact-history PDF behavior: those requests retain
their original bytes. Document Studio template-authoring previews still preview
the selected artwork, independently of physical paper output preferences.

Changed application sources:

- `src/pages/DocumentEditor.tsx`
- `src/components/DocumentPreview.tsx`
- `server/src/routes/transaction-workspace.routes.ts`
- `server/src/services/document-print.service.ts`

Permanent regressions extend `tests/letterpad-acceptance.mts`.

## Verification

The isolated candidate came from the exact preceding production ZIP with only
the four above sources overlaid. Unrelated local firm-tax changes were excluded.

Executed from the candidate directory:

```powershell
npm run build
npm run typecheck
node --import tsx tests/pdf-preview-policy.mts
node --import tsx tests/letterpad-acceptance.mts
node --import tsx --test --test-concurrency=1 server/tests/letterpad.test.ts server/tests/print-preservation.test.ts
```

- Full frontend/backend production build and typecheck: **PASS**. Existing Vite
  dependency annotation and bundle-size warnings remain.
- PDF policy/real Chrome regression: **PASS**; the prior Blob-frame CSP fix remains.
- Extended real-API and compiled-frontend browser acceptance: **PASS**. Checks
  automatic, explicit and manually overridden numbers, independent Invoice/DC
  numbers, excessive-number-length rejection, unchanged allocation/sequence
  rows, correct print-medium header, preserved original/history PDFs, firm
  isolation, access control, Settings save/reload, refreshing an open editor after
  an external settings update, reopening preview and exact typed number in PDF.
  All records and destructive actions used a generated isolated local database
  and private directory, removed by test cleanup.
- Printing and immutable-history regression: **20/20 PASS**, zero skips,
  118,818.1851 ms. Includes publication, concurrency, corruption, recovery,
  permissions, original bytes, letter-pad geometry and exact monetary values.
- Root command
  `node --import tsx --test server/tests/ocr-timeout.test.ts server/tests/ocr-transport.test.ts`:
  **5/5 PASS**, zero skips. An earlier attempt in the candidate could not find
  those tests because deployment packages exclude them; the root execution above
  was run successfully instead.
- Scoped `git diff --check`: **PASS**.

No full application-wide server suite is claimed. Expected API-error logs from
deliberate validation/authorization probes are not test failures.

## Deployment and production acceptance

Release:
`artifacts/releases/hostinger-preview-details-20261228/Union_Traders_Preview_Details_2026-12-28.zip`

SHA-256: `7cc4e7d310513205e1175cd21107064bcbe7e4459e98be8aa9375f52bdc581b0`.
Size: 3,642,036 bytes; 527 files. Manifest, ZIP integrity and server upload hash
passed. Supported Hostinger archive upload and managed `start-build` were used
with the existing Node 22/Express/adapter settings. No manual migrations,
configuration changes or database reset were performed.

All 527 deployed files match the manifest. Public HTML/JS/CSS hashes match the
release, health is HTTP 200 (`ok`, installed true), and unauthenticated business
access remains 401. Runtime logs confirm API startup and stdio readiness. Two
generic startup API errors and two startup sequences were visible; no claim of
error-free logs or absence of all restarts is made.

The deployed preview service was invoked with synthetic unsaved values, the
existing authorized Super Admin actor, actual saved paper preferences and the
existing next-number reader. It passed for all three firms:

| Firm | Actual Bill paper mode | Result |
| --- | --- | --- |
| M/S A.K. Associates | designed | Next number visible, assigned full design |
| Umer Traders & General Order Suppliers | designed | Next number visible, assigned full design |
| M/S Four Star and Company | preprinted | Next number visible, branding omitted, exact 120.25 synthetic total |

No production business record or number was saved by these checks. No authorized
production-browser session was available; authenticated GUI behavior was tested
locally against the real API. Production checks used the deployed services plus
public health/assets and read-only preservation checks.

Before/after/final normalized database fingerprints match:
`79a6d339a78ce6124da89c236747f48f9ffc57540bc4a01a9048ce7b9aa30393`.
All templates, assignments, paper settings, financial records and history are
unchanged. The seven durable upload/Studio files, private environment, encryption
key, encrypted database config and adapter were preserved. Schema remains 55
tables / 15 applied migrations, zero pending, unlocked. OCR stays stdio with the
existing thread limits and 90/105-second deadlines. Backup checksums, private ZIP
integrity and prior isolated-restore PASS evidence were rechecked successfully.

## Rollback and evidence

Complete rollback ZIP:
`artifacts/releases/hostinger-pdf-preview-20261228/Union_Traders_PDF_Preview_Fix_2026-12-28.zip`

SHA-256: `921130960a9271abba441ea699936e233575df32b1d5ab1c8d20b6722132a652`.
Separately uploaded and server hash verified. If needed, use the same managed
build command with `artifacts/preview-details-fix/source-options-rollback.json`,
preserving database/private files. It retains the prior CSP correction, templates
and letter-pad support but restores the earlier number/refresh behavior. Rollback
was not needed.

Evidence and commands/scripts: `artifacts/preview-details-fix/`. Its
`before-browser.log` records the old-frontend failure; `acceptance.log` records
the final passing API/browser run. Preserve unsaved entries before refreshing
the page to load the new frontend.
