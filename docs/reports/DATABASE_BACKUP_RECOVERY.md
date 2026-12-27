# Database Backup & Recovery operations

This system backs up **only the MariaDB application database**. It includes financial, permission, audit, migration and file-reference records. It excludes source, environment/configuration, keys, uploaded PDFs, images, fonts, Studio assets and preserved PDF bytes. Restoring the database does not recover those files. Keep existing legacy full-backup commands for their previous purpose; the new feature does not change them.

## Provisioning before activation

Run commands from `server` under the Windows identity that will run the application/backup task. Use a supported matching MariaDB client/dump installation. Configuration is read at runner startup:

| Variable | Default / meaning |
|---|---|
| `DATABASE_BACKUP_DIR` | `<PRIVATE_DATA_DIR>/database-backups`; use a private NTFS destination on a separate physical device. Must be outside public web roots. |
| `DATABASE_BACKUP_KEY_FILE` | `<PRIVATE_DATA_DIR>/database-backup-key.dpapi`; must be outside the backup destination. |
| `MARIADB_DUMP_PATH` | `C:/xampp/mysql/bin/mariadb-dump.exe`; absolute compatible native tool path. |
| `MARIADB_CLIENT_PATH` | `C:/xampp/mysql/bin/mariadb.exe`; compatible import client. |

The runner loads the existing encrypted database connection configuration and `.env`; those are **not included** in backups. Retain a separately secured connection/recovery configuration procedure. Do not print credentials or pass database passwords on command lines.

Provision an independent random backup key with an explicitly chosen escrow file outside the backup directory:

```powershell
npm run db-backup -- key-init E:\SecureRecovery\union-database-key.txt
```

This writes a DPAPI CurrentUser wrapper and a restricted plaintext escrow file. Securely move the escrow to offline custody immediately; do not leave it alongside backups or on the same always-connected machine. The key is never included in downloadable ZIPs. DPAPI binds to the Windows account/profile/machine: copying its wrapper alone is not sufficient recovery. The application and task need the same approved DPAPI identity, or separate wrappers of the same escrowed key. Do not delete old keys while their archives are retained. Key rotation is not automated: retain old archives with the matching offline key, and use a separate recovery destination/wrapper when accessing them.

Provision least-privileged MariaDB backup access (database SELECT/SHOW VIEW/TRIGGER/EVENT/routine metadata plus the server privilege needed for MariaDB BACKUP STAGE), separate trusted isolated-target restore privileges where operationally possible, and restricted Windows permissions. The currently configured database identity is reused; this feature does not silently change grants or existing credentials. `BACKUP STAGE BLOCK_DDL` is server-wide: do not deploy/migrate any database on this MariaDB instance during capture. InnoDB data commits continue. Non-InnoDB base tables are rejected.

The private destination/staging/key files have restricted ACL handling on Windows. The runner identity and SYSTEM can access them; local administrators remain trusted. Temporary SQL and a native client option file are plaintext only inside restricted staging, removed on completion and on the next exclusive run after a crash. Use disk encryption for stronger at-rest protection against physical access. Do not place the destination behind a public/static server.

## Manual operation and schedule preparation

Super Admin navigation: **Database Backup & Recovery** (`#/database-backups`). Employees, including users with Backup/Restore, Reports or firm export grants, cannot access it. Manual backup, verify and download actions use the current session. Restore preflight and execution additionally require the current Super Admin password and explicit confirmation.

```powershell
npm run db-backup -- status
npm run db-backup -- run
npm run db-backup -- verify <backup-id>
```

CLI commands are privileged OS operations. Restrict access to source, configuration, task and key files. The operational journal is local to the destination and survives application-DB outages. Available database audit mirroring uses existing sanitization; journal entries remain if audit mirroring fails. Restore requires the authenticated Super Admin API; the CLI does not bypass that authorization.

Build the server, then **generate only** a task XML file:

```powershell
npm run build
node dist/cli/database-backup.js task-xml E:\SecureRecovery\union-database-task.xml
```

The generator does not register, install or activate anything. The template uses the generating account as principal; a trusted operator must review it and select the approved identity. With explicit production authorization, import through Windows Task Scheduler, provide that identity's credentials securely, verify **02:00 Asia/Karachi / Pakistan Standard Time**, and verify the next run. XML has an explicit UTC+05:00 boundary, catch-up, wake, IgnoreNew, bounded retries and a 45-minute task limit. Keep Windows timezone Pakistan Standard Time and revalidate if host timezone changes. Confirm logged-off execution, profile/DPAPI access, destination mounting and database autostart. A powered-off machine cannot make a backup; catch-up records the actual current state, not missed historical data.

`scheduled` is the task action. It records missing slots since the latest observed slot (bounded to 180 days; first invocation marks yesterday missed), attempts the latest due slot and skips an already successful slot. Retries can create failed journal entries but cannot overlap capture/restore. The UI displays the policy's next scheduled time; it **does not claim that Windows registration is active**. Task status must be checked in Windows.

Successful independent full packages are protected for 180 elapsed days from actual creation (UTC timestamps; displayed in Karachi time). A late catch-up retains the full period. Exactly 180 days remains protected; older packages become eligible only after re-verifying a new replacement. Cleanup excludes that replacement and never deletes in-window packages to make space. If subsequent jobs fail, retention does not run and the last verified recovery point survives. Failed cleanup is separately recorded without changing a completed backup to failed. Keep at least 1 GiB free staging space; SQL/archive sizes are bounded at 256 MiB. Failures never truncate a dump or publish it as successful. Monitor the UI/job journal and Windows task exit status; this phase does not install external alert delivery or monitoring.

## Recover an archive and restore safely

1. Preserve the original ZIP and recovery key. Check custody and matching key version. Do not execute arbitrary SQL downloaded from unknown sources.
2. On a replacement Windows identity, provision the same key through `key-import` into a **new** wrapper path. Never overwrite an existing key blindly:

   ```powershell
   npm run db-backup -- key-import E:\SecureRecovery\union-database-key.txt
   npm run db-backup -- import E:\SavedBackups\database-<id>.zip
   ```

   Import authenticates the ZIP/SQL/manifest and reconstructs its local history/catalog without executing SQL. This supports downloaded archives even if the original `.jobs` journal was lost. No external file is recovered. Keep old key sets and destinations separately if several key versions exist.
3. Use a compatible application/control installation with an explicitly authorized Super Admin. If the original business DB is gone, use a separately provisioned matching recovery/control installation and its own database; do not point startup/migrations at a partially restored target. Import the key and archive there. Provisioning that control installation is an operator action, not automatic startup behavior of this runner.
4. A trusted DBA creates a **separate, existing, completely empty target database** on the configured server. The target must not be the configured active schema, a system schema or a nonempty database. The runner never creates/resets the active database. The server event scheduler must be OFF for restore, preventing recovered events firing before validation; the application does not change that global setting.
5. In the Super Admin screen choose Restore / preflight, enter the empty target and current password, run preflight, then type `RESTORE INTO EMPTY DATABASE` and restore. The same checks run again under target exclusion at execution time. ZIP integrity, GCM authentication and manifest checks complete before SQL import. Native tooling restores tables, views, routines, triggers and events. Source-qualified identifiers are rebased without changing SQL string literals.
6. Success requires a fresh dump of the isolated target to match all table row counts/content hashes, schema proof, migration history and object inventory, plus explicit foreign-key orphan checks. This preserves exact financial rows, not reconstructed balances. Application formulas are unchanged. An import interrupted after DDL leaves an isolated nonempty failed target; quarantine it and explicitly create another empty target for retry. Never retry by importing over that partial schema.
7. **No automatic cutover.** Match the application release and migration files to the recovered migration history; avoid startup auto-migration. Validate CAB/OBB, receipts, deductions, reconciliation/dishonour, users, permissions and historical audits. Check file references and disclose missing external files; do not regenerate immutable historical PDFs as a substitute.
8. During a controlled maintenance window stop writers, preserve the original DB/config, revoke copied sessions/password reset tokens in the isolated target, clear stale operational leases/migration locks and expire review/confirmation plans using the existing documented application recovery semantics. These are explicit post-validation security/operational changes, not financial edits; audit them. The database-only restore intentionally preserves every database row until this controlled step. Do not expose copied sessions or pending automation to live traffic.
9. Explicitly switch encrypted connection configuration to the validated database with the existing secure configuration procedure, verify compatible source/private-file paths, restart and smoke-test before reopening writes. Rollback is simple only before new writes; after new writes stop and reconcile rather than discard them. Retain the old installation until the cutover is accepted.

## Operational limits

Daily backups imply up to approximately 24 hours of loss plus missed/failed jobs. Current binary logging is OFF; there is no point-in-time recovery. RTO requires a timed recovery rehearsal. Same-disk partitions and always-connected writable backups do not protect against disk loss/ransomware; use independently protected local media and offline rotation. No cloud integration or incremental chain is implemented.

The format intentionally supports bounded small/medium databases. Above 256 MiB SQL/archive, capture fails clearly; move to a reviewed streaming implementation before reaching that limit. ZIP contents are exactly `header.json` and `database.gcm`; no directory extraction occurs. Hash/manifest verification proves package content, while an isolated restore drill proves recoverability. Rehearse regularly and after schema/tool/key changes. The task template is Windows-tested as XML/calculations, not a claim that an unattended production run or clean-machine drill has happened.
