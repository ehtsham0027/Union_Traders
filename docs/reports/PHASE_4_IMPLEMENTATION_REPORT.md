# Phase 4 Implementation Report

Date: 27 December 2026, Asia/Karachi.

## 1. Implemented functionality and scope

Implemented **Database Backup & Recovery** at `#/database-backups`, restricted to active Super Admin sessions. The latest database-only instructions supersede the source/configuration/private-file packaging recommendations in the earlier assessment. No application-source, configuration or filesystem attachment backup was implemented. All actual database values remain complete, including any BLOB/base64 values already stored as database records.

Features: manual full backup; standalone scheduled runner; encrypted genuine ZIP; integrity verification and download; paginated operation history; creation/version/size/checksum/verification metadata; failed/interrupted/missed job recording; 180-day retention with last-good protection; password-confirmed empty-target restore preflight/execution; and verified archive import for downloaded packages or lost local catalogs. External file loss is disclosed in the UI and recovery instructions.

Read the assessment and Phase 3 correction report, then inspected actual backup/restore, operations, database/configuration, startup/migration, auth/audit, financial and UI sources. Existing finance, allocation, document rendering and legacy full-backup services remain authoritative and unchanged. No migration or accounting workflow was added.

## 2. Changed files and dependencies

Existing files modified:

- `package-lock.json`: pinned ZIP dependency lock entries.
- `server/package.json`: JSZip dependency and standalone `db-backup` command.
- `server/.env.example`: commented destination/key/native-tool configuration examples only. Active `.env` was not edited.
- `server/src/routes/business.routes.ts`: mount authenticated database-backup routes.
- `server/src/services/audit-query.service.ts`: explicitly hide global backup/recovery events from employees, including alternative activity projections.
- `src/App.tsx`, `src/types.ts`, `src/components/Sidebar.tsx`: Super Admin page/navigation registration.

New application and test files:

- `server/src/services/database-backup-format.service.ts`: versioned ZIP/GCM/manifest and row/schema proofs.
- `server/src/services/database-backup-key.service.ts`: Windows DPAPI, offline escrow provisioning/import and storage ACL handling.
- `server/src/services/database-backup-native.service.ts`: compatible MariaDB tools, protected option files, object inventory, isolated preflight and FK validation.
- `server/src/services/database-backup.service.ts`: exclusive runner, durable journal, capture, verification, catalog import, scheduling/retention and isolated restore.
- `server/src/services/database-backup-task.service.ts`: Task Scheduler XML generation only.
- `server/src/cli/database-backup.ts`: standalone operations without server startup/migrations.
- `server/src/routes/database-backups.routes.ts`: Super Admin API, reauthentication and sanitized auditing.
- `src/pages/DatabaseBackups.tsx`: existing React components/classes, typography and navigation.
- `server/tests/database-backups.test.ts`: generated-database regression/fault/authorization tests.
- `tests/database-backups-ui.mts`: real-API Super Admin and restricted browser acceptance.
- `DATABASE_BACKUP_RECOVERY.md`: provisioning, task preparation, recovery and cutover runbook.
- This report.

Added direct dependency: **JSZip 3.10.1**, pinned exactly. No cloud, queue framework or financial/reporting dependency was added. No business-schema migration was introduced. Existing legacy `backup`, `backup:verify` and `restore:empty` commands remain unchanged.

## 3. Backup format, consistency and encryption

The native dump explicitly uses single-transaction, quick streaming, complete single-row INSERTs, ordered primary keys, binary hex, UTC, triggers, routines and events. No live database-file copy is used. A MariaDB backup-stage connection blocks DDL during capture; it does not enter BLOCK_COMMIT. Concurrent InnoDB DML remains available, and the regression verifies a coherent pair of counters updated together while capture runs. Non-InnoDB base tables fail closed. DDL exclusion is server-wide; deployment/migrations on the instance must be scheduled outside capture. [MariaDB backup-stage behavior](https://mariadb.com/docs/server/reference/sql-statements/administrative-sql-statements/backup-commands/backup-stage).

Archive entries are exactly `header.json` and `database.gcm`, in a real STORE-method ZIP. SQL and detailed database manifest are gzip-compressed and AES-256-GCM encrypted. Fresh random IVs, authenticated format/key-ID metadata and authentication tags are used through Node's existing crypto implementation. The public header contains no SQL, credentials, schema/customer identities or key bytes. Whole-archive and ciphertext SHA-256 checksums supplement authentication. Full GCM authentication completes before decompression/parsing/import.

The encrypted manifest records actual creation time, source DB version/name, scope, SQL length/hash, all base-table row counts/content proofs, schema proof, object inventory and migration names. Row proofs preserve exact SQL representations, including large decimals, binary data, dates and financial history. The schema proof normalizes auto-increment counters and excludes dump session settings; it is not a replacement for the authenticated whole SQL checksum. Objects are restored with the native client and checked by inventory plus target re-dump.

The new independent 256-bit key is protected with DPAPI CurrentUser and restricted Windows file ACLs, with a separately provisioned offline recovery-key escrow. It does not reuse APP_ENCRYPTION_KEY. Keys are never packaged. Sensitive temporary SQL/client option files stay in restricted staging, never on command lines, and are removed after completion or the next exclusive recovery from a dead runner. Configuration/key material and external files remain a separate recovery responsibility. Review explicit destination ACLs and use encrypted disks/offline media operationally.

ZIP central-directory entry counts, names, STORE sizes, CRC, payload hash, GCM and manifest are checked. There is no arbitrary archive extraction. SQL/archive limits are 256 MiB, decompression is bounded, and creation requires 1 GiB free staging space. Encryption and verification complete before exclusive same-volume hard-link publication. Partial staging is not listed as a successful backup. An orphaned fully published ZIP can be authenticated/imported through the trusted CLI. [JSZip archive loading documentation](https://stuk.github.io/jszip/documentation/api_jszip/load_async.html).

## 4. Scheduling and retention

The standalone `scheduled` command runs without the web listener and does not import application startup or invoke migrations. The regression stops the listener, runs the real CLI and checks migration history remains unchanged.

Task XML specifies daily **02:00 Asia/Karachi**, explicit UTC+05:00 boundary, logged-off identity configuration, StartWhenAvailable, WakeToRun, IgnoreNew, bounded retries and execution limit. Generated XML uses UTF-16 with BOM and is accepted by the installed Windows Task Scheduler COM parser. The generator only writes an XML file: **no task was installed, registered or activated**. Actual logged-off/overnight execution is an activation acceptance step, not claimed here.

A process/host ownership lock excludes capture, verify, import and restore operations across runners. Live owners reject overlap; dead owners are claimed safely, unfinished jobs become failed/interrupted, and abandoned staging is cleaned. An incomplete/unknown lock requires operator inspection rather than unsafe deletion. Scheduled-slot idempotency avoids duplicate successful runs. Missing prior slots are journaled, bounded to the retention horizon; first invocation marks yesterday as unobserved/missed. Catch-up captures the actual current state, never fictitious historical data.

Successful packages receive **180 elapsed days from actual creation**, independently of late scheduled slots. Exactly 180 days remains protected. Older packages become eligible only after a new successful replacement has been reauthenticated. The replacement itself is excluded; failed backup runs never prune the last recovery point. Retention failure is recorded separately without relabeling a verified published backup as failed. Insufficient space and DB/tool/key failure do not publish or free space by deleting retained backups.

The local per-job journal works while the source DB is unavailable. Available database auditing mirrors events with existing sanitization. Journal retention is separate from archive retention. The UI displays the policy's next run and explicitly identifies Windows task activation as operator-managed, rather than asserting registration exists.

## 5. Restore and recovery

Restore verifies the catalog checksum, ZIP, key, authentication and manifest before executing SQL. Targets must be separate, existing, completely empty, nonsystem databases on the configured server. Case-insensitive active-schema checks and a target advisory lock plus execution-time emptiness recheck prevent accidental active/nonempty imports. Server event_scheduler must be OFF for restoration, avoiding premature execution of recovered events. No global setting is changed automatically.

The native importer restores complete database objects. Qualified source identifiers are rebased without rewriting SQL string values. A fresh target dump must match table counts/content proofs, schema proof, migration history and object inventory; explicit FK orphan checks follow. Financial records are preserved exactly; authoritative CAB/OBB services are compared in tests, with no report-only adjustments or balance reconstruction.

MariaDB DDL cannot be rolled back transactionally. A failed import leaves an isolated failed target, never a successful or active installation. Retry requires another empty target; no active overwrite or automatic cutover is offered. Downloaded ZIPs can be authenticated and cataloged on a replacement installation using `db-backup import`, even if the original journal is unavailable. An authorized recovery/control installation supplies the Super Admin API when the old business DB is lost.

Restoration intentionally retains every database record, including sessions/reset tokens and operational state, until validation. **Before exposure**, the controlled maintenance procedure must revoke copied sessions/reset tokens, clear stale leases/migration locks and expire review confirmations with existing recovery semantics, then validate matching source/migrations and external files. These are explicit audited operational/security steps, not silent financial edits. The new workflow never restores uploaded files or regenerates historical immutable PDFs. See [the recovery runbook](DATABASE_BACKUP_RECOVERY.md).

## 6. Permission and audit matrix

| Operation | Super Admin | Employee / firm export / Reports / Backup or Restore checkbox |
|---|---|---|
| Status, history, manual backup, verify | Active authenticated session | Denied |
| ZIP download | Session rechecked after verification; audited | Denied |
| Restore preflight | Active role and current password; rate limited | Denied |
| Isolated restore | Same checks plus explicit confirmation and empty-target guards | Denied |
| Global backup/recovery audit/activity details | Allowed | Explicitly filtered |
| Key provisioning, archive import, task XML | Trusted Windows operator; protected filesystem/key access | No application grant supplies OS access |

Existing same-origin cookies/CORS and JSON request protections remain; backup mutations explicitly reject cross-site fetches. Restore password attempts are rate limited. API errors never return raw native stderr, SQL, credentials or key bytes. Job failures expose sanitized operational information. Audit/journal events cover starts, successes, failures, interruption, missed slots, retention deletion/failure, verification, archive import, preflight and download. Local administrator/key custodian remains a trusted role.

## 7. Verification and exact results

| Command/check | Executed result |
|---|---|
| `node --import tsx --test tests/database-backups.test.ts` (server directory, final focused run) | **8 passed, 0 failed, 0 skipped**, exit 0; 100,780.4033 ms. |
| `npm test` (server directory, external execution copy) | **233 passed, 0 failed, 0 skipped**, exit 0; 528,604.205 ms. Includes finance/payment/report/auth/audit/migration/concurrency/reconciliation and legacy backup regressions. |
| `node --import tsx --test --test-concurrency=2 tests/*.test.ts` (execution-copy server) | Repeated complete suite: **233 passed, 0 failed, 0 skipped**, exit 0; 772,274.4104 ms. |
| `node --import tsx tests/database-backups-ui.mts` | Final Super Admin/restricted backup browser run **PASS**, exit 0; real ZIP download and isolated restore, no browser JavaScript errors. |
| `node --import tsx tests/ui-acceptance.mts` | Full existing real-API browser acceptance **PASS**, exit 0. |
| `node --import tsx tests/phase1-restricted-ui.mts` | Restricted-user acceptance **PASS**, exit 0. |
| `node --import tsx tests/phase3-ui-acceptance.mts` | Five reports, PDF/XLSX, dishonour, mobile and restricted exports **PASS**, exit 0. |
| Compiled `database-backup.js task-xml <external-file>` and Windows Task Scheduler COM XML assignment | **PASS**; valid UTF-16 template, no registration/activation. Also covered by the Windows regression. |
| `npm run typecheck` | Final run **PASS**, exit 0. |
| `npm run build` | Final frontend/backend build **PASS**, exit 0; large-chunk advisory only. |
| `git diff --check` | **PASS**, exit 0; existing line-ending normalization warnings only. |

The complete suites were exercised during implementation. The final focused run additionally covers the final exact-age retention boundary and native end-of-options guards. Subsequent frontend-only history-header cleanup was checked by the final typecheck/build and browser run. No financial, allocation, migration or commercial-rendering source changed between these checks.

Evidence directory: `C:\Users\hp\AppData\Local\Temp\uts-phase4-implementation-4528c4ce8fc54b19a30b12693310a317`. Final focused log: `focused-release.log`; full logs: `full-server.log` and `full-server-final.log`; final browser log: `browser-backups-closure.log`; other browser logs use `browser-<test-name>.log`; final compile logs: `typecheck-closure.log`, `build-closure.log`. Each command has its matching `.exit` result. Super Admin and restricted screenshots are under `execution/artifacts/phase4-backups/` and were visually inspected for inherited layout and access boundaries.

Tests use generated isolated database names and temporary private/destination/key directories. Full server and existing browser runs use an external execution copy with shared dependencies; generated Studio samples/artifacts do not overwrite repository originals. Expected negative authorization and synthetic native failures may produce sanitized stderr; assertions and exit codes determine results.

Regression evidence includes full database object round-trip (view/routine/trigger/disabled event), extra non-uts table, large DECIMAL and binary/Unicode/newline values, complete financial rows, authoritative balances, concurrent snapshot counters, encrypted-only ZIP entries, wrong-key/tamper rejection, archive import without its original catalog, paginated history, exact retention boundary and actual deletion, disk-full simulation, source DB unavailable, live/dead locks, partial import, nonempty retry rejection, standalone listener-stopped scheduling, unchanged migration history and direct API authorization/disclosure checks.

During development an initial test-only leaked connection kept a completed test process open; it was closed and the rerun exited normally. Browser locator and task XML encoding issues were reproduced and corrected. Final results below distinguish actual execution from operational prerequisites; no production scheduled run or clean-host drill is claimed. Build emits the existing large-chunk advisory. `npm audit --omit=dev` reports three existing ExcelJS/unzipper/uuid advisories (two high, one moderate); these are recorded, not remediated through unrelated dependency downgrades. JSZip is not a finding in that audit.

## 8. Active database and source preservation

A separate read-only client captured before/after/final consistent snapshots, hashed sorted logical row content in memory and rolled back. **All 55 active table counts/content hashes match**, including migration bookkeeping. **All 24 inventoried private/configuration files match byte-for-byte**, including active .env, encrypted DB configuration, existing encrypted backups, retained uploads and Studio assets. No raw customer rows were saved in preservation evidence.

Compared the 1,121-file source baseline established by the preceding assessment: **1,114 files remain byte-identical**; the seven changed inventoried files are exactly the authorized package/router/audit/navigation/type changes listed above. The comment-only `.env.example` addition is separately listed because sensitive `.env*` files were excluded from that source inventory. No original file is missing. The pre-existing uncommitted worktree was preserved; this report does not claim those earlier changes as Phase 4 work.

Final application, migration and test source bytes match the external execution copy. Generated commercial test artifacts stay in that copy. Evidence: `final-preservation.json`, `source-original-comparison.json`, `active-before.json`, `active-after.json`, `active-final.json` and `production-activation-check.json`. The final SQL/private-file equality was checked after all tests finished. Windows inspection found **zero Union backup tasks**, and neither the active-installation DPAPI key nor its database-backup destination was created.

No active database reset, migration, restore, real master mutation, production key creation or task activation occurred. Existing commercial rendering, Studio, financial/allocation/reconciliation services and migrations were not edited. No report snapshots, historical replay, incremental chain, cloud integration or new financial workflow was introduced.

## 9. Known limitations and production activation requirements

- Database-only recovery cannot recover filesystem uploads, images, fonts, preserved PDFs, source/configuration or keys. DB file references remain and must be checked before cutover.
- Provision destination media, key escrow, least-privileged accounts and reviewed NTFS permissions explicitly. Same-disk partitions and always-connected writable media do not protect against device loss/ransomware.
- InnoDB-only online capture; 256 MiB SQL/archive and 1 GiB free-space guard. Larger databases need a reviewed streaming format/resource plan before reaching the limit. Native tools must be installed and compatible.
- Matching native/tool/source/migration versions are required for reproducible restore proof and safe startup. No automatic upgrade or schema repair occurs.
- Restore requires an authenticated Super Admin control installation and an empty target with event_scheduler OFF. Copied security/lease state must be reset during the documented maintenance cutover. No automatic live switch exists.
- Generated task XML has been parsed, and standalone scheduling logic/CLI tested. Actual task installation, overnight/logged-off execution, Windows wake/autostart, destination availability and unattended retries must be verified after explicit authorization. The app does not install a scheduler or send external alerts.
- Current binary logging is OFF: no PITR. Daily loss can approach 24 hours plus failures; RTO/clean-host recovery is not certified by same-host isolated restores. Perform a timed recovery rehearsal and regular drills with escrowed keys and separately retained external files.
- Journal/audit mirroring is best effort during DB outages; the durable operational journal remains outside the business DB. Unknown lock ownership/corrupt local metadata requires operator review. No claim of administrator-proof immutable logging or secure physical erasure is made.

## 10. Closure readiness

**Implementation closure recommendation: CONDITIONAL PASS for production activation; executed local functionality/regression checks PASS.** Database-only capture/recovery, administration, authorization, scheduling logic, retention, corruption handling and compatibility regressions passed. Existing financial and commercial behavior was preserved.

The conditions are operational: explicitly provision/review storage, credentials/ACLs and offline escrow; authorize and install the reviewed task; prove logged-off/overnight execution and monitoring; and rehearse clean-host recovery plus controlled cutover, including separately recovered external files. Those steps were intentionally not activated or represented as completed. No confirmed defect remains in the executed checks; the bounded/platform/recovery limitations above remain explicit.

Production activation remains a separate explicitly authorized operation. No task activation, active database change or work beyond this database-only Phase 4 implementation was performed. Stop at this report.
