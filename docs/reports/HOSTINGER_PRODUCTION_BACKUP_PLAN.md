# Union Traders — Hostinger production backup and recovery plan

Assessed 27 December 2026, approximately 15:10 PKT. Site: `firms.mzpospro.com`.

## Recommendation and execution boundary

**GO for preparing and rehearsing a Linux-native backup/restore runner with synthetic data. NO-GO for declaring production recovery verified or starting an unattended production backup under this assessment.**

An online logical backup is technically feasible: native MariaDB tools are installed, all 55 application tables are InnoDB, and the application account has database-scoped privileges. A complete recovery point must join a consistent SQL snapshot with the exact private files and key dependencies it references. Its status becomes **verified recoverable** only after decryption and isolated restoration succeed. Merely producing a ZIP, SQL file or matching provider timestamp is insufficient.

No production backup, dump, restoration, key provisioning, filesystem write probe, application restart, configuration change or business-record mutation was performed. Only this plan and local assessment evidence were created. Read-only database inspection used metadata/aggregate queries in a read-only transaction followed by rollback; private configuration was decrypted in memory only to use the existing authorized connection. No passwords, encryption keys, tokens, connection-file contents, document filenames or business rows were printed or copied into the report.

## 1. Current production inventory

### Database and connection configuration

| Component | Confirmed location/state |
|---|---|
| Actual configured database | **`u963318110_firms`**, user **`u963318110_firms`**, host **`localhost`**, port **3306**. This comes from the application's decrypted saved configuration, not an inferred hostname from older provisioning metadata. |
| Server | MariaDB **12.3.4-MariaDB-log**; current default transaction isolation **READ-COMMITTED**; event scheduler **OFF**. |
| Tables | **55 base tables, all InnoDB**. Metadata allocation estimates: data 901,120 bytes; indexes 1,572,864 bytes, total 2,473,984 bytes (~2.36 MiB). These are allocation estimates, not SQL-dump sizes or proof of an empty database. |
| Other visible objects | Zero routines, triggers and events; the table inventory returned only base tables, hence zero views at inspection. Recheck at capture time; back up any later objects too. |
| Migrations | Packaging assessment recorded all 15 applied, zero pending and lock 0. Recheck before capture/cutover; do not run migrations to “prepare” a backup. |
| Private environment | `/home/u963318110/domains/firms.mzpospro.com/app-private/production.env`, 715 bytes, mode 0600. The deployed adapter loads this file. |
| Encrypted connection file | `/home/u963318110/domains/firms.mzpospro.com/app-private/data/database-config.enc`, 276 bytes, mode 0600. Existing AES-256-GCM envelope contains the application connection configuration. |
| Connection-file key | `APP_ENCRYPTION_KEY` in the private environment exists and has the expected 64-hex format. Preserve its exact existing value privately; do not regenerate it for backup. |
| Other configuration dependencies | Existing `INSTALLATION_SECRET` is present. No SMTP password was configured; `LOCAL_MAILBOX=false`. Preserve any future SMTP/external-provider secrets in encrypted configuration backup rather than enumerating values. |

`DATABASE_URL` in Hostinger managed settings is not this application's authoritative Knex connection configuration. Restoring the key without the matching encrypted connection file, or that file without the matching key, does not recover connectivity. See `server/src/services/database-config.service.ts:82`, `server/src/database/knex.ts:4` and the deployed `server/hostinger.cjs` adapter preserved in the rollback package.

The metadata connection reported no TLS cipher. Its configured endpoint is host-local. Do not move that connection to an untrusted remote network or open port 3306 for backup. Use the host-local client and SSH for transferring encrypted output; a remote database endpoint would require separately verified TLS and certificate handling.

### Durable private files versus temporary work

Private root:
`/home/u963318110/domains/firms.mzpospro.com/app-private/data/`.

| Category | Backup treatment | Current observation |
|---|---|---|
| `database-config.enc` | Required, encrypted along with the matching private environment/configuration capsule. | Present; sole file under the data root. |
| `uploads/<48-hex>.pdf` | Retained original PO/source PDFs. Preserve exact bytes and reference checksum. | No directory/files; database aggregate reports **0 nonempty retained file references**. |
| `studio-assets/<48-hex>.(png\|jpg\|ttf\|pdf)` | Required images, logos, custom fonts, stationery and retained layout dependencies. Preserve all snapshot-required identities/hashes. | No directory/files; database asset rows **0**. |
| `studio-pdfs/<snapshot UUID>/<48-hex>.pdf` | Required preserved commercial PDFs. Ready artifacts are not assumed regenerable. | No directory/files; ready artifact rows **0**, non-ready artifact rows **0**. |
| `backups/`, `database-backups/`, backup journals/key wrappers | Existing recovery history may be valuable; inventory separately, do not recursively include old backup archives in every new one. | Absent under the inspected data root; no backup path/key override configured. |
| `local-mail/` | Sensitive development mail/reset links; not normal durable business state. Do not restore expired links into an exposed application. | Absent and local mailbox disabled. |
| `restores/`, staging files, locks | Operator/test artifacts or incomplete work; do not treat as authoritative business data. Preserve separately only if positively identified as needed. | Absent under inspected data root. |
| In-memory temporary PO review/uploads; `/tmp/uts-ocr-ipc-*` | Ephemeral, intentionally outside recovery of committed business state. Do not capture partial OCR jobs, unsaved reviews or process locks. | Not enumerated as business data. A backup will not recover unsaved in-memory user work. |

Private-file metadata enumeration found no symlinks. No document contents were read. These zero counts are point-in-time findings: later uploads/Studio use change the required file set immediately. They do **not** mean finance/master/transaction tables contain no data.

Other account-private material:

- `app-private/production.env.before-tesseract`, mode 0600, 621 bytes: older sensitive configuration. Do not substitute it for the current environment. Preserve as a separately labelled encrypted historical capsule only if needed by the operator; do not accidentally restore stale secrets/settings.
- `app-private/Union_Traders_Hostinger_20261227.zip`: existing code archive, 3,649,967 bytes, mode 0644 inside a 0700 parent. It is not a database/private-data backup. The newly verified local release/rollback packages are documented in `HOSTINGER_OCR_DEPLOYMENT_PACKAGE_REPORT.md`.
- `placeholder-before-deployment.php`: older private placeholder/site material, 42,559 bytes, mode 0600. It is not a Union Traders data dependency; do not mix it into a current business recovery set without a separate need/review.
- `ocr-runtime/python-env` and `ocr-runtime/tesseract`: installed runtime dependencies outside the release, not financial records. Preserve paths, package/version inventory, language-data requirements and reproducible installation materials. Optional encrypted runtime-image archival needs its own storage budget. Do not copy a Windows virtual environment into Linux recovery.
- Hostinger managed configuration, DNS/TLS/routing and adapter/dependency/code hashes: record non-secret settings separately; escrow secret settings privately. A code ZIP does not recreate these resources.

## 2. Backup availability changed since the package report

A **new scheduled provider backup appeared during this assessment**, superseding the earlier “no current `firms` snapshot” finding:

| Item | Fresh read-only provider metadata |
|---|---|
| Shared archive ID | `b452aa016b31bbe920c62de4b803c025` |
| Account file snapshot | `85dc4d7b`, `2026-12-27T10:03:03Z` = **15:03:03 PKT**; listed size 12,024,004,568 bytes |
| Target database snapshot | `ec126257`, `u963318110_firms.20261227100303.sql.gz`, same time; listed size **74,287 bytes** |
| Origin | `scheduled`; no recent backup requests listed |

No backup creation was requested by this task. No provider archive was downloaded/opened/restored. A `.sql.gz` name proves compression naming, not encryption; provider encryption/access policy remains unverified. Shared archive ID/timestamp does not establish application-atomic DB/file consistency or inclusion of `app-private`/`ocr-runtime`/key material. Hostinger must confirm scope, retention, access and a supported download/isolated-target restore method. Do not invoke account-wide “restore files” or “restore database” to test this against the running site.

The provider recovery point is useful existing evidence and should be retained. It can satisfy the release recovery gate only after its relevant contents, confidentiality and isolated restoration are verified. Do not assume it is unusable simply because it was not created by our runner, or verified merely because it is listed.

## 3. Linux tools, access and available-storage verification

Confirmed binaries:

```text
/usr/bin/mariadb-dump   MariaDB 12.3.4 client 10.20
/usr/bin/mariadb        MariaDB 12.3.4 client 15.2
/usr/bin/gpg            GnuPG 2.3.3 / libgcrypt 1.10.0
/usr/bin/openssl        OpenSSL 3.5.10
/usr/bin/tar
/usr/bin/gzip
/usr/bin/rsync
```

Dump/client versions match the server major; prefer these over MySQL clients or an old workstation importer. Modern MariaDB dumps can contain a sandbox command not understood by older/MySQL clients. [MariaDB dump documentation](https://mariadb.com/docs/server/clients-and-utilities/backup-restore-and-import-clients/mariadb-dump).

`age`, `quota` and `getfacl` did not resolve through inspected SSH PATH. GPG's help lists `--recipient-file`, `--no-encrypt-to`, `--force-mdc`, `--no-options`, `--no-autostart`, `--batch` and `--status-fd`. No keys/keyrings were enumerated, generated or imported, and no cryptographic self-test or production encryption run was performed.

Permissions observed for SSH UID 963318110:

- Home 0710, domain directory 0755, `app-private` and its `data` directory 0700, current configuration files 0600. Paths are owned by that UID, not symlinks, and have no POSIX ACL xattr names visible through `os.listxattr`.
- Parent directories report read/write/search access for that UID. This is **metadata/access-check evidence**, not an actual write, quota or durability test. Private-key/credential files must remain 0600, newly created private directories 0700.
- Proposed destination `/home/u963318110/uts-recovery/` does not exist; it was not created. It is outside all website/public/release/private-data/runtime paths. Resolve/check its final path and reject symlinks before future creation.
- Filesystem reports about **11.4 TB decimal free** and ~185.6 million free inodes; that is shared filesystem capacity, **not account free quota**. Order plan name is `hostinger_unlimited_v2`; returned plan metadata has no numeric disk/inode-quota field. “Unlimited” is not a verified usable-space guarantee. Confirm account bytes/inodes and provider policy in hPanel/support before capture.

Initial conservative operating reservation: **at least 1 GiB of confirmed account headroom** for this currently small database/config-only capture, plus existing backups/retention, and capacity for the isolated restore on a separate machine. Recompute from actual data growth and pilot dump measurements: reserve at least the maximum of this initial floor and `2 × estimated uncompressed SQL + 2 × selected durable-file bytes + largest single file + 64 MiB scratch`, with additional room for failure/quarantine generations. Treat this as an operator safety budget, not a compression bound. Apply an explicit byte/output cap below available quota and stop before the reserve is exhausted. No automatic deletion of old backups to make space.

## 4. Required permissions and missing prerequisites

| Requirement | Current evidence / action needed |
|---|---|
| SSH | Authenticated account can read required code/config/files; keep BatchMode and known-host verification. Only a named authorized operator/runner should execute capture. |
| Database export | Current account has schema-scoped **ALL PRIVILEGES** and global USAGE; no global privilege is inferred. SELECT, SHOW VIEW, TRIGGER and EVENT are covered at that schema scope. Native dump authentication and object visibility/privileges must still pass the bounded rehearsal. Do not request global FILE/SUPER/RELOAD or flush locks for the proposed simple snapshot. Additional routine visibility requirements must be checked if routines appear. |
| Storage | Numeric account quota/free space/inodes, destination exclusion from public serving and successful private write/cleanup rehearsal remain unverified. No production destination created. |
| Encryption recipient | A recovery custodian must supply a separately verified recipient public-key file/fingerprint and demonstrate possession of its offline private key. No production backup encryption key is provisioned by this plan. |
| Isolated restore | A separate controlled Linux VM/database instance and encrypted workspace are required; neither was created here. Prefer a machine with **no route/access to production DB**. |
| Provider recovery | Confirm provider snapshot scope/encryption/retention and isolated download/restore permissions; do not invoke live restore endpoints. |
| Operator coordination | Freeze deployments/schema changes and key/config rotation during capture, without restarting the website or blocking normal transactions. If that coordination cannot be guaranteed, abort/retry rather than accept a potentially inconsistent backup. |

Future creation of a dedicated database backup account would require separate administrative authorization; do not change privileges or passwords during this assessment. Likewise, provisioning an isolated target, an offsite vault, backup key custody and recovery-drill changes are future approved actions, not completed prerequisites.

## 5. Consistency strategy without stopping the website

### Database snapshot

Use **native `mariadb-dump --single-transaction --quick --skip-lock-tables`**, not a series of unrelated application SELECTs. All current base tables are InnoDB. Normal reads/writes may continue; do not run DDL, migrations, TRUNCATE, table renames or key/config rotation during the operation. The database point is the dump's consistent transaction snapshot, not “the state at upload completion.” Metadata locks/I/O and undo retention can still affect latency; there is no promise of zero performance impact. MariaDB documents transactional consistency and the need to avoid concurrent DDL. [MariaDB `--single-transaction`](https://mariadb.com/docs/server/clients-and-utilities/backup-restore-and-import-clients/mariadb-dump).

**Do not use the current legacy full-backup helper as the online-consistency mechanism.** `server/src/services/backup.service.ts:23` opens a default Knex transaction, locks asset/PDF rows and reads tables separately; it does not explicitly set REPEATABLE READ. With the observed READ-COMMITTED default, those reads are not proven to share one historical snapshot under concurrent changes. Its row locks can also delay related writes, and PO file purge is not covered by those two asset locks. This is a source/metadata-based risk finding, not a destructive production reproduction or a code fix in this task.

The Phase 4 database-only service is not a drop-in Linux solution either: its default native paths are Windows paths and its key loading uses Windows CurrentUser DPAPI (`database-backup-key.service.ts:53`), with Windows task integration. Supplying Linux binary paths alone does not make the default key/scheduler implementation compatible. Do not click its production backup/restore API or provision/rotate its key as a workaround.

### Database plus files

A directory copy at roughly the same time as an MVCC dump is **not inherently atomic**. Assets and ready PDFs use immutable keys, but Studio asset deletion and permanent PO purge commit DB changes then unlink files (`document-studio-library.service.ts:311`, `business.routes.ts:273`). A snapshot may still reference a file removed during copying. Do not silently omit such files or regenerate preserved PDFs.

Use an **optimistic capture with mandatory restore-based completeness validation**, keeping the site online and avoiding source row locks:

1. Capture the current private environment and encrypted connection file as one encrypted configuration capsule; record their hashes in the encrypted manifest. Re-read/hash both at the end and require exact equality, otherwise abandon the generation.
2. Before the SQL dump, copy existing allowlisted durable files into an encrypted **pre-capture pack**, preserving immutable relative identities, lengths and SHA-256. No symlinks/traversal or partial `.staging` files. With today's observed inventory this pack is empty, which must be recorded explicitly.
3. Produce the native single-snapshot encrypted SQL dump; then produce an encrypted **post-capture pack** of current allowlisted durable files. Preserve both packs; never mirror with `--delete` or overwrite an earlier copy of an immutable identity. Different bytes at the same supposedly immutable key are an error.
4. Decrypt and import SQL only on the isolated recovery host. From **that restored snapshot**, enumerate retained PO paths, Studio assets and ready PDF artifact identities plus expected sizes/checksums. Resolve each from the captured packs. If needed, request only a missing immutable identity from production through a separately authorized bounded read and create another encrypted supplemental pack; never alter the snapshot to hide the missing object.
5. Every referenced file must match exact expected bytes/hash/size. Unknown/unreferenced extra files do not make the snapshot inconsistent, but quarantine them separately; restore only the reference-selected set into the application private tree. Pending/failed PDF attempts are not falsely promoted to ready. Current inspection's zero file-reference counts must be **reconfirmed in the restored dump**, not assumed from this plan.
6. Only after all database/file/config checks pass is the combined recovery point accepted. If a referenced file was deleted before either copy and cannot be recovered exactly, mark that generation **incomplete** and retry a fresh snapshot (bounded attempts, no load loop). Never label partial capture successful. If repeated churn prevents a complete set, obtain provider-coordinated DB/filesystem snapshots or separate permission for a short, specifically controlled destructive-file-operation pause; do not invent an atomic snapshot guarantee.

This procedure yields a restorable application state at the SQL snapshot when verification passes, while normal application writes continue. It does not guarantee first-attempt success under arbitrary deletion churn. A source manifest queried in another live transaction is not the dump's snapshot and must not be used as authoritative reference/count proof.

## 6. Confidentiality and key custody

Use an established Linux-native encryption tool, **GnuPG public-key encryption**, rather than writing a new cryptographic format or using ZIP-password protection. The installed tool supports recipient-file encryption; the recipient public key may be on the server, while its private key/passphrase remains with the recovery custodian off-host. An external encryption key prevents loss of the application key from automatically exposing every backup. [GnuPG encryption operations](https://www.gnupg.org/documentation/manuals/gnupg/Operational-GPG-Commands.html).

Required policy:

- Verify the recipient fingerprint through a trusted separate channel, key validity/expiry and decrypt capability before production capture. Do not blindly select a key by email or replace it without approval.
- Encrypt SQL, file packs, manifest and the configuration capsule before persistent backup storage or transfer. The capsule contains the current environment, including `APP_ENCRYPTION_KEY`/installation secret, and `database-config.enc`; its outer recovery decryption key must be separate. Keep at least two protected offline recovery-key copies with access records. Do not place an unencrypted recovery private key beside the archives or in repository/ZIP/chat.
- Use AES-256 within the tool's authenticated/integrity-protected OpenPGP format, with modification detection enabled. Do not force unsupported AEAD options merely because the application uses GCM elsewhere; this is a separate documented backup format. Require complete authenticated decryption before any SQL execution/extraction. Never use `--ignore-mdc-error`, treat a compressed archive alone as encrypted or rely on an unauthenticated hash for malicious-tampering protection.
- Directory 0700, all plaintext credential/log/temporary files 0600, umask 077; avoid world-readable shell history/command arguments/environment passwords. Do not enable `set -x` or print full dump errors, because they may include SQL/data/credentials. Sanitize public logs; keep detailed diagnostics protected.
- SHA-256 sidecars detect accidental corruption; keep a trusted offsite receipt or custodian-signed manifest as an independent authenticity anchor. An attacker who can replace both an archive and its hash cannot be detected by the hash alone.
- Transfer only encrypted output through verified SSH/SFTP to an approved offsite location; verify size/hash at both ends and validate decryption there. Do not publish backup links through the website. Treat decrypted restore workspaces as sensitive production copies with restricted access and a disposal policy.
- Keeping plaintext off persistent SQL/tar staging is preferable: stream through pipes/FIFOs into encryption. A very short-lived 0600 native-client option file may still be required for authentication; create exclusively in the private run directory and unlink in `finally`. Secure deletion is not guaranteed on shared/SSD storage, so do not promise `shred` erases snapshots. Use offline/encrypted recovery storage for any decrypted SQL.

## 7. Exact future capture procedure — prepared, not executed

The following is an operator/runbook specification. A standalone bounded runner implementing the safety checks must be rehearsed with synthetic data first. **No new production backup runner was implemented/installed and no placeholder script below should be assumed to exist.** Do not run the application bootstrap, installer, `npm run backup`, `db-backup` or restore CLI as a substitute.

### A. Preflight and exclusive private workspace

1. Obtain explicit capture authorization, account quota/headroom confirmation, approved recipient public key/fingerprint and named offsite/isolated-restore custodians. Prefer the existing fresh provider recovery point if its coverage and isolated restore can be verified; otherwise use the logical export sequence here. Neither approach is accepted without validation.
2. Record source host/schema, server/tool versions, code/adapter hashes, all object/table engines and migration names/lock, only non-secret configuration names, file inventory counts and current provider snapshot IDs. Confirm source exactly `u963318110_firms`, all base tables InnoDB and no concurrent schema/config deployment. Never export another account database or system schemas.
3. Resolve proposed destination `/home/u963318110/uts-recovery` and require a non-symlink private path outside public/release/source data trees. Under authorization, create it exclusively if absent, 0700; if present, validate ownership/mode rather than replacing it. Use an exclusive operator lock (e.g. a dedicated `mkdir` lock); if it exists, stop and investigate rather than deleting it blindly.
4. Create a unique UTC timestamp plus random run ID using `mkdtemp`, 0700, then an isolated 0700 GPG home. Preallocate/check at least the reserve above. Every archive/log/option file uses exclusive create (`O_CREAT|O_EXCL` / `wx`) and starts as `.partial`. No `--yes` overwrite, reused fixed archive names or retention deletion during capture.
5. Build the client option file in memory from the existing decrypted configuration and write **once** into the run directory at 0600. Correctly escape quotes, backslashes and CR/LF; do not interpolate credentials into shell text. Include `[client]`, actual host/port/user/password, charset and chosen protocol. Keep it outside all tar/file manifests and unlink immediately after native children exit. Do not use `MYSQL_PWD`, `--password=...`, shell history or a command-substitution printout. Validate native connection/SSL/socket choices without disabling certificate checks to suppress errors.

### B. Capture encrypted components

Use a standalone supervisor with fixed argument arrays, no shell expansion of credentials, low priority (`nice +15`), one dump at a time and bounded monitoring. Initial operator budget: ten minutes maximum dump wall time, 256 MiB dump-stream ceiling and a measured account-safe output/I/O limit; these are initial caps to validate/revise before capture, not permission to silently truncate larger data. Abort and retain failure evidence when caps fire. Killing only the owned dump/encrypt process group, cleanup and failure publication must be tested. Do not signal the website's processes.

Core database command template (not executed; `RUN`/option file must be prepared above):

```sh
/usr/bin/nice -n 15 /usr/bin/mariadb-dump \
  --defaults-file="$RUN/client.cnf" \
  --single-transaction --quick --skip-lock-tables --no-tablespaces \
  --routines --events --triggers --hex-blob --tz-utc \
  --complete-insert --skip-extended-insert --order-by-primary \
  --skip-comments --skip-dump-date --skip-add-locks --skip-disable-keys \
  -- u963318110_firms
```

`--defaults-file` is the first **MariaDB** argument. No `--all-databases`, `--databases`, `--flush-logs`, `--master-data`, `--lock-all-tables` or `--force`. This exports the entire named database, including migrations/audit/financial/session/reset data; it does not create a target database or require system-table dumps. Explicit routines/events/triggers preserve future applicable objects. `--no-tablespaces` avoids unnecessary tablespace/global-privilege requirements. Inspect actual exit status and warnings privately; never accept “some tables exported” as success.

Pipe stdout directly to encryption; a SHA-256/byte-counting tee inside the supervisor may measure the plaintext stream without persisting it. The encryption child argument template is:

```sh
/usr/bin/gpg --no-options --homedir "$RUN/gnupg" \
  --batch --no-autostart --no-default-keyring --no-encrypt-to \
  --recipient-file "$VERIFIED_PUBLIC_KEY" \
  --cipher-algo AES256 --force-mdc --compress-algo none \
  --status-fd 3 --output - --encrypt
```

Input is stdin; output fd is opened exclusively by the supervisor as `database.sql.gpg.partial`, mode 0600. fd 3 points to a protected status log. No passphrase/private recovery key is needed on Hostinger for public-key encryption. Validate this precise GnuPG 2.3.3 pipeline in a synthetic rehearsal; if an agent/option compatibility issue occurs, stop and resolve it in rehearsal rather than changing production trust/key settings. Require **both** dump and encryption child exits 0 and successful encryption completion; a pipeline's last exit alone is insufficient. Bash `pipefail` is useful but does not replace owned-process/output cleanup and bounded supervisor checks.

In the same generation:

1. Produce the encrypted current configuration capsule before the dump, using fixed relative members `production.env` and `data/database-config.enc` under `app-private`. Stream a bounded tar into encryption, with no dereference/absolute members, then verify source hashes again after capture. Do not archive the entire domain or recursive backup directory.
2. Produce allowlisted pre/post file packs as described in section 5. Select regular complete files only, reject symlink traversal and invalid storage-key patterns, compute source/open-fd identity/length/hash consistency while copying. Preserve duplicates separately until verified; never overwrite one version with another. Errors/missing files are recorded as incomplete capture, not omitted from expected references.
3. Encrypt the capture manifest: run ID, UTC interval, source identity, isolation strategy, tool versions, server/object/engine/migration inventory, observed config/file hashes, dump byte count/plaintext digest, ciphertext digests/lengths, component exit statuses and code package hashes. Do not expose the private manifest on the website; no raw credentials belong in logs or public sidecars.
4. `fsync` file/directory and publish component names via **no-clobber** promotion (exclusive hard link on the same filesystem followed by unlinking only the owned partial file, or equivalent guaranteed no-replace operation). Do not use a rename operation that can overwrite an existing archive. Publish an exclusive **CAPTURED_UNVERIFIED** status after all components/manifest are complete. A missing component, truncated stream or stopped run remains failed/partial.
5. Remove the owned option file and temporary FIFOs in `finally`; retain encrypted failure output only in clearly labelled quarantine, never as verified success. Leave old successful backups untouched. Record generic failure type/exit code rather than plaintext SQL/paths/secrets in user-facing logs.
6. Copy encrypted components/manifests to approved offsite storage over SSH and compare hashes/lengths. Perform complete decryption and isolated recovery below. Publish an exclusive **VERIFIED_RECOVERABLE** receipt only after those checks; add the snapshot-derived required-file manifest/custodian verification evidence. Never overwrite a prior failed state with stale successful job data.

Do not start a scheduler or cleanup retention policy as part of this one-off predeployment capture. Keep the last independently restored recovery point and this predeployment generation; approve a later retention policy separately.

## 8. Isolated restoration procedure — prepared, not executed

**Preferred target:** an offline or tightly firewalled separate Linux VM with MariaDB 12.3.x and compatible client, encrypted disk/workspace and an empty disposable database. It must have no production DB credentials/network route and no public app endpoint. Keeping the schema name `u963318110_firms` **on that separate server** avoids unsafe schema-name rewriting without risking the original server. Same-name databases on different fully isolated servers are distinct targets; verify endpoint identity explicitly.

1. Verify trusted ciphertext manifest/receipt and each archive size/hash. Use an offline recovery private key through its supported agent/pinentry; never place passphrases in arguments/logs or on Hostinger. Decrypt into a **new exclusive 0600 file** on the encrypted workspace and require successful integrity/authentication completion before reading SQL or extracting tar. A command that emits plaintext before a final integrity error must result in quarantining/removing that owned output, not partial import. Do not pipe unauthenticated decryption straight into MariaDB.
2. Validate every tar member before extraction: relative path allowlist, no `..`, absolute names, symlinks, hardlinks to outside, device/FIFO entries or duplicate conflicting identities. Extract to a new 0700 recovery data tree with explicit ownership/modes, not into the production tree. Merge pre/post/supplemental packs only by immutable identity and verified hash. Keep extra unreferenced files quarantined outside application storage.
3. Provision a new isolated database/account **on the separate instance**, using unique isolated credentials. Confirm endpoint/instance identity, event scheduler OFF, zero tables/views/routines/triggers/events and no shared private mount. Reject nonempty/system/production targets. Creating/cleaning this target is a future isolated operation only.
4. Use an exclusive 0600 isolated client option file. Import the fully authenticated SQL with the matching native client, checking exact exit code and rejecting every error. Template:

   ```sh
   /usr/bin/mariadb --defaults-file="$ISOLATED_RUN/client.cnf" \
     --binary-mode --skip-reconnect -- u963318110_firms < "$VERIFIED_SQL"
   ```

   Never add `--force`. No production option file may be reused. Before SQL execution, inventory database objects/schema-qualified references/DEFINERs. Current object counts are zero, but future routines/views/triggers/events may retain qualified schemas or definer accounts. Same-schema isolated restore avoids textual schema replacement; incompatible definers/privileges must fail review, not be stripped blindly. Do not use `sed`/global string replacement inside SQL, comments or stored financial text. Any future target-name relocation needs the existing tested token-aware logic or separately reviewed support, with no production access.
5. On interruption/error, mark the disposable target failed; do not resume into a partially populated database or treat DDL as transactional. Start again on another empty isolated instance/schema after explicit target verification. Never drop/reset the active Hostinger database.
6. Validate **the restored snapshot**, without comparing it naively against a now-changing live source: table/object inventory, migration names and relationships; row/column/typed-value checks against the captured dump using a vetted parser/re-export proof; all FKs via anti-joins (turning FK checks back on alone does not retro-validate imported rows); unique identities/sequences; exact decimal/date/blob/Unicode preservation. No schema repair or missing-record fabrication is allowed to obtain a pass.
7. Enumerate required durable file references from the restored DB, then verify every selected PO checksum, asset hash/size, ready PDF hash/size and PDF validity. Cross-check current expected 0 references against **that actual dump**. Any missing referenced original or preserved PDF makes the recovery point incomplete. Do not regenerate historical document appearances as a substitute for exact bytes.
8. Verify current CAB/OBB, opening balances, advances, receipts, deductions/categories/order, selected-bill allocations, reversals/dishonour, canonical bills and audit/history invariants using the unchanged financial services **against the isolated database only**. Record redacted aggregate test evidence; do not copy customer/firm balances into public reports. The source database continues evolving, so independent current-source totals are not historical validation evidence.
9. For an isolated app smoke test, preserve the original recovered configuration capsule separately, but create **new isolated runtime connection configuration** encrypted with the recovered application key and containing only isolated credentials. Do not load the recovered production adapter/environment verbatim: it points to the live private file/DB. Use a reviewed staging-only adapter/config, explicit isolated `PRIVATE_DATA_DIR`, SMTP/external delivery disabled, no production domain/cookies/origin, scheduler/event processing disabled and network restrictions. Prevent bootstrap migrations until schema validation proves none are pending; do not start the installer.
10. Preserve raw recovered session/reset records in the encrypted recovery evidence, but invalidate sessions/password-reset tokens **only in the isolated runtime copy** before allowing any app access. Test restricted/admin document access and PDF/XLSX/manual-review behavior there. Actual future production cutover likewise needs an approved session/token invalidation and write-drain/switch plan; this drill is not permission to alter current production sessions.
11. Record restore duration, all checks, measured storage/resource use, known omissions, generation/ciphertext/code hashes and operator approval. Issue VERIFIED_RECOVERABLE only if complete. Destroy only positively identified disposable plaintext workspaces/instances under the retention policy; keep encrypted recovery materials/key escrow. Production health is not “tested” by connecting the restored app to production.

## 9. Specific risks, limits and go/no-go gates

| Risk/gate | Required treatment |
|---|---|
| Default READ-COMMITTED / legacy backup | Use native single-transaction export; do not assume the legacy per-table transaction is one snapshot. No source fix made in this planning task. |
| DB/files deletion race | Pre/post encrypted packs plus restored-reference completeness validation; retry/abort if a required identity cannot be recovered. No silent missing-file success. |
| Filesystem quota | Shared `df`/plan name do not prove account headroom. Obtain numeric account confirmation and bounded synthetic write test before production capture. |
| Current provider snapshot | Fresh target snapshot exists, but scope, encryption and isolated restore remain unverified. Ask Hostinger to confirm/readily export it; no live restore test. |
| New recipient/offsite storage | Public-key fingerprint, custodians, private-key recovery and offsite destination are not supplied/verified yet. Do not generate a production key casually or reuse the application key as the sole outer-backup key. |
| Performance | One low-priority streaming operation, strict caps and a quiet period; long snapshots retain undo and can add load. Abort owned backup children on resource/latency concern; no website restart/kill. No zero-latency-impact claim. |
| Native credential/SSL compatibility | Binaries/options exist, but no authenticated native export/import/encryption was run. Rehearse with synthetic isolated data first. Never disable TLS verification to conceal a remote certificate issue. |
| SQL objects and events | Include/validate all objects; prohibit concurrent DDL; keep isolated scheduler OFF. Account permissions/object visibility can change. |
| Recovery versus code rollback | Existing code ZIP rollback cannot recreate database/files/keys; a consistent recovered generation needs all of them. Do not combine arbitrary dates/key versions. |

**Final recommendation:** retain and investigate the newly available provider recovery point now; prepare/rehearse the Linux-native encrypted capture path above as a portable independently recoverable option. Authorize a production capture only after recipient custody, quota, destination and isolated-restore prerequisites are satisfied. Keep OCR production deployment **NO-GO until an actual complete recovery point has passed isolated restoration** (provider or native), alongside the separate managed-runtime acceptance requirements in `HOSTINGER_OCR_DEPLOYMENT_PACKAGE_REPORT.md`.

## 10. Read-only execution evidence

Local reads covered the package report and actual database/config/file-retention/backup/restore source. SSH read-only operations: binary lookup/version/help, directory/file metadata and ACL-xattr names, non-secret directory aggregate sizes/modes, filesystem free bytes/inodes and GPG supported-option names. No backup destination, recipient/keyring or client option file was created; GPG commands were version/option-listing only.

`artifacts/hostinger-backup-plan/inspect-database.mjs` was streamed to Node 22 with no remote script writes. It used `START TRANSACTION READ ONLY`, metadata/COUNT aggregates for engines/sizes/object counts/file references, `SHOW GRANTS FOR CURRENT_USER` reduced in memory to privilege/scope labels, session TLS metadata, then ROLLBACK. Actual secrets and raw grant authentication material were not emitted. Source environment/connection-file bytes were unchanged before/after. The current migration report from packaging was reused instead of running a migration API.

Hostinger reads: order metadata, backup snapshot/request lists and command help only. No create/request-backup, download-prepare, restore, upload, deploy, environment replacement, task activation or restart operation was invoked. Planning evidence is under `artifacts/hostinger-backup-plan/`; it contains non-secret aggregate/metadata results, not a SQL dump, private environment file or recovery archive. Repository application code and production records were not modified.
