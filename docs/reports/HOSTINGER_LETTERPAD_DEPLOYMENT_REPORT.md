# Letter-pad printing and Settings cleanup deployment

Date: 2026-12-28. Target: https://firms.mzpospro.com, account `u963318110`.

**PASS — deployed.** Hostinger Node 22 build
`01a2bd18-60cd-7147-94e4-6b59dd321c8c` completed at **14:40:44 UTC / 19:40:44 PKT**.

## Available behavior

Settings → Document templates → Configure firm → Bill/Invoice/Delivery Challan/
Quotation printing paper:

- Plain paper — full firm design (default).
- Preprinted letter pad — details only, with configurable top/bottom/side blank
  spaces in millimetres for physical portrait A4 stationery.

Save changes after choosing the document's mode. No production firm preferences
were changed automatically. Original and explicitly selected historical PDFs
retain their original bytes. Latest preview/download respects the firm's paper
preference. Returning to designed mode restores the preserved full-design output.
The duplicate Firms Settings tab/panel is removed; the main-sidebar Firms page
remains. The existing OCR format fix and 90/105-second deadlines are preserved.

## Scope and release

An isolated candidate was created from the exact preceding production ZIP. Only
these application sources were overlaid, followed by a complete candidate build:

- `src/pages/Settings.tsx`
- `src/components/PrintPaperControls.tsx`
- `server/src/routes/settings.routes.ts`
- `server/src/services/document-print.service.ts`
- `server/src/services/studio-render-worker.ts`
- `server/src/services/letterpad-print.service.ts`
- `server/src/services/letterpad-pdf.service.ts`
- `server/src/shared/letterpad.ts`

Corresponding compiled backend files and rebuilt frontend assets are included.
Package construction rejected any unrelated changed backend source/artifact.
Dependencies, adapter, OCR engine and migration files are unchanged. Unrelated
local firm-GST/NTN work is excluded, including its strict print-context changes.
The permanent `tests/letterpad-acceptance.mts` was extended to assert removal of
the Settings Firms tab and preservation of the sidebar entry; tests were staged
for verification but not added to the release ZIP.

Release: `artifacts/releases/hostinger-letterpad-20261228/Union_Traders_Letterpad_2026-12-28.zip`

SHA-256: `6a95c9dd3e528ea193128cb3e037c25e23051eb7a1778d0ba5be3a7d868a124f`.
Size: 3,640,281 bytes; files: 527. ZIP integrity, every manifest hash and server
upload SHA-256 were verified. The full candidate and exact package metadata are
retained locally for reproducibility.

## Verification performed

From the isolated candidate directory:

```powershell
npm run build
npm run typecheck
node --import tsx --test --test-concurrency=1 server/tests/letterpad.test.ts server/tests/print-preservation.test.ts
node --import tsx tests/letterpad-acceptance.mts
```

- Production build and frontend/backend typecheck: **PASS**. Existing Zod
  annotation and bundle-size warnings remain.
- Letter-pad and print-preservation regressions: **20 passed, 0 failed, 0 skipped**,
  135,597.6759 ms. Covers portrait geometry, bounded wrapped text, exact money,
  DC financial visibility, invalid margins, immutable snapshots/original PDFs,
  authorization, publication, concurrency, corruption and isolated recovery.
- Real API and compiled-frontend browser acceptance: **PASS** using a generated
  isolated local database/private directory, removed by test cleanup. Covers
  per-firm paper/margins save and reload, bill/invoice letter-pad output, exact
  totals, original/history byte preservation, authorization and firm isolation,
  and restoring full design. New navigation assertions passed. The synthetic
  screenshot was visually inspected and retained as
  `artifacts/letterpad-deploy/settings-acceptance.png`.
- Negative API probes emitted expected generic API errors; their asserted access
  denials passed. No application-wide full-server test run is claimed.

Deployment used supported Hostinger TUS upload and managed `start-build`, with
Node 22, Express, `server/hostinger.cjs`, npm and no remote build script. No manual
process replacement or configuration change was used.

Post-deployment:

- All **527** deployed files matched the release manifest.
- Public HTML/JS/CSS returned HTTP 200 and matched package hashes. The served
  JavaScript contains both paper choices and excludes the old Firm profiles /
  Open Firms panel text.
- `/api/v1/health`: HTTP 200, `ok`, installed true. Unauthenticated business
  access: HTTP 401.
- Runtime logs show API startup and private stdio OCR readiness. Two generic
  startup API-error entries were visible, as in earlier releases; causes are not
  established by those generic logs. Two API startup sequences were visible.
  No error-free runtime or absence-of-all-restarts claim is made.
- The **deployed Node 22.24.0 renderer** generated a valid 1,964-byte, one-page A4
  portrait PDF from a synthetic context. Context unchanged; no production
  environment or database loaded. It ran in an owned 0700 private temporary
  directory; no durable application files were created and the directory was
  removed. Existing worker memory/time limits were retained.
- An authenticated production-browser save/print was not performed because no
  user session was available. Real API/browser behavior was tested locally;
  production evidence comprises exact asset/code hashes, health, readiness and
  the deployed renderer check. No production settings or business records were
  created for acceptance.

## Preservation and rollback

Current production code, private configuration, backup integrity and restoration
evidence were rechecked before deployment. The database remained at **55 tables,
15 migrations, zero pending, unlocked**. No migration was added or run manually.

Before/immediate-after/final read-only database fingerprints were identical:
`2557f45596a5904397f582710d31948de0c84f110abfa7f0b0864440d1d879a7`.
The durable inventory of four files, Hostinger adapter, production.env,
APP_ENCRYPTION_KEY and database-config.enc were preserved. OCR remains stdio with
OPENCV_FOR_THREADS_NUM=1 and the existing OMP/OpenBLAS caps.

Rollback package:
`artifacts/releases/hostinger-ocr-light-header-20261228/Union_Traders_OCR_Light_Header_2026-12-28.zip`

SHA-256: `c0176b4818919fff050769c3d9ac9516bc2a1d1bc2e21221f5001a1646d29405`.
It was separately uploaded and its server hash verified. If rollback is necessary,
redeploy through the same managed build command with
`artifacts/letterpad-deploy/source-options-rollback.json`; preserve private files
and database. That code disables the new letter-pad selection while retaining
original PDFs and the OCR fix. No database reset or restore is required. Rollback
was not needed.

Evidence/scripts/manifests: `artifacts/letterpad-deploy/` and the release directory.
Physical paper alignment still needs printer calibration at actual size/100%.
