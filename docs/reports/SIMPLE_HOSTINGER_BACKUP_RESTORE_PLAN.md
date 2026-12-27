# Simple Hostinger backup and restore plan

Prepared 27 December 2026. **Commands below are for later authorized use; no backup or restore was performed.** All four Bash command blocks passed `bash -n` syntax-only validation on Hostinger; none was executed.

Use two ordinary files:

- `database.sql`: the complete Union Traders MariaDB database.
- `private-files.zip`: existing private configuration and persistent files.

Keep the existing `APP_ENCRYPTION_KEY` and `database-config.enc` **unchanged**. No GPG, additional encryption, new keys or custom backup service is required. SQL and ZIP contents are not encrypted by this procedure: they contain confidential data/secrets, so keep them in a private 0700 directory, files 0600, and transfer only through SSH/SFTP.

## 1. What is backed up

| Item | Current value/location |
|---|---|
| Database | `u963318110_firms` |
| Database user | `u963318110_firms` |
| Host / port | `localhost` / `3306`, as actually saved by the application |
| Private root | `/home/u963318110/domains/firms.mzpospro.com/app-private` |
| Configuration | `production.env`, including the existing application key |
| Saved encrypted connection | `data/database-config.enc` |
| Retained PO uploads | `data/uploads/`, when present |
| Studio images, fonts and stationery | `data/studio-assets/`, when present |
| Preserved document PDFs | `data/studio-pdfs/`, when present |

At the last inspection: **55 InnoDB tables, 15 applied migrations, and no retained PO/Studio/PDF file references**. Only `data/database-config.enc` was present in the data directory. Include the optional directories automatically when they exist; do not assume they will stay empty.

Keep the verified application release/rollback ZIPs separately. These two data-backup files do not replace application code, installed Python/Tesseract, or Hostinger settings. Do not include old backups, logs, OCR scratch, unsaved temporary uploads, `node_modules` or virtual environments. If a future application version adds another durable private location, add it to the list before backing up.

Verified on Hostinger: `/usr/bin/mariadb-dump`, `/usr/bin/mariadb`, `/usr/bin/zip`, `/usr/bin/unzip`, `/usr/bin/gzip`, `/usr/bin/mktemp` and `/usr/bin/sha256sum` are available. Native MariaDB tools are version 12.3.4.

## 2. Before a backup

1. Confirm enough **account quota** is available in hPanel; shared `df` free space is not the account allowance. Do not delete existing backups to make space automatically.
2. Arrange a short **no-edit window**: ask users to finish saves, uploads, deletions and PDF generation, then avoid changes until SQL and ZIP finish. Leave the website running. Do not deploy, migrate, change settings or rotate keys during this window.
3. Use the database password privately when prompted. Do not put it into commands, scripts or chat. Do not run `set -x`.

`--single-transaction` gives a consistent InnoDB database snapshot while the site runs. The no-edit window keeps the separate ZIP consistent with that snapshot. This is operator coordination, not an application-enforced lock: if users/background jobs continue changing durable files, do not assume the pair is consistent. Repeat during a quiet window and check every restored file reference before accepting it.

## 3. Create SQL and ZIP backups

Run in **Bash over SSH**, only when backup execution is authorized. Stay in the same shell for this section.

```bash
set -euo pipefail
umask 077
set -o noclobber

private_root=/home/u963318110/domains/firms.mzpospro.com/app-private
backup_dir=$(/usr/bin/mktemp -d "/home/u963318110/uts-backup-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
chmod 700 "$backup_dir"

# Password is requested interactively, never included on the command line.
/usr/bin/mariadb-dump --no-defaults \
  --host=localhost --port=3306 --protocol=TCP \
  --user=u963318110_firms --password \
  --single-transaction --quick --skip-lock-tables --no-tablespaces \
  --routines --events --triggers --hex-blob --tz-utc \
  --skip-add-locks --skip-disable-keys \
  -- u963318110_firms > "$backup_dir/database.sql.partial"

test -s "$backup_dir/database.sql.partial"
mv -n -- "$backup_dir/database.sql.partial" "$backup_dir/database.sql"

cd "$private_root"
test -f production.env
test -f data/database-config.enc
members=(production.env data/database-config.enc)
for folder in data/uploads data/studio-assets data/studio-pdfs; do
  if [[ -d "$folder" ]]; then members+=("$folder"); fi
done

# Stop on symlinks; copy only the actual private files/directories.
if [[ -n "$(find "${members[@]}" -type l -print -quit)" ]]; then
  echo 'Stop: unexpected symlink in private files.' >&2
  exit 1
fi

# Record original bytes, including the unchanged key-containing environment.
find "${members[@]}" -type f \
  ! -name '.staging-*' ! -name '*.staging' -print0 \
  | sort -z | xargs -0 sha256sum > "$backup_dir/private-files.sha256"

test ! -e "$backup_dir/private-files.zip"
/usr/bin/zip -q -r "$backup_dir/private-files.zip" "${members[@]}" \
  -x '*/.staging-*' '*.staging'
/usr/bin/unzip -tq "$backup_dir/private-files.zip"

# Detect changes during copying. Any failure means this pair is not accepted.
sha256sum -c "$backup_dir/private-files.sha256" > "$backup_dir/private-check.log"

cd "$backup_dir"
sha256sum database.sql private-files.zip private-files.sha256 > SHA256SUMS
chmod 600 database.sql private-files.zip private-files.sha256 SHA256SUMS private-check.log
printf 'Backup files created in: %s\n' "$backup_dir"
```

Each run gets a new private directory outside `public_html`, `hbuilds` and application private storage. The commands do not update an earlier ZIP or overwrite an earlier backup. A failed dump remains `.partial`; stop and investigate instead of treating it as success. The dump names only this database, not other Hostinger databases, and deliberately omits `--databases`/`--all-databases`.

Keep the SQL, ZIP and checksum files together. Download them through SFTP/SCP into a restricted folder on your own computer. Do not upload them to the website document root or send them through public links. A checksum checks corruption, not encryption or protection against an attacker replacing both files and hashes.

The primary format above is `.sql`. If `.sql.gz` is preferred, gzip a **separate copy** after a successful backup; preserve the original until the compressed copy passes `gzip -t`, and regenerate its SHA-256 entry. No special application restore format is involved.

## 4. Restore-test prerequisites

**Never use the production database or private directory for the test.**

In hPanel, under this account's MySQL/MariaDB management:

1. Create an empty test database, for example `u963318110_utrestore`.
2. Create a separate test user, for example `u963318110_utrestorer`.
3. Grant that user access **only to the test database**, with the permissions needed to import its tables/objects. Do not grant it access to `u963318110_firms` or unrelated databases. Use the actual names hPanel assigns if they differ.

Do not change production credentials. The dedicated test user is important: it prevents a SQL statement from writing to production even if the dump contains a qualified source-schema reference. The current inspection found no routines/events/triggers/views; recheck if those are added. A dump containing such objects needs its object/DEFINER/schema references reviewed before restore; do not blindly replace schema names inside SQL.

Restoration is **not yet verified**: no production backup was created or supplied for this task. The following commands perform that verification later, against the separate target only.

## 5. Import SQL and extract ZIP into isolated targets

Start a new Bash session. Replace `backup_dir`, `test_db` and `test_user` with the actual backup and isolated hPanel names. Do not change `source_db`.

```bash
set -euo pipefail
umask 077

backup_dir=/home/u963318110/uts-backup-REPLACE_WITH_ACTUAL_DIRECTORY
source_db=u963318110_firms
test_db=u963318110_utrestore
test_user=u963318110_utrestorer

[[ "$test_db" == u963318110_* && "$test_db" != "$source_db" ]]
[[ "$test_user" != u963318110_firms ]]
cd "$backup_dir"
sha256sum -c SHA256SUMS
/usr/bin/unzip -tq private-files.zip

# All SQL below authenticates as the isolated test user.
# Password prompts occur again for each client invocation.
empty_count=$(/usr/bin/mariadb --no-defaults \
  --host=localhost --port=3306 --protocol=TCP \
  --user="$test_user" --password --database="$test_db" \
  --batch --skip-column-names \
  --execute="SELECT
    (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()) +
    (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema=DATABASE()) +
    (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE()) +
    (SELECT COUNT(*) FROM information_schema.events WHERE event_schema=DATABASE());")
[[ "$empty_count" == 0 ]]

# This host's event scheduler was OFF at inspection. Require that for the test.
scheduler=$(/usr/bin/mariadb --no-defaults \
  --host=localhost --port=3306 --protocol=TCP \
  --user="$test_user" --password --database="$test_db" \
  --batch --skip-column-names --execute='SELECT @@event_scheduler;')
[[ "$scheduler" == OFF || "$scheduler" == DISABLED ]]

/usr/bin/mariadb --no-defaults \
  --host=localhost --port=3306 --protocol=TCP \
  --user="$test_user" --password --database="$test_db" \
  --binary-mode --skip-reconnect < "$backup_dir/database.sql"

restore_dir=$(/usr/bin/mktemp -d "/home/u963318110/uts-restore-test-XXXXXX")
chmod 700 "$restore_dir"

# Use only this runbook's own ZIP, already checksum-checked above.
# Inspect the listing: only production.env and the selected data/... paths belong.
/usr/bin/unzip -Z1 "$backup_dir/private-files.zip"
```

Check that the displayed archive paths are only `production.env`, `data/database-config.enc` and the selected `data/uploads/`, `data/studio-assets/`, `data/studio-pdfs/` trees. **Stop** if there are absolute paths, `..` components, links or other unexpected members. Then continue in the same shell:

```bash
/usr/bin/unzip -q "$backup_dir/private-files.zip" -d "$restore_dir"
find "$restore_dir" -type d -exec chmod 700 {} +
find "$restore_dir" -type f -exec chmod 600 {} +

cd "$restore_dir"
sha256sum -c "$backup_dir/private-files.sha256"
printf 'Isolated files restored in: %s\n' "$restore_dir"
```

This verifies `production.env`, including the original `APP_ENCRYPTION_KEY`, and `database-config.enc` match the backed-up bytes. Nothing decrypts, regenerates or rewrites them. **Do not start the application from this directory or load the restored production environment**: its unchanged connection file still identifies production. The drill verifies SQL and file restoration directly; an application-level staging test requires a separately configured isolated connection and must never reuse the production adapter unchanged.

For a `.sql.gz` backup, use `gzip -t` first, decompress to a new private `.sql` file, then use the same import command. Do not ignore an import error or use `--force`. If import fails or is interrupted, leave that test target marked failed and use a **new empty test database** for the next attempt. Never reset production to retry.

## 6. Check the restored database and private files

Run these read-only checks **with the test user and test database**:

```bash
/usr/bin/mariadb --no-defaults \
  --host=localhost --port=3306 --protocol=TCP \
  --user="$test_user" --password --database="$test_db" \
  --execute="
    SELECT DATABASE() AS restored_database;
    SELECT COUNT(*) AS table_count FROM information_schema.tables
      WHERE table_schema=DATABASE() AND table_type='BASE TABLE';
    SELECT COUNT(*) AS migration_count FROM uts_knex_migrations;
    SELECT is_locked FROM uts_knex_migrations_lock;
    SELECT file_path, checksum FROM uts_ocr_extractions
      WHERE file_path IS NOT NULL AND file_path<>'';
    SELECT storage_key, byte_count, sha256 FROM uts_document_template_assets;
    SELECT storage_key, byte_count, pdf_sha256 FROM uts_document_pdf_artifacts
      WHERE state='ready';
  "
```

At the currently inspected schema, expect **55 tables, 15 migrations and migration lock 0**. Compare against the actual captured version if it has changed. For every returned file reference, confirm that it exists beneath `restore_dir` and its hash/size matches the database. The last inspection had no such rows, but a later backup may contain them. Keep listings private.

Before calling the backup verified, also check restored relationships and the relevant customer/bill/payment totals against the captured backup's records, preserving decimal values. Do not compare a restored snapshot blindly with a live system that has since changed. Do not modify balances or regenerate missing preserved PDFs to make a check pass. SQL import success and ZIP CRC checks alone do not prove financial/file completeness.

Record the backup path/date, SQL/ZIP hashes, isolated database/directory, import exit status and verification results. Keep the test database/private directory restricted until the operator approves cleanup; delete only those explicitly identified test resources later. Do not run a broad database/directory cleanup command.

## 7. Actual recovery later

Actual recovery uses the **same two operations: SQL import and ZIP extraction**, on an explicitly approved empty replacement database and private directory. It is a separate authorized operation, not permission to overwrite the running installation.

- Preserve the existing installation first. Do not drop/reset production or restore an entire Hostinger account over unrelated sites/databases.
- Keep the original environment/key and encrypted connection file together unchanged. Direct reuse requires the recovered database endpoint/name/user/password still to match that connection file. A new test database does not automatically make an unchanged production connection file point to it.
- Preserve the application's code/adapter and restore correct private ownership, file modes and paths.
- Do not run the installer/migrations as part of the data import or start a restored app before checking its target. A live cutover/session policy needs separate approval.

**Recommendation:** use this standard SQL + ZIP procedure for the next authorized backup and isolated restore drill. Until a real drill passes, describe recovery as **planned, not verified**. No additional encryption system, key or backup framework is required by this simplified plan.
