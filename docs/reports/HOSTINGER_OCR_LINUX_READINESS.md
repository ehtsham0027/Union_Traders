# Hostinger OCR stdio IPC: Linux compatibility and deployment readiness

Assessed: 27 December 2026, approximately 14:22 PKT. Target: `firms.mzpospro.com`.

## Recommendation

**NO-GO for production activation now. GO for a separately authorized isolated Linux validation.**

The transport is structurally compatible with this Linux account. Fresh checks establish usable absolute executable paths, the expected Python packages, Node-created detached Python sessions and private bidirectional pipes. They do **not** establish successful execution of the new complete OCR worker, Linux descendant termination/scratch cleanup, or behavior under Hostinger's managed application runtime. The current deployment and existing local release ZIP do not contain the new transport. A replacement package must also retain the deployed private-configuration adapter, which is absent from the local source tree.

No application code, production files/configuration, database, existing process or Hostinger setting was modified. No deployment, restart, migration, installation or full OCR job was performed. This Markdown report is the only intended repository change. Short-lived version, syntax and diagnostic processes were started and exited; they did not signal existing application processes or create remote test files.

## Basis and evidence boundaries

Read `HOSTINGER_OCR_IPC_IMPLEMENTATION_REPORT.md`, `HOSTINGER_OCR_IPC_ASSESSMENT.md`, `HOSTINGER_DEPLOYMENT_ASSESSMENT.md`, `HOSTINGER_DEPLOYMENT_STATUS.md`, `HOSTINGER_OCR_INSTALLATION_STATUS.md`, `docs/AGENTS.md`, deployment documentation and actual transport/startup/test source.

The implementation report records Windows results: 262 passing controlled server tests before the final EOF addition, 21 passing final focused tests, seven passing Python tests, native HTTP/stdio extraction, isolated real-API/browser tests, typecheck and build. These remain prior evidence; this assessment did not rerun them or relabel them as Linux results. Earlier reports' missing Tesseract and uninstalled-database observations were subsequently superseded by installation evidence. Their historical sections are not current readiness proof.

Fresh Hostinger CLI 11.1.1 read-only results:

| Item | Observed |
|---|---|
| Application type / package manager | `express` / `npm` |
| Configured Node major / entry | `22` / `server/hostinger.cjs` |
| Build script / output directory | Both null; existing deployment uses precompiled outputs |
| Latest completed build | `01a2b681-109e-765a-a50f-db5e79e71763`, completed `2026-12-27T07:57:36Z` |
| Managed environment keys | Only `DATABASE_URL`; value not displayed |
| Active release files inspected | `hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs/` |
| New IPC files in that release | Neither compiled IPC module nor `stdio_worker.py` exists |

This is deployment metadata and file inspection, not proof that an application process is currently healthy. No website request was issued to wake a managed process, and no production business API was called.

## Linux runtime and source compatibility

| Area | Verified evidence and limit |
|---|---|
| OS/account | Linux `5.14.0-687.66.1.el9_8.x86_64`; SSH UID `963318110`. Managed application UID/environment was not independently instrumented. |
| Node | `/opt/alt/alt-nodejs22/root/usr/bin/node` reports `v22.24.0`, mode 0755. Application requires Node >=20.19.0 and emits ES2022/NodeNext. New compiled IPC service passed this Node binary's `--input-type=module --check`. Full implementation tests used Node 24.13.0 on Windows; Node 22 runtime acceptance remains required. Keep major 22 for this correction rather than combining it with a runtime upgrade. |
| Python | `/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python` reports 3.11.18, mode 0755. Candidate `stdio_worker.py` compiled in memory under this interpreter without executing it or writing bytecode. |
| Python packages | Installed metadata: NumPy 2.3.5, OpenCV headless 4.13.0.92, pdfplumber 0.11.9, pdfminer.six 20251230, pypdfium2 5.8.0, Pillow 12.3.0, FastAPI 0.128.2, Uvicorn 0.48.0. `pdfplumber.utils.exceptions.PdfminerException` is present. No package installation or upgrade is needed for IPC itself. This is not an exhaustive dynamic-library/native-extraction retest. |
| Tesseract | `/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/tesseract/bin/tesseract`, mode 0755, reports 5.5.6 / Leptonica 1.87.0. English data and scanned recognition passed in the earlier installation report. The new worker's language check was not run here. |
| PATH | Noninteractive SSH did not resolve `node` or `python3` through `command -v`. Use existing absolute paths; do not depend on shell activation or default PATH. |
| Worker location | `local-ocr.service.ts:11` resolves `../../../BuildTrack_OCR_V2_4_FINAL/` from both source and compiled service directories. Preserve `server/dist/services/` and the engine directory as siblings under the project root. Worker starts with `-u stdio_worker.py` and that engine directory as cwd; the script needs read permission, not a shebang/executable bit. |
| Session isolation | Node uses `detached: true` on POSIX (`ocr-ipc.service.ts:35`). A fresh in-memory Node probe spawned the installed Python and asserted child PID = PGID = SID, private pipe round trip of 1,024 bytes, no stderr and exit 0. Python successfully invoked signal 0 on its own group, which checks visibility/permission without terminating anything. |
| Process cleanup | POSIX APIs `setsid`, `getpgrp`, `killpg`, `getuid` exist. Python only calls `setsid()` if not already a process-group leader (`stdio_worker.py:153`), so Node's detached spawn does not cause a redundant normal-path call. Node kills its owned negative PID group on failure/close; Python reacts to parent EOF during extraction with group termination. Actual SIGKILL/EOF-with-Tesseract behavior and cleanup have **not** been executed on Linux for this implementation. API presence/signal 0 is insufficient evidence for that gate. |

The test probe did not start HTTP, import application startup, load production environment values, access the database or execute the OCR engine. It proves SSH-context process/pipe primitives, not Passenger policy or the full authenticated IPC protocol.

### Permissions, temporary storage and cleanup

Current private configuration is `app-private/production.env` mode 0600; its parent, `app-private/data` and account-visible `/tmp` are mode 0700 and owned by the SSH UID. Metadata/`os.access` reports directory read/write/search access for that UID. No write or durability probe was performed. `/tmp` filesystem free space is host-level information and does not establish this account's quota.

`OcrIpcWorker.start()` uses `os.tmpdir()` unless a test supplies `scratchBase`, creates a generated `uts-ocr-ipc-*` directory and applies 0700 (`ocr-ipc.service.ts:32`). Production manager does not supply `scratchBase`; no `TMPDIR`, `TMP` or `TEMP` override was found among inspected private settings. Confirm the effective temp directory from the managed runtime during staging instead of assuming SSH and Passenger views match.

Python rejects a symlink, wrong owner or group/world-accessible session root (`stdio_worker.py:74`). Per-job PDF is 0600. `tempfile.tempdir` and child temporary-directory environment variables point into the owned root (`stdio_worker.py:258`), containing engine crops and Tesseract listings. Normal completion removes job files before publishing a result; Node removes the session root after child close. Forced termination skips Python `finally`; Node cleanup and parent-EOF handling therefore need real Linux tests. Whole-account/machine termination can still leave private scratch. Do not scan or delete unrelated `/tmp`/application uploads as a recovery action.

### IPC compatibility and security

The protocol is OS-neutral: 4-byte big-endian header length, UTF-8 JSON header <=8 KiB, raw PDF <=25 MiB, encoded result <=10 MiB, validated request ID/generation and fresh per-worker token. Node performs bounded allocation and 64 KiB writes with backpressure. Python uses binary streams and constant-time token comparison; no socket or Uvicorn server is required. Stdout is redirected away from engine diagnostics before imports, with a separate protocol descriptor. Node drains stderr without publishing its contents.

Source review confirms one active extraction, immediate busy rejection, startup 30 seconds, request 180 seconds including pipe I/O, restart delay 15 seconds, shutdown force-stop trigger seven seconds, no automatic replay and no automatic external fallback. Review flags remain mandatory. See `ocr-ipc-protocol.ts:1`, `ocr-ipc.service.ts:97`, `stdio_worker.py:40` and `stdio_worker.py:147`.

These design controls do not depend on Windows Job Objects; that supervisor is bypassed on Linux. The actual bounded/authenticated full-worker exchange remains an unexecuted Linux acceptance item. Multiple managed Node processes create multiple workers; concurrency is per Node, not an account-wide OCR queue.

## Existing configuration and package requirements

The deployed adapter reads the fixed private environment file using dotenv, fails closed on read error, then imports `./dist/index.js`. Its SHA-256 is `87448fb460b6216cfdd255c3e8b6a5d327dd9648c6787266ced2bf0ed99d678b`. It does not override pre-existing process environment values. Keep this adapter and entry setting; `server/app.cjs` alone does not load the private file.

Inspected non-secret private settings are:

```text
OCR_MODE=local
OCR_PYTHON=/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python
TESSERACT_CMD=/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/tesseract/bin/tesseract
PRIVATE_DATA_DIR=/home/u963318110/domains/firms.mzpospro.com/app-private/data
OPENBLAS_NUM_THREADS=1
OMP_NUM_THREADS=1
OMP_THREAD_LIMIT=1
```

`OCR_LOCAL_TRANSPORT` is absent: a new release would still choose HTTP until explicitly configured. The only future transport-setting addition is `OCR_LOCAL_TRANSPORT=stdio`; preserve the other settings and secret values. Do not copy the masked `DATABASE_URL` into a replacement request or change database connection handling. No environment value containing a password, token or encryption key was output.

### Package checklist

The original local ZIP `artifacts/releases/Union_Traders_Server_2026-12-27_115851.zip` still hashes to `e11c9936a95479408567e39319824ae6dcc4594103d3370ff0e1edde5d8f63a1`; it contains neither IPC modules, Python entry nor the subsequently added Hostinger adapter. It is **not** a ready stdio release. The historical deployment report records the adapter-enhanced archive hash `2b776dbf77c5a29ff44b8cd4197f544d724d80cbb2a9b82a8025e7c5a0649044`; availability of that original archive was not established here. Preserve the actual deployed code/adapter as the rollback baseline.

A future reviewed archive must retain the complete known deployed layout and replace/add only the transport implementation:

- Replace compiled `server/dist/config/env.js`, `server/dist/services/local-ocr.service.js`, `server/dist/services/ocr.service.js`; include corresponding reviewed source/maps/declarations consistently if shipping them.
- Add `server/dist/services/ocr-ipc.service.js`, `server/dist/services/ocr-ipc-protocol.js` and `BuildTrack_OCR_V2_4_FINAL/stdio_worker.py`.
- Preserve the actual `server/hostinger.cjs`, root/frontend `dist/`, other backend output/workers, assets/fonts, migrations, package manifests/lockfile and unchanged engine/helpers/HTTP entries. No runtime dependency addition is required by IPC. Do not sweep unrelated dirty-working-tree changes into this release.
- Exclude `.env`/private configuration, encrypted database configuration, business files, uploads, backup keys, local `node_modules`, Windows virtual environments, Python caches and test output. Keep existing Linux Python/Tesseract outside the replaceable release; Hostinger installs Node dependencies for Linux. Do not run `ocr:setup` as a build script.

Provenance of candidates inspected: `stdio_worker.py` SHA-256 `486417d8c4afe74e2417489c8066b9627549fe9c10798fa3f1242ecfd97a2d4a`; compiled IPC service `42acd7e3eb2473b23629215ad30b1caba148edf89384fa959a2eae5446a62e06`; compiled protocol `a4e81d613b4ac50a7cb1f92c0cf5a55e12b04803cffea40d76e75d0ba8c4bd97`. Re-hash the eventual complete archive; no new deployment ZIP was produced by this assessment.

## Can isolated Linux validation be safe?

**Yes, without starting the website or touching production data, provided it is explicitly isolated.** Prefer a separate Linux CI/staging machine first. An SSH-only test directory outside `public_html`, `hbuilds`, `app-private` and `ocr-runtime` can then test this host's restrictions. Same-account testing shares CPU/memory/process quota with production and cannot promise zero performance impact; run sequentially during an agreed quiet period with bounded fixtures and stop on resource pressure.

Do not start a second application via `server/app.cjs`, `server/hostinger.cjs`, `server/dist/index.js`, `npm start` or production `.env`: startup calls `migrateInstalledApplication()` before OCR (`server/src/index.ts:6`). Instead, stage only transport modules, tests, engine/helpers and synthetic fixtures, with an ESM package marker as necessary. Import `OcrIpcWorker` directly from the staged compiled module. It depends only on Node built-ins and the staged codec. Reuse the installed Python/Tesseract read-only. Give the harness an empty/sanitized environment, fresh test channel credentials, a unique private scratch base and no production database/private-storage configuration.

Future Linux validation must establish:

1. Node 22 framing/fault/busy/backpressure/generation/timeout/restart regressions. `server/tests/ocr-ipc.test.ts` is socket/DB-independent. Install its test tooling only in the isolated directory or use prepared compiled tests; never modify live `node_modules`.
2. Python protocol and no-document security checks. With a staged copy and sanitized environment, `python -B -m unittest -v test_stdio_worker.ProtocolTests test_stdio_worker.NativeWorkerTests.test_authentication_errors_invalid_pdf_and_private_cleanup test_stdio_worker.NativeWorkerTests.test_malformed_or_incomplete_channel_exits` requires no business PDF or database.
3. Authenticated hello/ping, multiple actual synthetic scanned extractions through the persistent compiled Node worker, mandatory review, exact amounts/Unicode, no HTTP calls, resource measurements and scratch removal. Compare to direct unchanged-engine output.
4. Parent EOF/crash and request timeout **while a positively identified owned Tesseract descendant is active**; require descendant exit, no scratch, readiness invalidation and fresh-generation recovery. Only test-owned PIDs/groups may be signaled. Previous `/proc` restrictions may prevent the existing Python test's descendant discovery; inability to observe cleanup is an inconclusive gate, not a pass. Use an isolated companion PID-reporting harness or a staging host with permitted observation; do not weaken assertions or inspect protected production processes.
5. Repeated cycles, a slow bounded scan, two independent Node workers and declared maximum payload/response boundary tests. Do synthetic/fake stress first on separate CI; avoid maximum OCR load on the live account without an agreed resource budget.
6. Real API/permissions/review/browser tests in a separate staging application with a generated isolated database and private data directory. The existing `test:ocr:api` creates/drops a database and must **not** run against production credentials. Do not enable remote tests by pointing general test variables at the live database.
7. Managed-runtime acceptance on a staging site/app matching Node 22, adapter, environment precedence, path visibility and request limits. SSH cannot prove this. If no separate managed staging app exists, this remains a deployment prerequisite rather than permission to repoint the running site.

The standard `npm run test:ocr` intentionally runs HTTP as well as stdio, and `ocr-transport.test.ts` opens a local HTTP mock. Known Hostinger loopback failures may make those HTTP cases fail here; run those unchanged on Linux CI with working loopback and run a specifically selected stdio harness on this host. Do not misreport an HTTP failure as a stdio failure or hide it by weakening the permanent tests. Sample-based Python/native suites also require vetted sample PDFs; do not upload private production documents merely to satisfy fixture paths.

Only metadata, in-memory syntax compilation and the small detached pipe probe were performed during **this** assessment. No staged files, scratch directories, native OCR test jobs or generated database were created remotely.

## Remaining blockers

| Priority | Blocker / exit criterion |
|---|---|
| Release gate | Complete worker's Linux timeout/EOF/process-tree/scratch behavior has no executed evidence. Pass the isolated tests above. No confirmed Linux code defect is established by inspection alone. |
| Release gate | Managed runtime may differ from SSH: effective UID, temp permissions, detached-child policy, worker count, CPU/memory caps and reverse-proxy request duration are unverified. Pass matching managed staging acceptance and record limits. SSH `ulimit -u` = 2,059,150 and `ulimit -n` = 8,192 are not account LVE/Passenger guarantees. |
| Packaging | Existing ZIP is stale and missing adapter/IPC. Produce a minimal audited, hashed complete package and a usable previous-release rollback package; do not deploy the broad local working tree. |
| Preservation | A fresh recoverable code/private-files/database recovery point and restore procedure must be confirmed by the operator before any later deployment. Windows-only backup features are not a Linux recovery solution. No backup was created or activated here. |
| Startup | All 15 local migration files match deployed file hashes; no transport migration is needed. This does not establish applied DB state. Earlier zero-pending evidence is historical. Obtain a separately authorized read-only current migration-state check before restart; abort if unexpected pending work is found. |

## Exact future deployment sequence — not executed

Proceed only after the release gates pass and deployment is separately authorized. These steps include writes/restarts and are instructions for that future operation, not actions taken here.

1. Record current build/settings/environment key inventory, adapter hash, code manifest, existing encrypted connection file and durable private-file locations. Preserve a verified recoverable previous release and a consistent database/private-file recovery point using an approved Linux-compatible procedure. Preserve the matching encryption key privately. Do not reset/install the database or copy secrets into the release.
2. Complete isolated Linux and managed staging acceptance. Record timings/peak resources and the account's effective request/process/memory limits. Verify new worker startup within 30 seconds and real upload completion within both platform and 180-second application limits.
3. Prepare and audit the minimal prebuilt full archive described above. Retain the adapter, Node major 22, unchanged migration hashes and unchanged commercial/frontend assets. Confirm expected engine-relative paths by unpacking locally; hash both new and rollback archives. Do not deploy directly from unreviewed local build output containing unrelated changes.
4. Perform the separately authorized read-only live migration check. If pending migrations or unexpected source/data drift exist, stop; deployment authorization for OCR does not authorize unrelated schema changes. Confirm the recovery point is usable and schedule a quiet cutover; assume deployment is not guaranteed zero-downtime.
5. Upload the reviewed archive using Hostinger's supported private deployment-upload mechanism and record its server archive path. Do not manually overwrite `public_html`, the current release, private storage or Python runtime. No secret files belong in the archive.
6. Deploy the new code **with the existing absent/HTTP selector first**, preserving current configuration. Use Express, runtime Node, major 22, npm, root at archive root, entry `server/hostinger.cjs`, no build script and no output directory. This provides a code-readiness checkpoint before enabling the new transport; OCR still has the known old HTTP limitation at this point.

   The inspected CLI supports this form, with a separately prepared non-secret `source-options.json` containing the actual uploaded `archive_path` and deployment `message`:

   ```text
   hostinger hosting nodejs start-build firms.mzpospro.com --node-version 22 --runtime node --app-type express --package-manager npm --entry-file server/hostinger.cjs --source-type archive --source-options @source-options.json --no-input
   ```

   Omit `--build-script`, `--output-directory` and `--root-directory`; the root manifest is at archive root. CLI help states required settings are not inherited automatically on every build. It also warns successful deployment replaces website contents: execute only after preservation and explicit deployment authorization. No `--overwrite` flag is needed for this archive mode.

7. Poll the returned build UUID, then read runtime logs and perform authorized read-only website checks. Require the adapter to load the existing private configuration, no unexpected migration activity, installed application state, existing data visibility, login/permissions and normal document functions. If code startup fails, use the code rollback below rather than trying installation/reset.
8. Privately preserve the current production environment file outside public serving and confirm mode 0600. Add only `OCR_LOCAL_TRANSPORT=stdio` to that existing file; retain `OCR_MODE=local`, absolute executable paths, thread limits and every unrelated setting/secret. Do not replace the managed environment collection or add a conflicting managed selector; dotenv does not override it.
9. Apply the change through the normal authorized restart: `hostinger hosting nodejs restart-application firms.mzpospro.com --yes`. Restart success alone is not acceptance. Require a fresh `Bundled BuildTrack OCR ready (private stdio service).` after authenticated handshake; no token/frame/document logging.
10. Verify an authenticated **synthetic** scan through the managed API/UI: expected rows/amounts, review required, no auto-post/save, forbidden/restricted access denied and non-OCR workflows intact. Production OCR routes may create audit or temporary-upload state, so this is a separately authorized post-deployment smoke test, not read-only assessment work. Do not create a bill or alter a real master record as a probe. If end-to-end testing cannot be safely authorized, do not certify production OCR acceptance.
11. Observe a controlled restart and subsequent synthetic extraction to confirm persistence of private configuration/data and correct worker lifecycle. Record the new archive/build hashes and results; retain previous release/recovery materials. Do not enable scheduled backups or change unrelated configuration as part of OCR activation.

## Exact future rollback sequence — not executed

1. On OCR-specific failure, stop new test uploads and preserve sanitized diagnostics/build IDs. Do not automatically replay failed requests or introduce an external provider.
2. Remove the newly added private `OCR_LOCAL_TRANSPORT` line, or set it to `http`, without replacing unrelated settings/secrets. If an overriding managed selector was introduced despite the plan, correct only that selector using the approved managed configuration mechanism. Keep file mode 0600.
3. Restart with `hostinger hosting nodejs restart-application firms.mzpospro.com --yes`; verify core application/login/data/document behavior. This restores the previous HTTP behavior and manual entry. **It does not repair the existing Hostinger loopback OCR failure.**
4. If the new code itself fails or affects other functions, redeploy the preserved complete pre-IPC release including the private-env adapter through the same supported archive method/settings. Use the preserved rollback archive's actual path in a separate source-options file, poll its build and verify core behavior. Do not assume a one-click historical rollback exists, and do not use the original local ZIP without adding/verifying the adapter.
5. No database/schema rollback belongs to this transport change. Retain all current business records, encrypted connection configuration, uploads and keys. If unexpected startup migration/data effects occurred, stop and escalate to the independently verified recovery procedure; do not drop/restore production opportunistically.
6. Investigate/clean only positively identified test/session scratch after its owner has exited. Never use broad process-name kills or recursive deletion of shared/private application directories. Retain failure evidence and the failed build for diagnosis.

## Execution and preservation record

Read-only CLI calls: `version`, `hosting nodejs --help`, `build-settings`, `list-builds --per-page 3`, `list-environment-variables` reduced to names, and command help for list/build/restart capabilities. No invocation of `start-build`, restart or environment replacement occurred beyond `--help`.

SSH used authenticated `BatchMode=yes`, connection timeout and (after the initial metadata connection) explicit `StrictHostKeyChecking=yes`. Reads covered OS/account identity, executable versions/modes, selected non-secret environment settings, package metadata, directory permissions, source/adapter/migration hashes, file presence, resource-limit metadata and available disk space. Python reads used `-B`/no bytecode. Candidate source was streamed into memory for syntax compilation; it was not installed or executed. A disposable detached Node/Python pipe probe exchanged only synthetic bytes and exited normally, with no scratch writes or existing-process signals.

Private environment SHA-256 before/after the relevant reads was identical: `3c8f2169aa190e21e9ad9516af030e6b306776267e0fb7df68275b90b4c4c3ad`. Deployed extraction/HTTP/startup hashes match the preceding implementation evidence; all 15 deployed/local migration-file hashes match. No database connection/query was made. This is bounded preservation evidence, not a full database or whole-account before/after snapshot. No credentials, live financial records, keys or encrypted connection-file contents were disclosed.

**Final decision: NO-GO for activating production stdio today; GO for isolated Linux validation and preparation of a reviewed release.** The remaining gates are executed full-worker Linux lifecycle evidence, matching managed-runtime/resource acceptance and a complete preservation/rollback-ready package.
