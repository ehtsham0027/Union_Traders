# Phase 4 Backup Architecture Assessment

Assessment dates: 26-27 December 2026, Asia/Karachi. **Read-only assessment. No Phase 4 implementation.** This Markdown report is the sole repository addition. No backup containing active customer data, restore, application startup, migration or configuration/scheduler change was performed.

## 1. Executive summary

**CONDITIONALLY READY for implementation; automated production backup/recovery is not yet certified.** Existing encrypted backup and empty-target restore code are useful foundations, but scheduling, retention, source/configuration packaging, Windows key/ACL controls, monitoring and rehearsed disaster recovery remain missing.

Recommend a standalone Node operations runner under Windows Task Scheduler at **02:00 Asia/Karachi daily**, independent of web-process uptime. Use independent full logical MariaDB dumps plus matching private files, application source/build and protected recovery configuration. Publish a verified true ZIP containing an authenticated encrypted payload; sensitive SQL/configuration/manifests remain encrypted. Keep 180 days, store on a separate physical local device, and rotate a disconnected encrypted second copy. Super Admin-only access; restore into a separate empty database/file tree before explicit offline cutover.

The installed database is only 7.30 MiB allocated and private files are 57.30 MiB. Full daily packages are simpler and safer than incremental chains at this size. Binary logging is disabled: **current point-in-time recovery is unavailable**. Daily recovery loss can approach 24 hours when all runs succeed, and becomes longer after missed/failed jobs.

## 2. Existing backup/recovery foundations

Read Phase 1/2 correction and Phase 3 implementation/closure/correction reports as context; actual source and installed observations determine this assessment. Previous reported test passes are historical evidence, not newly executed certification.

| Foundation | Actual behavior | Remaining gap |
|---|---|---|
| [Backup service](../../server/src/services/backup.service.ts) | Captures `uts_*` CREATE statements, columns, rows and referenced PO/Studio files transactionally. v4 JSON/gzip/AES-256-GCM `.enc`; reads v2/v3/v4. | Not ZIP; no source/env/config package, schedule, retention, disk checks or catalog. Entire rows/base64/compression/encryption are accumulated in memory; synchronous gzip blocks its process. |
| Snapshot validation | Locks existing Studio asset/artifact rows, collects referenced uploads/assets/ready PDFs and checks ownership/hash/print/plan graphs. | Application-specific locking is not a general DDL/deployment/file snapshot protocol. Does not capture unreferenced files or non-`uts_*` objects. |
| Publication | Exclusive filename with requested restrictive mode. | Direct final-name write, without staged fsync/verification/atomic publication. A crash can leave a partial final-looking archive. Windows ACLs require explicit handling. |
| Read/verify | GCM authentication, format/decompression and Studio/print/plan checks. | No full source/config manifest, documented decompression/resource envelope or general semantic financial restore check. Existing backups were not decrypted during assessment. |
| Restore | Empty target required; connection-pinned FK settings, CREATE/insert, exact private bytes. Skips sessions/reset tokens, clears migration/artifact locks and expires Studio confirmation plans. | DDL is nontransactional; interrupted target remains partial. Re-enabling FK checks does not validate already inserted rows. Needs orchestration, clean-target checks, validation and cutover/rollback. |
| [Operations CLI](../../server/src/cli/operations.ts) | backup, verify-backup and restore-to-empty; refuses configured active DB name and nonempty target. | Trusted OS access, not application-user authorization/audit. Validate normalized server/schema identity and path aliases in new orchestration. |
| Existing tests | [Business](../../server/tests/business.test.ts#L324), [print preservation](../../server/tests/print-preservation.test.ts), [Studio plans](../../server/tests/studio-authoring.test.ts), [V2](../../server/tests/studio-v2-library.test.ts), [V3](../../server/tests/studio-v3-library.test.ts) cover isolated recovery, private bytes, sessions, dependencies and immutable PDFs. | Reuse them; not rerun here and not proof of unattended scheduling/retention or clean-Windows recovery. |
| Permissions/UI | Backup/restore names exist in [module permissions](../../server/src/services/module-permissions.service.ts) and User Management. | No corresponding system-backup HTTP API or navigation screen. A module checkbox alone does not secure global packages. |

Backups contain all firms, user/security, audit and finance data. Report exports and Recycle Bin restore are different functions. CLI backup/restore currently do not apply application-user module/firm checks or emit a complete administrative job audit.

## 3. Infrastructure and environment findings

### Installed database/runtime

Read-only SQL found MariaDB **10.11.16**, configured local endpoint port 3306, all **55 base tables InnoDB**, REPEATABLE-READ, utf8mb4 / utf8mb4_general_ci. Allocated data is 6,078,464 bytes, indexes 1,572,864 bytes: combined **7,651,328 bytes / 7.30 MiB**. DATA_FREE is separate slack, not logical payload size. Actual dump/compressed size was not measured because active-data backup was prohibited. Zero schema triggers, routines and events were observed; future backup inventories must still handle new objects. Fifteen migration files are recorded through `202612260003_deduction_order.cjs`.

`log_bin=OFF`; configured MIXED binlog format supplies no recovery history while disabled. Server system timezone is Asia/Karachi. Configured DB access uses a privileged local administrative identity with no configured password. No secret value is reproduced. This development connection is unsuitable as the production backup identity; use scoped dump/read and separate target-restore credentials during authorized implementation.

Windows 11 Pro 64-bit, Node **v24.13.0**, Python **3.12.10**. Matching **10.11.16** mariadb-dump and mariadb-backup executables are installed under the XAMPP database binaries directory; only `--version` was run. Do not assume they are on PATH. Two mysqld processes were observed; inspect only the configured endpoint and do not infer that the other process belongs to this app or include other instances/databases.

### Hosting and Windows operation

Windows timezone: **Pakistan Standard Time**; Task Scheduler service running. No Union Traders/MariaDB/MySQL backup task was found among readable matching tasks; matching Backup tasks were Windows system tasks. No named MariaDB/MySQL/Union application Windows service appeared in the inspected list. Database autostart and logged-off operation are therefore not demonstrated. This is not an exhaustive claim about unrelated agents.

Development configuration is active, built frontend serving by Node is disabled, local OCR selected, SMTP host/from fields configured but delivery untested, public-root separation guard unset locally. [Deployment notes](../DEPLOYMENT.md) defer cPanel migration and include outdated environment/PDF assumptions. Actual [environment schema](../../server/src/config/env.ts), [encrypted DB configuration](../../server/src/services/database-config.service.ts) and runtime code govern this plan. No remote quota/cron/native-tool support is certified.

C: has approximately 92 GiB free; D: 104 GiB, both NTFS and **both on Disk 0**. These are not independent recovery devices. Free space is observational, not reserved. No Windows service/task was installed or changed.

### File/source scope

Private storage: nine retained PO PDFs **60,065,184 bytes**, ten Studio assets **21,896 bytes**, three existing encrypted backups **274,793 bytes**. No ready preserved PDF files/print snapshots currently exist locally. They remain mandatory recovery scope for populated installations. Existing backup contents/completeness were not inferred from filenames or size.

The broad project inventory excluding dependencies/generated/private trees is about 295 MB, including two old root ZIPs totaling approximately 216 MB and test/documentation artifacts. A proposed core runtime-source allowlist is about **2.70 MB / 205 files**; current frontend/backend builds add **5.27 MB**. This is a preliminary packaging estimate, not certified completeness. node_modules is approximately 388 MB and the OCR virtual environment 247 MB; rebuild from pinned manifests instead of daily copying. Preserve a separate verified offline dependency/installer cache if clean-host Internet access is not guaranteed.

| Include | Required handling |
|---|---|
| Whole application schema, rows, finance/allocation/audit/migration history | Database-scoped logical dump, including applicable constraints/views/triggers/routines/events. No balance reconstruction. |
| Retained PO uploads, owned images/fonts/backgrounds, ready preserved PDFs | Snapshot-matching reference manifest and exact bytes/hashes; never regenerate historical ready PDFs. |
| Root/workspace manifests/lock, src/public, server src/migrations/scripts/app.cjs, known-good builds | Explicit allowlist; content-hash dirty source as well as recording Git identity. A commit alone cannot describe this working tree. |
| BuildTrack Python code/requirements | Include source/config and tested Python/Tesseract/traineddata dependency versions/retrieval plan. Virtual environments are not portable. |
| .env, database-config.enc, necessary database/service/task configuration | Encrypted recovery material only; redact secrets from summaries/audits. Rebase endpoint credentials on a new host. |

Exclude backups/restores themselves, old ad-hoc ZIPs, dependency/venv caches, test outputs, staging/locks, reset-email mailbox and unsaved in-memory OCR review state. Temporary PO reviews are intentionally not durable until a document saves; backups must not change this policy. Durable pending/failed metadata is included with documented lease/token reset semantics.

## 4. Recommended backup design

| Approach | Strengths | Costs/limits | Selection |
|---|---|---|---|
| Extend existing v4 JSON transport | Existing graph checks and isolated restore support. | Memory/base64 amplification, manual schema/type transport, incomplete package and publication controls. | Preserve legacy compatibility/reuse validators; do not deploy unchanged as production automation. |
| Native full logical dump + matched files/source | Installed matching tool, database-scoped/streamed, independent portable recovery point. | External-file/DDL/deployment coordination and safe import/verification still required. | **Preferred initial primary path.** |
| Native physical full/incremental | Installed Windows tool, useful for much larger data and InnoDB page deltas. | Data-directory privileges, server compatibility, prepare step, instance scope and dependency chains. | Defer until measured size/RTO justifies it. |
| Live data-file copy, updated_at-only row export, Git-only backup | Superficially simple. | Inconsistent live data or missed updates/deletions/exact private bytes. | Reject. |

Use explicit `--single-transaction`, `--quick`, UTC/binary/object settings and compatible dump/import clients; do not inherit arbitrary option files. Block DDL during capture. These consistency limitations are documented by [MariaDB](https://mariadb.com/docs/server/clients-and-utilities/backup-restore-and-import-clients/mariadb-dump).

### Coherent SQL, files and release

The simplest initial policy is a short bounded **operations backup window** at 02:00. Acquire cross-process job and deployment/migration exclusion, pin endpoint/release/key ID and preflight space/permissions. Coordinate a maintenance barrier for financial writes, file deletion and artifact promotion; drain in-flight operations across app instances and CLIs. Reads may continue. This is an operational safeguard, not an accounting approval/posting workflow. If complete writer coordination is unavailable, require a controlled application stop rather than claim coherent online capture.

While writers/deployment are stable, dump the selected database and gather reference inventory/row counts/file hashes from that same quiescent state. Copy required immutable private bytes and source/config to restricted staging. External DBA writes/DDL are excluded from the window; unexpected changes fail the job. Release the barrier once staging is consistent; compress/encrypt/verify outside the business pause. Bound pause duration and recover stale barrier leases safely after crashes. Do not bootstrap through index.ts: it starts migrations/OCR. An app-stopped runner uses the same exclusion; MariaDB must remain available.

A future snapshot-plus-file-pinning approach can shorten the pause if measurements justify it. Current asset-row locks alone are not sufficient evidence of general file/deployment consistency.

### Package and publication

Proposed filename: `uts-backup_20261226T210000Z_<installation-id>_<job-id>.zip`; scheduled Karachi business date and actual UTC times are manifest fields. Opaque IDs only, no customer names.

Use a true ZIP outer container containing an authenticated encrypted payload, a minimal format/key-ID header/checksum and optional redacted PDF summary. SQL, files, source/config and detailed JSON manifest stay inside encryption. Ordinary unzip reveals encrypted bytes, not readable SQL; recovery uses the application recovery utility. Do not rename .enc to .zip, use legacy ZipCrypto or assume ZIP compression encrypts data.

Compress before AES-256-GCM encryption through existing Node crypto; fresh IV per payload, authentication tag and authenticated format/job/key metadata. Public SHA-256 detects transfer damage, not independent authenticity. Validate GCM fully before trusting/extracting/importing SQL, not after streaming unauthenticated data into a target. [Node 24 crypto documentation](https://nodejs.org/docs/latest-v24.x/api/crypto.html).

Encrypted manifest: format/job/installation identity, scheduled/actual dates/timezone, consistency method, DB/client/SQL-mode/collation versions, migration names/hashes, schema/row inventory, relative paths/size/hash, source/build/lock identity, encryption key ID and verification state. No secrets in clear headers/logs. Optional PDF summary uses existing PDF infrastructure with generic backup ID/time/size/result, no customer/financial rows; it is not verification proof or a substitute for the manifest.

Use exclusive .partial staging, bounded memory/disk/decompressed size/entry count, strict relative paths and duplicate/case-collision checks. Reject traversal, absolute/UNC/device paths, symlink/reparse escapes and undeclared entries. Flush, decrypt/hash/manifest-verify, then publish atomically/exclusively on the same volume and commit the catalog marker. Interrupted partials are never successful/downloadable. Reconcile orphaned final packages by full verification, not filenames.

### Incremental assessment

Use independent full DB/private/source packages initially. Timestamp-based row export is not database incrementality. The installed native physical tool supports InnoDB page incrementals, requiring a full base and ordered apply/prepare chain; that is not PITR. Source releases/immutable files could later be hash-deduplicated with reference-safe retention/export assembly, but are not worth introducing chain dependencies at current size. [MariaDB incremental documentation](https://mariadb.com/docs/server/server-usage/backup-and-restore/mariadb-backup/incremental-backup-and-restore-with-mariadb-backup).

## 5. Scheduling, retention, capacity and operations

### Daily execution

Use Windows Task Scheduler with an absolute Node executable/runner path, fixed working directory and dedicated noninteractive service identity. It must run when the web app is stopped or nobody is logged in; do not use a web-process timer. The runner loads only operations/configuration modules, never the server entry point that can run migrations. Pin executable paths and prevent untrusted modification of the runner or task arguments.

Daily trigger: **02:00 Asia/Karachi** (currently 21:00 UTC on the preceding date). Windows currently calls this Pakistan Standard Time. Preserve the named business timezone in policy and validate the next scheduled occurrence when installing/changing host timezone; do not silently interpret 02:00 as whatever timezone the host later uses. Use a correctly offset StartBoundary and prove actual behavior on the installed Windows version. [Microsoft trigger documentation](https://learn.microsoft.com/en-us/windows/win32/taskschd/trigger-startboundary).

Enable StartWhenAvailable and, where supported, WakeToRun. Catch-up may be queued/delayed; sleep can be recoverable but a powered-off or failed machine cannot back itself up. Establish database autostart separately. DB unavailable means a failed/retried run with an alert, never an empty successful backup. [Catch-up behavior](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-startwhenavailable), [wake behavior](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-waketorun).

Use one process-wide/installation-wide job lease, deployment exclusion and durable scheduled-slot idempotency. A retry or manual overlap must not create two successful jobs for one scheduled slot. Record actual time separately; a catch-up cannot recreate yesterday's database state. Bound each stage and write-pause duration, support cancellation, recover stale leases after proving the owner dead, and retain redacted failure logs. Retry transient failures with bounded backoff; never spin while disk is full or credentials are wrong.

### Retention

Keep every successfully verified daily package for **180 days**, using manifest scheduled dates in Asia/Karachi, not mutable filesystem timestamps. Define implementation cutoff tests around local midnight and leap dates. Manual packages receive an explicit equivalent retention date. Partial staging is not part of the successful catalog and has a separate short cleanup TTL guarded by live leases.

Run retention only after a replacement package is published and verified. Never delete in-window packages merely to free space. If failures exceed the window, preserve the last verified recoverable package beyond 180 days and alert; otherwise an outage could erase the last recovery point. Log every eligible deletion and its reason. Initially independent full packages avoid orphaned incremental dependencies. Future deduplication/chains require reference-aware retention and verified base availability before deletion.

### Storage budget and ransomware

Raw planning proxy: 7.30 MiB allocated DB + 57.30 MiB private durable files + 2.57 MiB preliminary core source + 5.02 MiB current builds = **about 72.2 MiB/day**. At 180 days, about **12.69 GiB**, or **16.50 GiB with 30% allowance**. Two copies total approximately 33 GiB before additional growth/staging/restore needs. This is not a measured dump/compression result; DB allocation, base64-free SQL size, incompressible PDFs and ZIP overhead differ. Recompute from the first authorized trial backup and observed growth.

Provision initially **at least 50 GiB usable per independent destination device**, plus local staging/restore headroom; increase with measured growth. At 1 GiB per daily package, retention alone becomes 180 GiB per copy. Monitor projected 180-day capacity, bytes available, failed publication, stale successful backup, failed verification, key access, missed schedule and restore-drill age. Fail early before exhausting the application volume; do not sacrifice retained backups automatically.

Use a dedicated physical local backup disk and a second encrypted, rotated/disconnected device or equivalent independently protected local copy. C: and D: on Disk 0 do not meet physical independence. Always-mounted storage writable by the same compromised identity cannot provide ransomware immunity. Restrict destination ACLs, separate capture from prune privileges where practical, verify the secondary copy, and document rotation custody and expected lag. Offline media may not always contain the newest run; show that explicitly.

Expose last successful and last verified run separately, next Karachi run, age/recovery-point gap, destination capacity, retention health and latest drill result. Reuse configured mail infrastructure only after delivery is validated; SMTP configuration alone is not alert delivery. Also retain Windows event/task status and local logs so a broken SMTP path is visible. No notification was sent in this assessment.

## 6. Encryption and key management

Existing archives depend on APP_ENCRYPTION_KEY, which also unlocks database configuration. Copying database-config.enc without that key is insufficient for recovery. Copying both alongside readable backup files weakens the protection. New packages should use an **independent randomly generated backup root key**, with key ID/version; do not derive a new design from passwords or invent cryptographic primitives.

Protect the online backup key using Windows DPAPI under the dedicated runner identity and a restricted NTFS key file. DPAPI ordinarily binds protection to the user/machine: a disk backup of the protected blob alone is not clean-machine recovery. Require a separately secured offline recovery-key escrow and a documented custodian/retrieval drill before enabling production retention. Rewrap onto the new identity after recovery. [Microsoft DPAPI documentation](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata).

APP_ENCRYPTION_KEY and necessary .env recovery settings may be inside the encrypted payload because its root key is independent. Never place that backup root key or its readable escrow in the same ZIP/destination. Never disclose keys through the UI, PDF summary, command line, API, task XML, audit or logs. Preserve old key versions and legacy APP keys until every dependent retained package has expired or been safely re-encrypted and verified. Rotation must be interruption-safe and prove old/new recovery before deleting any key.

Inspect and tighten NTFS ACLs for private storage, environment/configuration, staging, catalog and keys. Current inherited broad local allow entries need review; Node mode 0600/0700 is not a Windows ACL policy. A privileged local administrator remains in the trust boundary. Run dump tools with protected option/config files or equivalent non-command-line credentials, bounded subprocess execution and argument arrays; delete temporary credentials safely after close. Separate minimally privileged source backup credentials from isolated-target DDL/import credentials. Do not reuse the present privileged/passwordless development identity for unattended production operation.

Use existing AES-GCM through a versioned format and tested library implementation. New streaming ZIP creation/extraction requires a reviewed, pinned library supporting large files/ZIP64, strict extraction budgets and Windows-safe paths. Node zlib/crypto and existing PDFKit can otherwise be reused. PowerShell Compress-Archive alone does not provide this encryption/manifest protocol and has documented file/size limitations; do not make it the recovery format. [Microsoft archive documentation](https://learn.microsoft.com/en-us/powershell/module/Microsoft.PowerShell.Archive/Compress-Archive).

Cloud readiness: define a small destination adapter for opaque object IDs and streaming put/read/list/delete plus verification metadata. Keep format/manifest/key management independent of drive letters. Implement only local storage initially; do not add a cloud SDK, credentials, bucket or network transfer now.

## 7. Restore and disaster recovery

### Safe workflow

1. Authorized operator selects a catalog ID; validate authorization again on verify/download/restore. Resolve a server-owned path, never accept an arbitrary filesystem path or SQL target from an untrusted request.
2. Validate outer format, size limits, key ID and full authenticated payload into restricted staging. Check all manifest entries/checksums/path rules and supported format before executing SQL or exposing decrypted contents.
3. Preflight a **separate empty database and separate private root**. Normalize server/schema identity, case sensitivity, aliases and Windows resolved/reparse paths. Reject the active schema, active private directories and any overlapping backup destination. Preserve the existing empty-target guard; do not offer destructive overwrite.
4. Restore with compatible trusted tooling into the new target only. MySQL/MariaDB DDL is not transactionally rolled back: an interrupted target is failed/quarantined and never advertised as recovered. Retry into a newly created empty target after explicit cleanup of that isolated failed target, not by importing over partial state.
5. Verify schema/migration inventory, all expected tables and counts/hashes, FK/orphan checks, decimal/date handling, canonical bills, CAB/OBB, receipts, deductions-first allocations, reversal/dishonour history, audits and exact uploaded/Studio/PDF bytes. Document intentional resets of sessions/password resets, leases and expired confirmation plans rather than claiming every row is identical after restore.
6. Run an isolated acceptance instance with outbound SMTP/integrations disabled and separate ports/config. Pin source/build to the manifest before starting it. Validate login/roles, finance, Reports PDF/XLSX, documents/Studio/OCR and immutable PDF retrieval without writing to production.
7. An explicit maintenance cutover switches the validated database, private root and compatible release/configuration together. Keep old targets/release intact for rollback. Verify configuration reload/service restart and smoke tests before allowing writes. Rollback is straightforward only before new production writes; after new writes, stop and reconcile rather than blindly reverting and losing them.

The existing CLI is a useful low-level empty-target importer, not a complete DR procedure. Recovery actions require independent OS operator access if the app or DB is down. A web-only restore feature cannot recover a dead host.

### Clean Windows and version compatibility

Provision trusted Windows updates, compatible MariaDB/client, pinned Node and package-lock dependencies, known-good frontend/backend builds, required Python/Tesseract/traineddata/fonts and service/task configuration. Recreate restricted directories/accounts/ACLs and decrypt the offline escrow under controlled custody. Rebase local database credentials and regenerate their encrypted configuration under the restored application key; rewrap the backup key for the new Windows identity. A portable source tree alone does not install native prerequisites.

[Application startup](../../server/src/index.ts) invokes installed-application migration handling; [installation service](../../server/src/services/installation.service.ts) can apply pending migrations outside its explicit deferred list. **Do not start a mismatched release against the restored target before checking migration names/hashes.** Root package version 1.0.0 alone is not a sufficient compatibility identity. Restore the matching hashed release first; assess upgrades on a further isolated copy, with explicit migration authorization. The recovery runner must not import startup code or implicitly migrate.

Preserve the native dump client version and validate restore-client compatibility, SQL modes, timezone, charset/collation and DEFINER/privilege handling on a clean target. Never blindly replay arbitrary user-uploaded SQL because it has a .zip extension. Only supported, authenticated packages from the trusted backup process qualify; the keyholder remains trusted.

### PITR and recovery objectives

With log_bin disabled, existing full backups cannot recover arbitrary intermediate instants. Binary logging, continuous protected binlog archiving, base coordinates, compatible replay and an application-file consistency strategy would be a separate authorized enhancement if the business requires less than daily loss. Database binlogs alone do not reconstruct deleted private files or an arbitrary historical Studio deployment. Do not enable logging/configuration or promise PITR in this assessment. [MariaDB PITR requirements](https://mariadb.com/docs/server/server-usage/backup-and-restore/mariadb-backup/point-in-time-recovery-pitr-mariadb-backup).

Treat daily RPO as up to roughly 24 hours plus scheduling failures, not a guarantee. RTO is unmeasured; establish it through a timed clean-machine restore, including access to keys/installers, file copy, validation and controlled cutover. Recommend a monthly isolated restore drill and another after format/schema/key/host changes, using protected test copies and audit evidence.

## 8. Permissions, auditing and administrative UI

| Operation | Required access / boundary |
|---|---|
| Status, catalog, policy, manual backup and verification | Active authenticated Super Admin plus applicable Backup action; global system scope, no employee grant by firm/report permissions. |
| Download complete ZIP or sensitive verification details | Super Admin, relevant permission rechecked at download, recent reauthentication/session check, server-owned opaque ID. No public/static download URL or customer filename. |
| Policy/destination/retention/key-reference configuration | Super Admin and trusted OS operator for privileged task/ACL/key provisioning. UI shows key IDs, never key bytes. |
| Isolated restore request/status | Super Admin plus Restore action and recent reauthentication; trusted recovery operator validates target. No automatic production overwrite. Offline CLI is separately controlled by OS ACLs. |
| Employee with Reports, finance summary, firm export or Backup/Restore checkbox | No whole-system catalog/download/restore. Those permissions do not authorize all-firm security/customer data. |
| Audit summaries/activity | Explicit Super Admin visibility for global backup/recovery events. Never expose archive paths, timing/identities/metadata to unauthorized employees through alternative feeds. |

Reuse [workflow policy](../../server/src/services/workflow-policy.service.ts), session/CSRF safeguards and audit sanitization. Inspect [audit projection rules](../../server/src/services/audit-query.service.ts) explicitly for new global event types rather than assuming module naming is enough. Preserve all existing module/firm checks and commercial workflows.

Proposed versioned authenticated endpoints under the existing business API: GET backup status/catalog/job, POST run/verify, GET download by ID, GET/PUT policy, and guarded deletion only when retention permits. Recovery preflight/isolated restore/status are separate endpoints. Job requests return IDs and bounded status, not hold long-running HTTP connections. No arbitrary shell arguments, paths or database credentials in general request bodies; destination and target references are preconfigured/allowlisted. Redact sensitive errors, bound request/download rate and recheck authorization before opening the stream.

Prefer a standalone capture/scheduler identity. The web app can submit a strictly validated request to an approved fixed runner/task with narrowly delegated invocation rights; it must not receive arbitrary command execution or broadly writable key/task files. Prove that separation on this Windows installation before enabling manual web operations; otherwise initially expose status plus authorized CLI operation. No Redis/job platform is needed for this scale.

Job events: request/actor/source, scheduled slot, start/end, manifest/package ID, stages, bytes/files, verification, failures/cancellation, missed runs, retention deletes, download, key-version/config changes, restore preflight/start/failure/success, drill and cutover. No financial rows, secrets or raw SQL. A crash-safe runner catalog and append-only local/Windows log must function while the business DB is unavailable; mirror events idempotently to existing audit tables when available. A restored older business DB must not erase the only recovery-attempt evidence. OS logs are operational evidence, not immutable against local administrators.

Reuse existing settings/admin components, tables, modals, typography/colors and navigation for a Super Admin Backup & Recovery area. Show last success/verification, next Karachi run, 180-day policy, size/capacity, job progress/error, download/verify actions and restore/drill instructions. No finance/report screen redesign; no approval/posting/draft accounting workflows. Restore target selection requires explicit preflight and maintenance controls because its effect is operationally destructive, not a new financial approval workflow.

## 9. Proposed implementation sequence and scope

This is a future plan, not implemented work.

1. **Operational decisions and preflight:** confirm independent disks/rotation, custodian, machine availability, write-pause allowance and recovery objectives. Provision least-privileged identities/ACLs/key escrow. Pin installed binaries and measure an authorized isolated trial. Resolve current privileged/passwordless DB access before production scheduling.
2. **Format and standalone runner:** implement versioned manifest, bounded native logical capture and coordinated DB/file/source consistency barrier; encrypted true ZIP packaging, atomic publication, crash-safe catalog and redacted logs. Keep legacy encrypted readers for retained packages. Preserve exact commercial PDF bytes and financial history.
3. **Verification and isolated recovery first:** authenticate/hash/manifest validation, supported-version checks, empty-target import, intentional ephemeral reset handling, financial/file validation and clean-host instructions. Prove recovery before configuring automatic deletion.
4. **Scheduling and lifecycle:** install fixed 02:00 Karachi Task Scheduler task, singleton/retries/catch-up, 180-day retention, capacity projection, second-copy verification, local/SMTP monitoring and operational drill schedule.
5. **Admin integration:** reuse authorization/audit/UI infrastructure; implement status/catalog/download and guarded manual operations only after runner privilege separation is demonstrated. Recheck permissions at execution/download, not just when rendering buttons.
6. **Acceptance and enablement:** run isolated fault tests, full application regressions, real/restricted browser checks and a timed clean-Windows recovery with offline escrow. Review evidence and operational runbook before enabling unattended production operation.

### Likely source areas and dependencies

| Area | Proposed responsibility |
|---|---|
| Existing backup service / CLI | Preserve legacy verification/import, factor reusable validation; add standalone commands without importing index.ts. |
| New small backup runner/capture/manifest/package modules | Process lifecycle, native tools, writer barrier, streaming ZIP/encryption, publication and resource limits. Keep financial services unchanged. |
| Windows key/scheduler adapter | DPAPI, task install/status and approved fixed-run invocation; installation by trusted operator. |
| Policy/catalog/retention/verification/restore modules | Crash-safe local state, independent DB-down recovery, last-good protection, isolated-target checks and bounded validation. |
| Existing business router/policy/audit/UI | Super Admin endpoints, redacted events, existing style/navigation integration. |
| Tests and deployment/recovery documentation | Generated isolated databases/files, Windows scheduling tests, failure injection and clean-host runbook. |

Existing Node crypto/zlib, PDF infrastructure, database client, mail and auth/audit can be reused. Add only a maintained pinned streaming ZIP library after Windows path/ZIP64/security review. No cloud dependency and no new accounting subsystem. Native MariaDB tools are already installed but must be provisioned explicitly for a clean host. No dependency was installed here.

**No business-schema migration is inherently needed** for filesystem-backed policy/catalog and existing audits; job state cannot depend solely on a database that may be unavailable or about to be restored. If implementation evidence warrants a queryable job table, make it additive and nonsensitive, with an independent recovery journal still authoritative for operations. No report snapshots, historical financial replay, source-data rewrites or schema changes are authorized by this assessment.

## 10. Verification performed and future acceptance criteria

### Executed during this assessment

| Check | Actual execution/result |
|---|---|
| Source/document review | Read requested architecture/phase reports and actual backup/restore, DB/config/startup/migration, private-file, authorization/audit, UI and deployment sources. Source observations are linked above. |
| SQL metadata and preservation baseline | Independent client, SET SESSION TRANSACTION READ ONLY and START TRANSACTION WITH CONSISTENT SNAPSHOT; inventory/count/hash all 55 tables in memory; metadata queries; ROLLBACK. No raw customer rows written to evidence or report. |
| Runtime/infrastructure | Read OS/timezone, disk/partition mapping, relevant service/task/process metadata, ACL flags and selected runtime/native-tool versions. No process/service/task/config change. |
| File inventory | Read sizes and SHA-256 fingerprints only, including private uploads/assets/existing encrypted archives and protected config. Existing archives were not opened/decrypted or copied into new backups. |
| End-of-assessment preservation | Before/after logical fingerprints match for all **55 tables**; all **24 inventoried private/config files** match byte-for-byte (including uploads, Studio assets, existing encrypted archives, .env and encrypted DB configuration). All **1,121 inventoried original project files** match their starting SHA-256 fingerprints. Final repository inventory adds only this report; generated/dependency trees were excluded from the project fingerprint scope. No active backup/restore/startup/migration was executed. |
| Application/server tests, browser acceptance, build and restore drill | **Not run.** This is a read-only architecture assessment. No claim of new functional certification; implementation acceptance must execute the tests below on isolated generated data. |

An initial MariaDB metadata query used unsupported @@transaction_isolation; it failed read-only and was corrected in the external probe to @@tx_isolation. No application source was changed. Temporary assessment scripts/results live outside the repository and contain metadata/fingerprints rather than exported customer rows; secret configuration values were not printed.

### Required permanent acceptance tests for implementation

| Area | Pass criteria / evidence |
|---|---|
| Consistency under writes | Concurrent bill/receipt edits, deductions, reversals, dishonour, upload retention/deletion, asset deletion, PDF promotion and migration/deployment attempts produce one coherent capture or a clear failure. No missing referenced file, mixed release or partial financial allocation. Measure write pause. |
| Financial preservation | Generated positive/negative/zero CAB opening, advances/transfers/deletions, canonical bills, partial/full/multiple-selected-bill deductions-first allocation, excess cash, bill reduction/deletion/restore, receipt revisions/reversal and repeated dishonour match authoritative restored services. CAB/OBB remain separate. |
| File/document fidelity | Exact hashes for PO PDFs, owned fonts/images/backgrounds and immutable ready PDFs; Studio revisions/plans/artifact graphs validated with documented reset behavior. No historical PDF regeneration, template/layout changes or accidentally durable unsaved OCR review. |
| Encryption and package correctness | Genuine ZIP; SQL/config/source invisible without key; correct key restores; wrong key, truncated payload, changed ciphertext/tag/manifest fail closed before import. Key rotation and legacy format recovery verified. No root key in archive/log/UI/task arguments. |
| Resource/path handling | Large SQL/PDF/source cases, ZIP64, bounded streaming memory/disk, expansion limits, duplicate/case entries, traversal/UNC/device names/reparse points and unsupported formats rejected safely. Published package remains unmodified. |
| Scheduler | 02:00 Karachi proven with host timezone changes, logged-off/app-stopped runs, sleep/wake, powered-off catch-up, DB-down retries, overlap, stale lease, partial publish and crash after publication before catalog commit. Never claim recovery of a missed historical state. |
| Retention/capacity | 180-day boundary, local dates/leap dates, no in-window deletion, last verified survivor, corrupted newest run, offline second disk, failed delete, full disk and live partial job. No last-good deletion or recursive application/private-data removal. |
| Permissions | Super Admin positive tests; employees with Backup/Restore checkbox, Reports exports, global finance, single firm, no Payments/Transactions/Recycle access receive no global package/status/audit detail. Revoked sessions/permissions checked immediately before download/run. No alternative activity/audit leaks. |
| Interrupted restore | Fail after DDL, midway rows/files and before/after verification. Active DB/files/config unchanged. Failed isolated target never becomes active; retry uses another empty target. Session/token/lease reset and complete FK checks evidenced. |
| Clean Windows recovery | Separate host/VM, offline escrow, known-good compatible source/native prerequisites, new endpoint/path/account, no old DPAPI context. Timed recovery validates exact documents, finance, Reports PDF/XLSX, users/roles, OCR and documented rollback/cutover. |
| Runtime independence | Web process absent and source DB unavailable cases give bounded status/logging; recovery works through trusted OS tooling. SMTP failure visible elsewhere. Second copy independently authenticates and restores. |
| Existing application | Full server suite, finance/payment/report/auth/audit/concurrency regressions, typecheck/build and full/restricted real-API browser acceptance against isolated data. Record exact commands/results, investigate failures; preserve live DB/master data. |

Future implementation must record actual package sizes, encryption/verification duration, peak memory/disk, pause time, measured RPO/RTO and clean-host results, not just unit-test success. Do not test destructive recovery against the current configured database.

## 11. Essential business decisions before production enablement

Only these operational choices remain; the specified 02:00 Karachi schedule, 180 days, encryption, local-first scope and Super Admin boundary are accepted requirements.

1. **Independent destination and custody:** which separate physical local device and rotated/disconnected second device will be supplied, where they are secured, and who rotates/checks them? Reserve initial capacity and a growth budget. Current C:/D: partitions cannot meet device-loss protection.
2. **Availability and recovery objectives:** will this Windows machine/database remain available overnight, with wake/autostart permitted, and what short write pause is acceptable? Confirm daily-loss exposure is acceptable and set the required RTO. A shorter RPO requires separately assessed binlog/file recovery work; do not imply daily backups meet it.
3. **Recovery custody and monitoring:** who is the trusted OS recovery operator/key custodian, where is independent offline key escrow secured, and which monitored alert channel/recipient owns failed or stale backups and restore drills? Do not provide key bytes or passwords in chat or configuration screenshots.

No additional decision is needed about financial formulas, report snapshots, document design, employee global access or cloud providers; preserve the finalized policies and defer cloud implementation.

## 12. Readiness conclusion and implementation boundary

**Assessment complete. CONDITIONAL GO for a separately authorized Phase 4 implementation; NOT READY to certify unattended production backup/DR today.** The small InnoDB dataset, existing encrypted backup/import/validation code, matching native utilities and Windows Task Scheduler are good foundations. A full daily independent package is appropriate now.

Production gates are independent physical/offline storage, least-privilege/ACL/key escrow controls, coherent file/database capture, verified atomic packages, tested scheduled lifecycle/retention/alerts and a successful clean-host recovery with measured objectives. No PITR claim is possible with current logging disabled. Do not treat an encrypted file existing on the same disk as proof of recoverability.

Only this assessment Markdown is delivered. Application/database/configuration/dependencies/tasks/keys were not changed, and no Phase 4 implementation or destructive operation was started. Follow-up implementation must retain legacy recovery, exact commercial documents and every Phase 1-3 financial/security invariant.
