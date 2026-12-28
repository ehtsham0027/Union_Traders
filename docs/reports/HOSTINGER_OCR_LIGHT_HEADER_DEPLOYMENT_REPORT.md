# OCR light-header PO deployment

Date: 2026-12-28. Target: https://firms.mzpospro.com, account `u963318110`.

**PASS — deployed.** Hostinger managed Node 22 build
`01a2bd08-8b84-728b-8ffc-86fafb4ca390` completed at **14:23:28 UTC / 19:23:28 PKT**.

## Release

Only `BuildTrack_OCR_V2_4_FINAL/buildtrack_ocr.py` changed relative to the previous
verified production package. All other 513 files, including frontend, compiled
backend, Hostinger adapter, dependencies and migrations, are byte-identical.
Unrelated local letter-pad and firm-tax work was excluded.

Release: `artifacts/releases/hostinger-ocr-light-header-20261228/Union_Traders_OCR_Light_Header_2026-12-28.zip`

SHA-256: `c0176b4818919fff050769c3d9ac9516bc2a1d1bc2e21221f5001a1646d29405`.
Size: 3,626,082 bytes; 514 files. ZIP integrity, manifest and server upload hash
verified. Deployment used supported Hostinger TUS upload and managed `start-build`
with Node 22, Express, `server/hostinger.cjs`, npm and no remote build script.

## Verification

- Previous build `01a2bc90-e9f4-7f33-911a-6609db62646d` matched its complete manifest
  before deployment. All 514 new deployed files matched after deployment.
- Existing backup checksums, private ZIP integrity and isolated-restore PASS
  evidence verified. No backup restoration was performed.
- Production remained at 55 tables, 15 applied migrations, zero pending migrations
  and an unlocked migration state. No manual migration was run.
- Read-only native database fingerprints before, immediately after, and after
  acceptance were identical:
  `4648623a29a38b6c534950ed32f1ac9f391646ab00d5471db4f144c1e2570aaf`.
- Production environment, application encryption key, encrypted database
  configuration, adapter and the four durable upload files were preserved.
  Durable-file inventory hashes matched before and after.
- Actual OCR transport remains **stdio**, with `OPENCV_FOR_THREADS_NUM=1` and the
  existing OMP/OpenBLAS limits. Backend/frontend deadlines remain 90/105 seconds.
- Public HTML, JavaScript and CSS returned HTTP 200 and matched release hashes.
  `/api/v1/health` returned HTTP 200, `status: ok`, `installed: true`.
  Unauthenticated business access returned HTTP 401.
- Runtime logs show API startup and **private stdio service readiness**. Four
  generic API error entries were present in the inspected interval, including
  startup entries and entries around the unauthorized-access probe. Generic logs
  do not identify all causes; an error-free runtime claim is not made. No migration
  messages appeared in the inspected deployment log interval. Two API startup
  sequences were visible; no manual restart was issued outside managed deployment.
- A 33,988-byte synthetic light-header PO was processed on Hostinger using the
  **deployed compiled Node IPC manager and deployed Python worker**, Node 22.24.0,
  existing Python/Tesseract executables, isolated channel credentials, clean
  environment and single-thread limits. It completed in **1,382 ms**, with:
  quantity `4`, price `1250.25`, subtotal `5001.00`, tax `900.18`, total `5901.18`.
  All validations passed; `manual_review_required: true`, `auto_post_allowed: false`.
- That check ran in a unique 0700 private directory outside website directories,
  with network denied in its Node harness and bounded execution. It did not start
  the application backend or access the database. Worker scratch was empty on
  shutdown; the entire owned test directory was subsequently removed.

The supplied business PDF was already verified locally through authenticated
stdio with exact subtotal `11200.00`, tax `2016.00`, total `13216.00`. It was not
uploaded to production for testing. An authenticated browser/API upload was not
performed in this deployment session; no user session was available. Public
health, managed OCR readiness and isolated deployed-worker extraction passed.

The first health-check harness used `/api/health` and received 404. Source inspection
confirmed the actual versioned route `/api/v1/health`; the corrected probe passed.
This was a probe-path error, not an application change.

Local regression details are in [OCR_LIGHT_HEADER_PO_IMPLEMENTATION.md](OCR_LIGHT_HEADER_PO_IMPLEMENTATION.md):
six new-format tests, seven existing worker/protocol tests, 25 Node OCR tests,
23 existing sample PDFs, API smoke, 55 cross-document line comparisons, typecheck
and production build passed. The full server suite was not rerun for deployment.

## Rollback

Verified complete previous release:
`artifacts/releases/hostinger-customer-ntn-20261228/Union_Traders_Customer_NTN_2026-12-28.zip`

SHA-256: `71f2a75878884040ac010bd727caca7f421d930e9ef4f3694ce1adbe78e2b066`.
It was uploaded separately and its server hash verified. If required, use the same
managed build command with
`artifacts/ocr-light-header/source-options-rollback.json`, preserving private
configuration and database. No database rollback is needed for this parser-only
release. Rollback was not required.

Evidence and reproducible deployment/check scripts: `artifacts/ocr-light-header/`.
No new site/database, production transaction, configuration change or uploaded
business record was created. Human review remains mandatory for every OCR result.
