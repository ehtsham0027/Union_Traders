# Preview spacing deployment ? 2026-12-28

Status: deployed; managed build completed 2026-12-28T16:14:12Z.

- Domain: firms.mzpospro.com; account: u963318110.
- Build: `01a2bd6d-f4f6-732b-8afa-3277c682fbdb`; Node 22, Express, existing `server/hostinger.cjs` adapter.
- Release: `artifacts/releases/hostinger-preview-layout-20261228/Union_Traders_Preview_Layout_2026-12-28.zip`.
- SHA-256: `d89218ae9068e74217c487c2ec3a8de70d93703a358da146443e8579d99f474d`.
- Rollback: `artifacts/releases/hostinger-preview-details-20261228/Union_Traders_Preview_Details_2026-12-28.zip`; SHA-256 `7cc4e7d310513205e1175cd21107064bcbe7e4459e98be8aa9375f52bdc581b0`. Uploaded separately and remotely hash-verified; not required.

## Scope

Only Modal's optional scoped class, DocumentEditor preview markup/title and scoped DocumentEditor CSS changed. Header and tabs are compact, the PDF fills remaining viewport height, and the outer scrollbar is removed. Actual printed PDFs and letter-pad margins are unchanged. All backend, OCR, migration and adapter bytes match the previous deployed release. Unrelated local firm tax changes excluded.

## Executed verification

In the isolated candidate directory:

- `npm run typecheck`: exit 0.
- `npm run build`: exit 0; existing Rollup annotation and large-chunk warnings.
- `node --import tsx tests/document-preview-layout.mts`: exit 0, Chrome at 1366?768, 1920?1080, 1024?568 and 390?844. No outer scroll, close/Escape/focus trap preserved. At 1366?768 the frame starts at 128px instead of the reproduced 204px.
- `node --import tsx tests/pdf-preview-policy.mts`: exit 0; permitted PDF blob frame, disallowed external frame/inline script and preserved security headers.
- Preflight and immediate predeploy: previous 527-file release matched, backup SQL/ZIP checksum checks and prior isolated restore evidence passed, 55 tables, 15 applied migrations, zero pending/locked.
- Postflight: all 527 deployed files match new manifest. Database SQL hash, all table counts, migration rows, seven durable file hashes, private environment, encrypted database config and adapter unchanged.
- Public site, hashed HTML/JS/CSS and health returned 200. JS/CSS contain the scoped compact layout and corrected title. Unauthenticated business endpoint remains 401. Live CSP retains permitted blob PDF frames and other restrictions.
- Runtime logs show API listening and stdio-ready. Two generic API error log entries occurred during managed startup, as in previous deployments; no identified module, migration, uncaught exception or port-binding failure. Managed startup appeared twice. These logs are not claimed error-free.

## Limits

No authenticated production browser session was available, so production login/unsaved preview interactions were not repeated. The actual candidate components were browser-tested with synthetic content and their exact compiled assets were verified live. No production business records were created, no OCR request was made, and no database restore/migration/private-setting change was performed.

Evidence: `artifacts/preview-layout-deploy/` and release manifest beside the ZIP.
