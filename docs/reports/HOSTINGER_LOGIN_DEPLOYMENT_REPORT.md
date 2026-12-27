# Login layout deployment

Date: 2026-12-27, 16:29 PKT. Target: https://firms.mzpospro.com.

**Deployed successfully.** Managed build `01a2b742-c727-7ee5-b1c7-f5aa6851b58c` completed at 11:29:17 UTC / 16:29:17 PKT.

- Release: `artifacts/releases/hostinger-login-20261227/Union_Traders_Login_Viewport_Fix_2026-12-27.zip`
- SHA-256: `040a28539e98b9ce2361c86d7c473eec7d8e65bbca58cfe62722210022a1fad5`
- Package: 514 files, 3,625,416 bytes.
- Change: height-responsive login spacing and typography; mobile retains the brand and form while hiding the large introductory text. Extended setup/error content remains accessible by scrolling where necessary.

The package was derived from the exact current verified release, changing only `src/pages/LoginRedesign.css` and rebuilt frontend artifacts. All backend files, Python/IPC code, adapter, dependencies and migrations remain byte-identical. Unrelated working-tree changes were excluded. Deployment used Hostinger's supported managed Node 22 archive build with `server/hostinger.cjs` as entry; no separate manual restart or configuration update was needed.

## Verification

- Local production build, including frontend/backend TypeScript: passed.
- Permanent isolated browser test `node --import tsx tests/login-layout.mts`: seven viewport checks passed (1920×875, 1280×583, 1366×768, 1024×600, 768×600, 390×844 and 375×667). Normal login has no horizontal/vertical page overflow; inputs, submit and footer fit. Error and recovery controls remain accessible. Expanded administrator setup remains scrollable on a small screen. API responses were intercepted locally; no database was used.
- All 514 deployed file hashes matched the new manifest; current build confirmed.
- Public root, API health and CSS returned HTTP 200. Health: `ok`, installed: true.
- Public HTML, new CSS `/assets/index-B0tL_YXQ.css` and main JavaScript `/assets/index-DbWtDB17.js` hashes matched the release exactly.
- Automated live Chrome navigation received HTTP 403, so a live browser screenshot/layout pass is **not claimed**. Local real-browser layout checks and exact deployed/served asset identity passed. No security settings were changed to bypass that response.
- Runtime reported API startup and authenticated stdio readiness. Two generic API error entries also appeared during managed startup, as in the prior release; their logs do not identify causes. Subsequent public health passed. No error-free-log claim is made.

## Preservation and rollback

Read-only preflight and postflight verified 55 tables, 15 existing migration records, zero pending migrations and unlocked migration state. The normalized database export SHA-256 was identical before and after deployment:

`105107a73e6b1a022ec71a7b98ac9e6bee30dbd1da26bf1a708fcd0a26894149`

Private environment, application key, encrypted database configuration and existing thread caps were verified unchanged. **OCR remains `stdio` with `OPENCV_FOR_THREADS_NUM=1`; backend/frontend OCR deadlines remain 90/105 seconds.** No OCR upload, login submission, business write, manual migration or database reset was performed during this deployment.

The existing verified SQL/private-files backup remained available with passing checksums and ZIP integrity. Rollback code is the previous active release:

`artifacts/releases/hostinger-ocr-timeout-20261227/Union_Traders_OCR_90s_release_2026-12-27.zip`

SHA-256: `2390d3622ce1bcf858311fddc7f69dca4b8f99f04f17f1777c7deab060de4138`.

If required, redeploy that ZIP through the same supported managed mechanism, preserving the current private environment and database. Rollback was not needed or executed.

Execution evidence, package deltas, manifests, public hashes and preservation checks: `artifacts/hostinger-login-deployment/`.
