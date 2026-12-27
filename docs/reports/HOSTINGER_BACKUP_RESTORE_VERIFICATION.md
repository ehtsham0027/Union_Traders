# Hostinger backup and isolated restore verification

Date: 27 December 2026. Website: `firms.mzpospro.com`.

## Conclusion: PASS for the captured installation

The standard SQL backup and private ZIP were created and successfully restored into a newly created, empty database and private directory. Test credentials were restricted to that database and denied production access **before import**. All 55 tables, all 22 captured rows, all 15 migrations and both private files were preserved. A native dump of the restored database was **byte-for-byte identical** to the production backup. A subsequent production dump was also byte-for-byte identical, independently confirming unchanged database contents across this drill.

This supersedes the earlier storage-blocked verification. The production database currently contains **no customers, advances, receipts, receipt allocations, receipt deductions, reversals or commercial transactions**. Therefore recovery of populated financial scenarios is not claimed. Two existing audit events were preserved. See limitations below.

No website restart, deployment, production migration, production record modification, application-key change, new encryption mechanism or unrelated-database mutation was performed.

## 1. Account disk and inode gate

User-confirmed hPanel limits: **50 GB disk, 600,000 inodes, 3,072 MB RAM, two CPU cores**.

Actual account-specific measurements, obtained before backup creation:

| Measurement | Result |
|---|---:|
| Complete `/home/u963318110` scan: allocated blocks | 14,270,312,448 bytes |
| Home scan: apparent file sizes, including repeated hardlinks | 12,273,261,562 bytes |
| Home scan: filesystem entries | 383,997 |
| Entry breakdown | 322,003 files; 59,383 directories; 2,611 symlinks |
| Scan duration | 18.196 seconds |
| Scan errors / skipped cross-device directories | 0 / 0 |
| External account-owned CageFS PHP configuration targets | 16 directories; separately measured 196,608 bytes / 32 entries; no errors |
| Hostinger CLI account database inventory | 24 databases; every database had `disk_usage_mb` metadata |
| Account database usage, total | 979 reported MB |
| Production database reported usage | 6 MB; reported maximum 3,072 MB |
| Combined filesystem entries, conservative count | 384,029 |
| Inode headroom against supplied limit | Approximately 215,971 entries |
| Combined disk footprint, treating reported MB as MiB | 15,297,064,960 bytes |
| Conservative disk footprint including 1 extra MiB for each database's reporting precision | 15,322,230,784 bytes |
| Disk headroom using the smaller, decimal 50 GB allowance | **34,677,769,216 bytes (34.68 GB)** |

Method: a low-priority, one-filesystem `lstat`/`scandir` walk over the complete hosting home directory, not just this website. Symlinks were counted without following them; hardlinked entries were counted repeatedly, conservatively overestimating physical allocation. The 16 external same-owner targets were CageFS PHP configuration directories under `/etc/cl.php.d/`; these were checked separately. Database sizes came from authenticated Hostinger account metadata, without opening unrelated databases.

Read-only CLI command:

```text
hostinger hosting databases list u963318110 --all --no-input --format json
```

The fields used were `disk_usage_mb` and database identity. No missing database-usage fields were accepted. Filesystem scans ran through SSH using the existing Python interpreter, `-B`, `ionice -c 3`, and a lowered process priority for the main scan. No disk-filling probe was used.

This is a conservative account-files-plus-database measurement, **not an exact hPanel quota-counter reading**. It includes account-managed CageFS entries that may not all be charged. Shared `df` free space was not used as account headroom. The measured margin comfortably exceeds the requested 1 GB and the drill's small additional storage requirements; execution proceeded.

Evidence: `artifacts/hostinger-backup-verification/account-usage-scan.json`, `external-config-usage.json`, `account-database-usage.json`.

## 2. Production identity and private inventory

| Item | Verified value |
|---|---|
| Database | `u963318110_firms` |
| Host / port | `localhost` / `3306` |
| Database engine / tools | MariaDB 12.3.4; native MariaDB dump/import clients |
| Schema | 55 base tables, all InnoDB; zero views, routines, triggers and events |
| Migrations | 15 applied; migration lock 0 |
| Private root | `/home/u963318110/domains/firms.mzpospro.com/app-private` |
| Existing environment | `production.env`: 715 bytes, owner-only 0600 |
| Existing encrypted connection file | `data/database-config.enc`: 276 bytes, owner-only 0600 |
| Durable upload / Studio directories | `data/uploads`, `data/studio-assets`, `data/studio-pdfs` absent |
| Retained file references | Zero retained PO files, Studio assets or preserved PDF artifacts |

The existing connection was read using the application's existing `APP_ENCRYPTION_KEY` and encrypted connection file, in memory. No password was guessed or printed. The original key and connection file were neither regenerated nor rewritten. This existing connection-file access does not introduce backup encryption; the resulting SQL and ZIP are ordinary standard files.

Preflight and postflight metadata queries used read-only transactions and rollback, without application bootstrap or migration execution.

## 3. Created backup and checksums

Backup created **2026-12-27 10:30:15 UTC / 15:30:15 Pakistan time**.

Restricted private directory:

```text
/home/u963318110/uts-backup-20261227T103015093Z-LkmVpX
```

| File | Size | SHA-256 |
|---|---:|---|
| `database.sql` | 62,610 bytes | `4066b74c8e6c7db47c5e8f296047dd6e2da58f072ceaffa679230bd940dfbca5` |
| `private-files.zip` | 1,000 bytes | `ef51dc44b9d58d7115b86ea8a62e5fbe3594a35b53aca85a169249a8d1a710d1` |
| `private-files.sha256` | 172 bytes | `b761d68f328e0fed69f5909f3152d2dff76a0a27e25452cbb4cb54b0608b3625` |
| `database-proof.json` | 7,676 bytes | `d970dc44ebf312495e70a242027a4f108ff12b8d2e7a85d53652798185c95928` |

`SHA256SUMS` in the same directory records those four checksums. All checks passed before restoration. The ZIP contains only:

```text
production.env
data/database-config.enc
```

There were no existing durable upload/Studio directories to include. Unrelated files, old backups, application source, runtime environments, logs and OCR scratch files were excluded.

The SQL dump used:

```text
/usr/bin/ionice -c 3 /usr/bin/mariadb-dump
  --defaults-file=<temporary-owner-only-client-options>
  --single-transaction --quick --skip-lock-tables --no-tablespaces
  --routines --events --triggers --hex-blob --tz-utc
  --skip-add-locks --skip-disable-keys
  --complete-insert --skip-extended-insert --order-by-primary
  --skip-comments --skip-dump-date
  -- u963318110_firms
```

SQL was written to an exclusively created 0600 `.partial` file, flushed, checked nonempty and renamed only after dump success. Exit status: **0**. No `CREATE DATABASE` or `USE` commands were accepted. All source tables were confirmed InnoDB before using the consistent-transaction snapshot. The extra insert flags retain standard SQL while enabling per-table row verification.

Private files were archived using native `zip -q -r`, and tested with `unzip -tq`; results passed. Symlinks and unexpected ownership were rejected. File SHA-256 values were checked against the original bytes after capture. No existing backup was overwritten.

Temporary client-option files supplied passwords privately and were removed in `finally` cleanup. Temporary client-option files and generated test credentials were excluded from the SQL/ZIP. Passwords were not printed or recorded in reports. The ZIP intentionally contains the existing production environment and encrypted connection file; treat it as confidential.

## 4. Isolated credentials and import

| Check | Actual result |
|---|---|
| New isolated database | `u963318110_utvcc61643` |
| Separate database user | `u963318110_utvcc61643` |
| Provisioning | Authenticated Hostinger CLI database-create; exit 0 |
| Password | Generated privately for this drill; not disclosed |
| Global privileges | USAGE only |
| Database privileges | ALL PRIVILEGES on isolated database only |
| Other database / role grants | None accepted |
| `USE u963318110_firms` as test user | Denied: `ER_DBACCESS_DENIED_ERROR` |
| `SELECT 1 FROM u963318110_firms.uts_knex_migrations LIMIT 1` as test user | Denied: `ER_TABLEACCESS_DENIED_ERROR` |
| Target identity | Connection remained in the isolated database |
| Target before import | Zero tables/views/routines/triggers/events |
| Event scheduler | OFF |
| Import | Native MariaDB client, exit 0; no `--force` |

No production write probe was attempted. Scope-restricted grants, absence of global/other-schema privileges and the direct denial checks establish isolation before import. `isolation-proof.json` was saved remotely before the import began.

Creation used `hostinger hosting databases create u963318110 --name <new-name> --user <new-user> --password <privately-generated-value> --website-domain firms.mzpospro.com --no-input --format json`. Values were supplied from process memory; no literal password appears in the helper source or evidence. Domain assignment is metadata for the new database; application connection configuration was not changed.

Import command:

```text
/usr/bin/ionice -c 3 /usr/bin/mariadb
  --defaults-file=<temporary-isolated-user-client-options>
  --database=u963318110_utvcc61643 --binary-mode --skip-reconnect
  < database.sql
```

Only the isolated user's credentials were available to the import client. The production environment was never loaded as a restored application's runtime configuration, and no backend was started.

## 5. Database restoration results

Completed **10:32:07 UTC / 15:32:07 Pakistan time**.

| Verification | Result |
|---|---|
| Restored tables | 55, all InnoDB |
| Captured / restored rows across all tables | 22 / 22 |
| Per-table row counts and SHA-256 | All 55 tables matched |
| Normalized schema hash | Matched |
| Native redump of restored database | 62,610 bytes; subsequently confirmed byte-for-byte identical to `database.sql` |
| Applied migrations | 15, with exact row preservation |
| Migration lock | Clear, 0 |
| Foreign-key constraints checked | 86, including composite-key and NULL semantics |
| Foreign-key violations | 0 |
| `CHECK TABLE` | 55 OK statuses; no table errors |
| Existing audit events | 2 rows, preserved exactly |
| Customers / openings / advances | 0 rows |
| Receipts / deductions / allocations / reversals | 0 rows |
| Transactions / transaction documents / lines | 0 rows |
| Retained PO / Studio / PDF references in restored snapshot | 0 / 0 / 0 |

Row verification hashed each complete native SQL INSERT line, sorted per table, preserving exact decimal/date/string representations without JS floating-point conversions. The independent raw redump equality provides stronger whole-dump confirmation in this installation. The restore did not create or adjust financial records to make checks pass.

## 6. Private-file restoration results

New isolated directory:

```text
/home/u963318110/uts-restore-test-H2Fk04
```

ZIP checksum and CRC were rechecked before extraction. Archive members were checked for unexpected paths, absolute paths, `..` components and symlinks. Native `unzip` extracted only into the new private directory.

Both extracted files passed `sha256sum -c private-files.sha256`. `production.env`, including the existing application key, and `database-config.enc` matched the original source bytes exactly. All extracted directories are 0700; files are 0600 and account-owned.

**Do not start an application using the restored environment:** its deliberately unchanged connection configuration still refers to production. This was a direct SQL/file recovery drill, not a production cutover or running staging deployment.

## 7. Preservation and confidentiality

At **10:33:29 UTC / 15:33:29 Pakistan time**, a second read-only native production dump was captured in memory and compared with the backup:

- Production dump bytes identical to captured backup: **true**.
- Restored dump bytes identical to captured backup: **true**.
- Original production environment unchanged: **true**.
- Original encrypted connection file unchanged: **true**.

Postflight metadata still reported 55 InnoDB tables, no routines/triggers/events and zero durable-file references. No application source, hosting setting, scheduled task, production encryption key or production record was changed. Only the specifically named isolated database/user and new private backup/restore directories were created remotely.

Final permissions audit found owner UID 963318110 on every new file/directory, backup and restore roots 0700, and every new regular file 0600. No partial SQL file or temporary `*-client.cnf` remained after the respective operations. Plaintext SQL, private ZIP and restored environment were retained only on the server, outside `public_html`.

The generated test credentials are retained in `isolated-test-credentials.json` inside the 0700 backup directory, mode 0600, excluded from the ZIP and checksum artifact list. They only authorize the isolated database. No production password, application key, raw private configuration or business-row contents were copied into local evidence.

## 8. Executed helpers, commands and evidence

One-off operator helpers were created locally under `artifacts/hostinger-backup-verification/`; application source was not edited. They were streamed over authenticated, known-host-checked SSH to Node 22.24.0, without installing a remote helper or starting the app:

```powershell
Get-Content -Raw artifacts/hostinger-backup-verification/create-simple-backup.mjs |
  ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=15 `
  -p 65002 u963318110@157.173.208.249 `
  '/usr/bin/ionice -c 3 /opt/alt/alt-nodejs22/root/usr/bin/node --input-type=module'
```

The same SSH invocation executed `verify-isolated-restore.mjs` and `check-production-preservation.mjs`. The existing read-only `artifacts/hostinger-backup-plan/inspect-database.mjs` performed postflight database metadata inspection. Existing Python 3.11.18 with `-B` performed storage and permission scans. Local `node --check` validated the three operator scripts before their successful executions.

Actual command results:

| Operation | Result |
|---|---|
| Complete account filesystem scan and external-target scan | Exit 0; no scan errors in the accepted measurements |
| Hostinger database metadata list | Exit 0; 24 account databases before provisioning |
| Native production dump | Exit 0 |
| Native ZIP create / `unzip -tq` | Exit 0 / exit 0 |
| `sha256sum -c SHA256SUMS` | Exit 0 before restore |
| Isolated database creation | CLI exit 0 |
| Isolation checks | Both production probes denied as expected |
| Native isolated SQL import | Exit 0 |
| Isolated native redump | Exit 0 |
| Row/schema/FK/table checks | PASS |
| Private ZIP extraction / file hashes | Exit 0 / exit 0 |
| Postflight production metadata | Exit 0 |
| Final native production preservation comparison | Exit 0; exact match |

During helper preparation, an initial JS syntax check/stream attempt failed before execution and a quoted Python credential-file writer failed before any database provisioning. Both operator-script issues were corrected; the final successful commands and artifacts above are the accepted run. Neither failure changed production or created a partial backup/database. An exploratory external-symlink discovery pass encountered an inaccessible runtime symlink target; it was not used as the capacity measurement. The complete accepted home scan and separately bounded scan of identified external account-owned configuration targets reported no errors.

Local non-secret evidence:

- `account-usage-scan.json`, `external-config-usage.json`, `account-database-usage.json`.
- `database-preflight.json`, `private-file-preflight.jsonl`, `database-postflight.json`.
- `backup-result.json`, `isolated-database-creation.json`, `restore-result.json`.
- `private-permissions-postflight.json`, `preservation-result.json`.

Private remote evidence in the backup directory includes `SHA256SUMS`, `database-proof.json`, `backup-result.json`, `isolation-proof.json`, `restore-verification.json`, `restored-comparison.sql` and `preservation-result.json`. These are ordinary files for this drill, not a new backup framework or encryption format.

## 9. Remaining limitations and recommendation

1. This installation currently has no populated customer/payment/bill records or retained upload/Studio files. Schema, empty financial tables and all existing rows were recovered exactly; populated CAB/OBB, deduction allocation, dishonour/reversal and nonempty file-reference recovery were **not exercised by this production snapshot**. No synthetic records were inserted into production or the restored snapshot.
2. SQL and ZIP are intentionally not additionally encrypted. Their confidentiality depends on server-account security and the verified 0700/0600 permissions. Transfer only through an authenticated private channel.
3. This drill had no durable-file references and unchanged configuration. No application-enforced write pause was installed. For future populated uploads/Studio assets, follow the runbook's coordinated no-edit window and verify every captured reference; separate SQL and filesystem copies are not inherently one atomic snapshot.
4. Disk/inode capacity was established by conservative account-specific filesystem plus provider database measurements, not a live hPanel aggregate counter. Capacity is time-specific; recheck before larger backups.
5. Application source/releases, Python/Tesseract and hosting settings are not included in these two data-backup files. Keep the separately prepared application release/rollback packages.
6. The isolated database/user and restore directory remain restricted for review. No automatic deletion was performed; later cleanup must name only these exact disposable resources. Existing backups remain untouched.
7. This is one verified manual recovery point, not automated retention, scheduling or a production recovery/cutover test. No authorization to deploy or restart is implied.

**Recommendation: PASS for this standard SQL/ZIP backup and isolated recovery drill of the current installation.** Keep the backup pair and checksum manifest private. Production cutover, OCR deployment and any future restoration into a live target remain separate operations.