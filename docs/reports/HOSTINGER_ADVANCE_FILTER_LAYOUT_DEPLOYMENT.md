# Advances filter layout deployment — 31-12-2026

Status: deployed and verified at https://firms.mzpospro.com.

Build: `01a2cce3-63da-7358-a723-13183bc9b9cf` (Hostinger managed Node 22, completed 16:16:45 UTC).

The Customer filter now shares the top row with Add advance on desktop and wraps on narrow screens. Removed the explanatory advances/PKR sentence and redundant table toolbar. Filtering, modal autocomplete, authorization and financial behavior remain unchanged.

## Scope and packages

Application sources changed: `src/pages/Advances.tsx`, `src/styles.css`. Frontend assets rebuilt. Every backend file and the Hostinger adapter are byte-identical to the preceding release. The package was built from the verified previous ZIP plus these two source overlays, excluding unrelated working-tree changes.

- Release: `artifacts/releases/hostinger-advance-filter-20261231/Union_Traders_Advance_Filter_2026-12-31.zip`
- SHA-256: `1fa00c05c7d78c9573a5557b23c868217c72707568318be4c9986761ef0538f7`
- Rollback: `artifacts/releases/hostinger-editor-advance-20261231/Union_Traders_Editor_Advance_2026-12-31.zip`
- Rollback SHA-256: `1758d3fdf33aaae2b5741105c4895ab1514fc4086337ac45878622b08aa8150e`

Both uploaded archive hashes verified; 550 deployed files matched the release manifest. No rollback required.

## Verification

- Candidate `npm run typecheck`: PASS.
- Candidate `npx vite build`: PASS, existing annotation/chunk-size warnings.
- Candidate `node --import tsx tests/advance-customer-autocomplete.mts`: PASS. Real API and compiled-browser checks covered prefix matching, no results, keyboard/mouse selection, required selection, add/edit customer IDs and unchanged amounts. Generated isolated local database and private directory cleaned up.
- The first browser run failed during final screenshot setup: delayed modal initial focus closed the suggestions. Test now waits for the modal transition before entering the query; assertions retained. Test-only adjustment also retained in the workspace; tests excluded from production package.
- `node artifacts/advance-filter-deploy/verify-archives.mjs`: PASS.
- Managed `build.mjs start` / `poll`: completed.
- `deploy-tools.mjs postflight`, `public-verification.mjs`, final preservation: PASS. Live index/CSS/JS hashes match; removed sentence absent and filter class present. Health HTTP 200; unauthenticated business and calculation APIs HTTP 401.

Runtime contains API startup and stdio-ready messages, plus the same two generic startup API-error entries seen in the preceding release. Logs are not claimed error-free. No full server suite or signed-in production browser acceptance performed for this frontend-only layout change.

## Preservation

55 tables, 15 migrations, zero pending migrations and unlocked migration state verified. Existing verified backup SQL/private ZIP checksums and ZIP integrity passed. Private environment, application key, encrypted connection, adapter, OCR stdio/thread settings and 18 durable upload/Studio files unchanged. No manual migrations, configuration changes or production synthetic records created.

Predeployment and immediate postdeployment SQL hashes matched: `d6c051ef96b6d3443240e6b781db45ec33d0826a7d6001cf0fddd546798ab2cd`.

During final checks, independently occurring live activity added one advance, one finance request and one audit event, with exactly one `advance.created` audit delta. Reviewed and preserved; code/schema/private state remained unchanged. Final SQL hash: `f2b704ea427e34e5ac9ab7fa6ec99553f7958a9d92b103799c6ef607cae244c2`. Evidence is in `artifacts/advance-filter-deploy/data-drift-review.json`; no database rollback was performed.

The user's standing instruction to deploy verified changes automatically is recorded in `docs/AGENTS.md`. Task-specific restrictions and genuine safety/access blockers still apply.
