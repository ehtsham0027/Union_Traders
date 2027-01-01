# Blocked PDF preview correction

Date: 2026-12-28. Target: https://firms.mzpospro.com.

**PASS — fixed and deployed.** Managed Node 22 build
`01a2bd38-2f9d-7f5c-ab5a-9d4bdbd7395b` completed at **15:15:30 UTC / 20:15:30 PKT**.

## Cause and correction

DocumentEditor and DocumentPreview load authenticated PDF responses into Blob
URLs displayed by iframes. The production Helmet policy omitted `frame-src`, so
Chrome fell back to `default-src 'self'` and blocked the `blob:` frame. The same
headers reproduced an enforced `frame-src` violation against a valid synthetic
PDF in local Chrome. PDF template rendering itself was not the cause of this
browser message.

`server/src/app.ts` now supplies `frameSrc: ["'self'", "blob:"]` in production.
Helmet merges this override with its existing defaults. `object-src 'none'`,
default/script sources, inline-script restrictions, frame-ancestor policy,
SAMEORIGIN frame protection, nosniff and the remaining headers remain enabled.
Development behavior remains unchanged. No proxy/WAF/authentication changes were
made. No financial formula, rendering, document layout or OCR code was changed.

Permanent regression: `tests/pdf-preview-policy.mts` uses actual production-mode
application middleware with isolated temporary configuration and a synthetic PDF.
It checks both headers and real Chrome frame behavior. Optional
`PDF_POLICY_VERIFY_LIVE_HEADERS=true` retrieves public live headers and verifies
them against the local production policy before repeating the browser check with
all live policies, including Hostinger's separate upgrade-insecure-requests header.

## Release and deployment

The release was built in an isolated candidate from the exact previous deployed
letter-pad ZIP, excluding unrelated local firm-GST work. Only three release files
changed: `server/src/app.ts`, `server/dist/app.js`, `server/dist/app.js.map`.
Frontend and all other 524 files are byte-identical to the preceding release.

Release:
`artifacts/releases/hostinger-pdf-preview-20261228/Union_Traders_PDF_Preview_Fix_2026-12-28.zip`

SHA-256: `921130960a9271abba441ea699936e233575df32b1d5ab1c8d20b6722132a652`.
Size: 3,640,557 bytes; 527 files. ZIP integrity, manifest and uploaded server hash
passed. Hostinger's supported TUS upload and managed archive `start-build` were
used, with Node 22, Express and the existing `server/hostinger.cjs` entry point.
No manual service process, configuration change or migration was used.

Rollback ZIP:
`artifacts/releases/hostinger-letterpad-20261228/Union_Traders_Letterpad_2026-12-28.zip`

SHA-256: `6a95c9dd3e528ea193128cb3e037c25e23051eb7a1778d0ba5be3a7d868a124f`.
It was separately uploaded and its server hash verified. If needed, redeploy it
with `artifacts/pdf-preview-fix/source-options-rollback.json` through the same
managed mechanism, leaving private files and database intact. Rollback was not
needed; it would restore the prior blocked-preview policy.

## Executed verification

```powershell
node --import tsx tests/pdf-preview-policy.mts
node --import tsx --test server/tests/ocr-timeout.test.ts server/tests/ocr-transport.test.ts
```

- Actual production middleware and Chrome PDF Blob test: **PASS**.
- Untrusted external frames denied before a network request: **PASS**.
- Inline scripts denied; `object-src 'none'` and other security headers retained:
  **PASS**.
- Focused OCR transport/timeout regression: **5/5 PASS**, zero skips.

From `artifacts/releases/hostinger-pdf-preview-20261228/candidate/`:

```powershell
npm run server:build
npm run typecheck
node --import tsx tests/pdf-preview-policy.mts
```

- Isolated production backend build: **PASS**.
- Frontend/backend typecheck: **PASS**.
- Browser test against isolated candidate sources: **PASS**.
- Frontend was unchanged, so a new frontend bundle was neither needed nor shipped.

After deployment, from repository root:

```powershell
node artifacts/pdf-preview-fix/deploy-tools.mjs postflight
node artifacts/pdf-preview-fix/public-verification.mjs
$env:PDF_POLICY_VERIFY_LIVE_HEADERS='true'
node --import tsx tests/pdf-preview-policy.mts
Remove-Item Env:PDF_POLICY_VERIFY_LIVE_HEADERS
node artifacts/pdf-preview-fix/deploy-tools.mjs postflight final-preservation
git diff --check -- server/src/app.ts tests/pdf-preview-policy.mts
```

- All **527 deployed files** match the manifest.
- Public HTML/JS/CSS: HTTP 200 and exact expected hashes.
- Live CSP includes `frame-src 'self' blob:`; other security checks pass.
- Real Chrome test with **exact live response policies**: PDF frame loads, zero
  Blob policy violations; external frames and inline scripts remain blocked.
- API health: HTTP 200, `ok`, installed true. Unauthenticated business API: 401.
- Runtime logs show API startup and stdio OCR readiness. Two generic startup API
  errors and three startup sequences were visible. Generic logs do not establish
  all causes; an error-free log or absence-of-all-restarts claim is not made.
- Backup checksums and ZIP integrity pass. Database remains 55 tables, 15 applied
  migrations, zero pending, unlocked.
- Before/after/final normalized database hashes match:
  `79a6d339a78ce6124da89c236747f48f9ffc57540bc4a01a9048ce7b9aa30393`.
  This includes the three newly assigned firm templates and their audit history.
- All seven durable upload/Studio asset files, private environment, application
  encryption key, encrypted database connection and Hostinger adapter are
  preserved. OCR remains stdio with existing thread caps and 90/105-second limits.

No authorized production-browser session was available. The initial automated
browser visit to the live public page returned HTTP 403; no WAF rules were
changed or bypassed. Production headers were retrieved by ordinary read-only
requests, verified against tested middleware, and replayed verbatim on the local
Chrome fixture. An authenticated production editor upload/preview is therefore
not claimed. No production business record was created for testing. A full
server/database suite was not rerun for this narrow header-only correction.

Evidence, package scripts and rollback metadata: `artifacts/pdf-preview-fix/`.
Refresh the application document to receive the corrected policy, preserving any
unsaved form entries first.
