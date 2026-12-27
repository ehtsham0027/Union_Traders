# Union Traders Hostinger OCR IPC — deployment and rollback packages

Prepared 27 December 2026, approximately 15:03 PKT, for `firms.mzpospro.com`.

## Decision

**GO: packages are prepared and verified for managed staging/deployment review. NO-GO: production deployment or activation at this time.**

The release contains the tested OCR IPC implementation over the exact deployed code baseline. A separate complete application-code rollback archive preserves the current version. Production activation still requires a current recoverable database/private-file backup and matching managed-runtime acceptance. This task did not deploy/upload either release archive to Hostinger, restart services, apply settings, run migrations or change business data.

## Deliverables and hashes

Directory: `artifacts/releases/hostinger-ocr-ipc-20261227/`.

| Package | Bytes | Files | SHA-256 |
|---|---:|---:|---|
| `Union_Traders_Hostinger_OCR_IPC_release_2026-12-27.zip` | 3,637,539 | 514 | `e6bf4216c428f1aee3a9ea50df549bc10692f720f1861df7418943e56f5a624f` |
| `Union_Traders_Hostinger_OCR_IPC_rollback_2026-12-27.zip` | 3,618,118 | 505 | `c0929f6ee37484866da0595e71a63fe69fe6b307fbc78c3100743c065cfa0a56` |

Each ZIP has adjacent `.sha256` and `.manifest.json` sidecars. The manifest lists every relative path, uncompressed length and SHA-256. ZIP decompression and every member hash were verified after packaging. Uncompressed sizes are 8,377,618 bytes release / 8,315,280 bytes rollback. ZIP entry timestamps and permissions are normalized; identical member content does not imply the ZIP-container hash equals an earlier archive.

Additional sidecars: `SHA256SUMS.txt`, `PACKAGE_DELTA.json`, `PACKAGE_VERIFICATION.json`, `LOCAL_PATH_VERIFICATION.json`, `LOCK_ENGINE_VERIFICATION.json` and `FUTURE_SETTINGS.txt`. Extracted `release/` and `rollback/` directories are local inspection copies; the two ZIPs are the deployment artifacts. Manifests and procedure/settings documentation remain outside the ZIP payload.

Evidence/scripts: `artifacts/hostinger-ocr-package/`. Prior native Linux evidence remains under `artifacts/ocr-linux-validation/` as recorded in `HOSTINGER_OCR_LINUX_TEST_REPORT.md`.

## Baseline, scope and preservation

Fresh CLI inspection confirmed the currently completed build is **`01a2b681-109e-765a-a50f-db5e79e71763`**, completed `2026-12-27T07:57:36Z`. Settings remain Express, runtime Node, Node major 22, npm, entry `server/hostinger.cjs`, archive-root application, no build script and no output directory.

Read-only SSH export used the actual deployed application root:

```text
/home/u963318110/domains/firms.mzpospro.com/hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs
```

It streamed an allowlisted archive into local storage without creating a remote archive or modifying deployment files. Code bytes, manifests and lockfile came from that deployed release, rather than the broad dirty local working tree. Each read checked size/mtime stability, and a final independent read rehashed **all 505 exported deployed files**: every hash still matched. No restart/deployment occurred during capture.

Both packages retain compiled backend and worker modules, complete built frontend `dist/`, PDF.js worker/standard fonts/licenses, existing public assets, migrations, workspace manifests/lockfile, the unchanged OCR extraction engine/HTTP entries and the actual Hostinger adapter. Matching application source, maps/declarations and existing build scripts/configuration are retained for source/artifact provenance and reconstruction; tests, development caches and operational output are omitted. This is a complete code release with a minimal OCR change, not an incremental patch requiring manual edits to live files.

Excluded from both: environment files/examples, secrets, database credentials/encrypted configuration, private data, uploads, business documents, backup archives/keys, logs, PID/restart markers, production temporary files, old package reports/manifests, test fixtures/samples/output, Python caches/virtual environments and `node_modules`. Node dependencies must be installed for Linux by Hostinger from the retained lockfile; the existing external Python/Tesseract installation is preserved independently. Runtime source references to environment variable names are not secret values. Filename allowlisting and explicit private-key/token-assignment pattern scans found no prohibited entries; this is not a claim that generic pattern scanning can prove the absence of every conceivable secret.

**The rollback is a code rollback, not a business-data backup.** Its adapter intentionally continues to require the existing external private environment and encrypted database configuration. It does not contain local/production business data, the matching encryption key, installed Node dependencies or the Linux OCR environment.

### Exact release delta against rollback

Eleven existing files changed:

```text
server/src/config/env.ts
server/src/services/local-ocr.service.ts
server/src/services/ocr.service.ts
server/dist/config/env.js
server/dist/config/env.js.map
server/dist/config/env.d.ts
server/dist/services/local-ocr.service.js
server/dist/services/local-ocr.service.js.map
server/dist/services/local-ocr.service.d.ts
server/dist/services/ocr.service.js
server/dist/services/ocr.service.js.map
```

Nine files added:

```text
BuildTrack_OCR_V2_4_FINAL/stdio_worker.py
server/src/services/ocr-ipc.service.ts
server/src/services/ocr-ipc-protocol.ts
server/dist/services/ocr-ipc.service.js
server/dist/services/ocr-ipc.service.js.map
server/dist/services/ocr-ipc.service.d.ts
server/dist/services/ocr-ipc-protocol.js
server/dist/services/ocr-ipc-protocol.js.map
server/dist/services/ocr-ipc-protocol.d.ts
```

No deletion; **494 baseline files remain byte-for-byte identical**. `ocr.service.d.ts` is also identical and correctly is not listed as changed. Frontend, commercial rendering, templates, accounting services, startup code, migrations, package manifests, dependency lockfile and adapter were not replaced by unrelated local versions. Compared with the deployed backend, only the three expected existing `.js` files differ; two new runtime modules are added.

Adapter SHA-256, identical in both packages and deployed baseline:
`87448fb460b6216cfdd255c3e8b6a5d327dd9648c6787266ced2bf0ed99d678b`.

The adapter uses dotenv to read `/home/u963318110/domains/firms.mzpospro.com/app-private/production.env`, fails closed on read failure and imports `./dist/index.js`. It contains no environment values/secrets. Dotenv does not override a pre-existing process environment value, so managed environment precedence must be considered when activating the selector.

## Verification performed

| Verification | Actual result |
|---|---|
| Deployed export/file manifest | 505 allowlisted code/assets files captured; each SHA-256 verified locally; all 505 independently rehashed on Hostinger unchanged afterward. |
| Archive round trip | Both ZIPs reopened; all 514/505 file counts, lengths and SHA-256 values match their manifests. No absolute/traversal/private/test/cache paths. |
| Candidate provenance | Five relevant TS sources transpiled independently and compared to the packaged compiled JavaScript, allowing only the compiler's source-map trailer. Exact tested hashes for worker/codec/manager below. |
| Frontend | Deployed frontend preserved byte-for-byte; referenced built script/style/favicon paths exist. PDF worker, font assets and licenses retained. No frontend rebuild with unrelated working-tree changes. |
| Relative paths | Rollback: 330 static import/URL paths checked across 113 JavaScript-family files. Release: 334 across 115 files. Browser-root URLs resolved against `dist/`; build-time TypeScript compiler path verified against its lock entry because `node_modules` is intentionally excluded. TS fallback worker paths need not exist beside compiled workers; actual `.js` worker paths do. |
| Workspace/lock parity | Both root/server dependency and dev-dependency declarations exactly match lockfile workspace entries. Lockfile v3 has 521 package entries, with integrity metadata for HTTPS-resolved entries. Lockfile and manifests identical across packages. |
| Declared runtime dependencies | All statically imported backend third-party packages are declared; no newly required dependency. All **22 distinct direct production dependencies** resolve read-only against Hostinger's existing installed tree at versions present in the preserved lockfile. No package install/update was run. |
| Production transitive Node requirements | Traversed 314 resolved production packages, including reachable optional dependencies; none declares a Node engine incompatible with **22.24.0**. An additional scan of all 521 lock entries, including development packages, also found no incompatible declared Node engine. Server range remains `>=20.19.0`. This is declared-engine validation, not an exhaustive test of each dependency. |
| Real Node 22 syntax | Streamed candidate code into memory on Hostinger: **98 ES modules and 17 CommonJS files** parsed successfully using Node 22.24.0. No application module evaluated, linked or started. Final SSH verifier exit 0; peak RSS 111,508 KiB. |
| Real Python syntax | All **six packaged Python files** compiled in memory under the installed Python 3.11.18, no bytecode/files emitted. |
| Native Linux behavior | Prior isolated report's 19 Node, 3 Python and 7 native checks apply to the exact preserved worker/manager/codec hashes. No repeat OCR load or database/API tests were required for this byte-identical packaging operation. |
| Secret/private exclusion | Allowlisted deployed paths plus the exact OCR overlay; excluded-path and explicit secret-pattern scans passed. No private environment or encrypted connection file copied into local evidence/archives. |

Tested implementation hashes retained exactly:

```text
stdio_worker.py:      486417d8c4afe74e2417489c8066b9627549fe9c10798fa3f1242ecfd97a2d4a
ocr-ipc.service.js:   42acd7e3eb2473b23629215ad30b1caba148edf89384fa959a2eae5446a62e06
ocr-ipc-protocol.js:  a4e81d613b4ac50a7cb1f92c0cf5a55e12b04803cffea40d76e75d0ba8c4bd97
```

Commands/evidence:

```text
node artifacts/hostinger-ocr-package/prepare-packages.mjs
node artifacts/hostinger-ocr-package/verify-local.mjs
```

Read-only SSH used `BatchMode=yes`, `StrictHostKeyChecking=yes`, port 65002 and a 15-second connection timeout. `export-deployed.py` and the final preservation-hash script were streamed to existing Python `-B -`; no remote script/archive files were created. `verify-node22.mjs` with its package-code payload was streamed to:

```text
env -i PATH=/usr/bin:/bin /usr/bin/nice -n 15 /opt/alt/alt-nodejs22/root/usr/bin/node --no-warnings --max-old-space-size=192 --experimental-vm-modules --input-type=module
```

VM modules were used only for non-executing syntax parsing, not as an application runtime dependency. The initial parser invocation emitted the expected experimental-feature warning through PowerShell stderr; the repeated final verifier explicitly recorded exit 0 with identical assertions. Local path-check tooling was corrected to distinguish browser-root URLs and intentionally excluded installed build dependencies; no application change was required. The package counter was corrected from an expected 12 changed files to the actual 11 because an existing declaration is identical. All final validations passed. Full server/browser suites, a fresh Linux dependency installation and managed application startup were **not** executed during packaging; no such pass is claimed.

## Current database migration state — authorized read-only check

`read-migration-state.mjs` was streamed through SSH to Node 22. It used the existing dotenv **parser** to read the private file into memory, decrypted the existing saved connection configuration in memory and created a direct mysql2 connection. It did not import application startup, installer, Knex migration APIs or any business service. No credentials or secret values were printed, copied locally or written remotely.

Executed SQL was limited to:

```sql
START TRANSACTION READ ONLY;
SELECT @@in_transaction AS in_transaction, VERSION() AS version;
SELECT name, batch FROM uts_knex_migrations ORDER BY id;
SELECT is_locked FROM uts_knex_migrations_lock;
SELECT COUNT(*) AS tables_count FROM information_schema.tables
  WHERE table_schema=DATABASE() AND table_type='BASE TABLE';
ROLLBACK;
```

Results: MariaDB **12.3.4-MariaDB-log**; transaction confirmed active; **55 base tables**, **15 applied migrations**, all batch 1; **zero pending**, **zero unknown applied migration files**, migration lock **0**. Saved encrypted database configuration hash remained identical before/after the read, without exposing its contents. No business-table rows were read or modified. Exact non-secret results are in `artifacts/hostinger-ocr-package/migration-state.json`.

The packages contain those same 15 migration files and add none. Startup still calls the existing migration check before starting OCR, so repeat this read-only comparison immediately before any future release/restart if time or deployment state has changed. This point-in-time zero-pending result does not authorize future unrelated migrations.

## Backup/recovery readiness

Read-only Hostinger CLI calls: `hosting backups list-snapshots u963318110` and `list-requests u963318110`; no create/download-prepare/restore command was run. Snapshot results were reduced locally to file snapshots/target-name matches; other applications' database names were not reported.

- Latest listed account file snapshot: **2026-12-26T10:03:04Z**, origin scheduled, archive `6d3ce4906ca56a25deda37df7136544f`, snapshot `29974f6f`, listed size 9,802,535,742 bytes. It predates this application's deployment/database installation on 27 December and cannot be assumed to contain its current private configuration/uploads.
- API returned 332 database snapshot metadata entries, but **zero with `u963318110_firms` in the snapshot name**. Latest listed database-snapshot date overall was also 26 December. This is a bounded metadata finding, not proof that no recovery copy exists anywhere.
- No recent account backup requests were listed. Checks of two expected private backup directories found them absent; arbitrary account storage was not searched and no private backup was opened/authenticated.
- No current backup of this database plus matching durable private files/key material was produced or restore-tested here. The Windows-specific application backup workflow is not a verified Linux recovery mechanism.

**Recovery gate remains FAIL/unverified for deployment.** The new code rollback ZIP addresses code recovery only. Before activation, an operator must establish a fresh consistent database recovery point, matching encrypted configuration/key escrow and retained uploads/Studio assets/PDFs outside replaceable release trees, and verify the restoration procedure on an isolated target. Do not reset/reinstall production or restore an old account-wide snapshot as an OCR rollback.

## Proposed future settings — documented only

In the existing private environment, preserve all unrelated values and permissions, and add only after separate activation authorization:

```dotenv
OCR_LOCAL_TRANSPORT=stdio
OPENCV_FOR_THREADS_NUM=1
```

Retain `OCR_MODE=local`, existing absolute `OCR_PYTHON` / `TESSERACT_CMD`, `PRIVATE_DATA_DIR`, `OPENBLAS_NUM_THREADS=1`, `OMP_NUM_THREADS=1` and `OMP_THREAD_LIMIT=1`. Current inspection confirmed both new settings are absent; neither was applied. No `DATABASE_URL` change is needed: the application continues using its encrypted Knex connection configuration.

The OpenCV cap is a required acceptance condition from isolated Linux testing: OMP/OpenBLAS alone did not constrain the host-sized OpenCV pool. Do not drop it when copying activation instructions. Do not replace production.env with the sidecar settings document or copy masked values into a managed-environment replacement call. Ensure a managed selector cannot override the private file unexpectedly.

## Controlled future deployment and acceptance procedure

These steps are prepared instructions, **not executed actions**.

1. Resolve the recovery gate above. Arrange a quiet change window; confirm domain, current build, private-data persistence, keys and the rollback ZIP's hash. Repeat the read-only migration/build-state check and abort on unexpected pending migrations or release drift.
2. Create/use a separate managed staging application with isolated database/private storage and matching Node 22, adapter behavior and OCR paths. The packaged adapter points to the production private environment; **never start this unmodified adapter in staging**. A separately reviewed staging-only adapter must use staging private configuration; keep it out of the production/rollback archives. Test actual managed upload/permissions/review, temp cleanup, worker lifecycle, thread cap and resource/request limits. No production database may be used for staging.
3. Confirm the release ZIP hash locally against its sidecar; upload only the reviewed ZIP via Hostinger's supported deployment-upload mechanism. Preserve the returned server-relative archive path. Neither package has been uploaded by this task. Do not manually overwrite live files or private directories.
4. Deploy precompiled code initially retaining the current default/HTTP selector. Keep Node 22, Express, npm, entry `server/hostinger.cjs`, archive root; no build script/output directory. This allows core-startup acceptance before changing transport. Configure a local non-secret source-options JSON with actual uploaded `archive_path` and a descriptive `message`.

   ```text
   hostinger hosting nodejs start-build firms.mzpospro.com --node-version 22 --runtime node --app-type express --package-manager npm --entry-file server/hostinger.cjs --source-type archive --source-options @source-options-release.json --no-input
   ```

   Do not run `ocr:setup`, rebuild broadly from the working tree, use a static-only publish or specify `output_directory` with this no-build package. CLI reports successful deployment replaces website contents: deploy only after preservation and separate user authorization. Required per-build backend settings must be sent explicitly.
5. Poll the returned build UUID and review sanitized runtime logs. Verify health/installed state, HTTPS session/login, existing authorized data visibility, retained document access, commercial PDF/XLSX and core navigation. No unexpected migration action is acceptable. Health/startup readiness alone does not establish successful OCR.
6. Privately preserve current configuration outside web serving; add **both** proposed settings above, preserving secrets and mode 0600. Apply the authorized restart using `hostinger hosting nodejs restart-application firms.mzpospro.com --yes`. Confirm fresh `Bundled BuildTrack OCR ready (private stdio service).` and no unexpected restart loop/diagnostic disclosure.
7. Use an explicitly authorized synthetic scanned document through the real managed API/UI. Confirm expected evidence/financial strings, mandatory review, no auto-post/save, denial for unauthenticated/restricted users, no cross-firm/source disclosure and available manual-entry fallback. Real OCR endpoints may write temporary/audit state; this smoke test needs deployment acceptance authorization. Do not create bills or alter masters merely to test transport. A simple unknown-layout scan verifies evidence, not structured PO rows; use a vetted synthetic supported layout for structured-row acceptance.
8. Observe memory, worker/process count and effective OpenCV threads. Isolated Linux peak was ~365 MiB for a small sequential native test tree; that is not a managed quota guarantee or safe capacity estimate for multiple Node workers. Check account CPU/memory/request duration and slow-upload behavior without weakening 25 MiB/30-page/manual-review/security limits or increasing timeouts arbitrarily.
9. Complete a controlled restart/second extraction and confirm durable private files/configuration remain available. Record deployed archive/build hashes and acceptance evidence. If any acceptance gate fails, invoke rollback; no automatic external fallback or request replay.

## Controlled rollback procedure

1. Stop new acceptance uploads; preserve sanitized logs, build UUID and failed-request metadata. Do not replay extraction automatically or change business records.
2. For OCR-only failures, remove `OCR_LOCAL_TRANSPORT` or set it to `http` in the existing private configuration; retain the OpenCV one-thread cap as a resource safeguard. Restart through the authorized normal Hostinger action. This restores the previous HTTP behavior and manual entry; **it does not fix the known loopback HTTP OCR problem**.
3. For code/startup/non-OCR regression, verify and upload `Union_Traders_Hostinger_OCR_IPC_rollback_2026-12-27.zip` through the supported mechanism. Use its actual uploaded path in `source-options-rollback.json`; redeploy with the same explicit Node 22/Express/npm/adapter settings and command form above. Poll completion and verify normal installed/login/document behavior. Do not assume a historical build is a one-click recoverable artifact; the rollback ZIP is the preserved code payload.
4. Restore selector absence/HTTP for the old code and keep private configuration, encryption key, database connection file, uploaded POs and Studio storage intact. Do not replace those files with ZIP content, reset the installer, downgrade migrations or restore a stale database merely to roll back OCR code.
5. If unexpected schema/data effects occurred, stop and escalate to the separately verified recovery procedure; code rollback is insufficient evidence of database reversibility. Retain both archives, manifests and recovery materials until acceptance is stable. Do not kill generic Node/Python processes or recursively clean shared private directories.

## Remaining blockers and final recommendation

| Item | Status |
|---|---|
| Complete reviewed release + current-code rollback | **PASS** — artifacts and hashes above |
| Minimal delta / private-data exclusion / provenance | **PASS** — 11 changed, 9 added, 494 unchanged baseline files |
| Node 22 syntax, paths, dependency lock/engines | **PASS**, within the stated static/resolution scope |
| Isolated Linux stdio lifecycle | **PASS** from exact prior tested bytes; OpenCV cap required |
| Current migration state | **PASS at inspection** — 15 applied, 0 pending, lock 0; no migrations run |
| Fresh database + private-data recovery point / restore evidence | **BLOCKER** — not established |
| Matching managed-runtime/API/browser/resource acceptance | **BLOCKER** — not executed |
| Production settings applied / deployed | **NOT DONE**, as requested |

**GO for reviewing/staging these packages. NO-GO for production deployment/activation until recovery and managed-runtime gates are satisfied and deployment is separately authorized.** No production files, configuration, services or business data were changed; source preservation checks and the read-only metadata query evidence are retained with the packaging records.
