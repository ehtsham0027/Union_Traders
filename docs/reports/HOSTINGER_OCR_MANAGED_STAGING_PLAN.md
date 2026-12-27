# Union Traders OCR IPC — managed staging plan

27 December 2026. **Planning/read-only inspection only. No staging resources, package, adapter or deployment were created. Production was not restarted or changed.**

## Recommendation: NO-GO until staging isolation and managed Python support are confirmed

The SQL/ZIP production backup and isolated restore gate has passed. The verified OCR release is available. However, a separate website under the same Unix user does **not** satisfy the requirement that staging cannot access production private files. Use a separate hosting account/UID with denied production filesystem access, or a demonstrated equivalent provider sandbox.

Also obtain Hostinger confirmation that an attached, persistent Python stdio child is supported. Current [managed Node limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/) restrict worker/Python services and impose a 120-second request limit. SSH component success does not establish managed support. The existing IPC deadline is 180 seconds: test and resolve this mismatch before production approval, without changing timeouts in this planning stage.

**GO for the preparation procedure below; NO-GO for creating/deploying staging until its gates pass and execution is authorized. Production activation remains NO-GO pending managed acceptance.**

## 1. Reviewed evidence and fresh checks

Read `HOSTINGER_OCR_DEPLOYMENT_PACKAGE_REPORT.md`, `HOSTINGER_OCR_LINUX_TEST_REPORT.md` and `HOSTINGER_BACKUP_RESTORE_VERIFICATION.md`. Inspected actual packaged adapter, startup, environment schema, Knex configuration, installer, OCR transport/routes and temporary-upload service.

| Item | Evidence/status |
|---|---|
| Production recovery | PASS: 55 tables, 22 rows, 15 migrations, 86 FK checks; SQL/private-file restore exact. Backup: `/home/u963318110/uts-backup-20261227T103015093Z-LkmVpX`. |
| Release | `artifacts/releases/hostinger-ocr-ipc-20261227/Union_Traders_Hostinger_OCR_IPC_release_2026-12-27.zip`, 3,637,539 bytes. Fresh SHA-256: `e6bf4216c428f1aee3a9ea50df549bc10692f720f1861df7418943e56f5a624f`. |
| Current production build settings | Fresh CLI GET: Node 22, runtime `node`, Express, npm, entry `server/hostinger.cjs`; archive root, no build script/output directory. Latest listed build UUID remains `01a2b681-109e-765a-a50f-db5e79e71763`. |
| Existing executables | Fresh read-only version commands: Node 22.24.0, Python 3.11.18, Tesseract 5.5.6 / Leptonica 1.87.0; all exited 0. These are SSH results, not staging results. |
| Adapter risk | Packaged `server/hostinger.cjs` hard-codes the production private environment and then imports `./dist/index.js`. Never start this adapter unchanged in staging. |
| Filesystem evidence | Metadata-only SSH checks: UID 963318110 owns production private root 0700, environment 0600 and encrypted connection file 0600; `os.access(..., R_OK)` succeeds as that UID. Same-UID sibling folders do not prevent access. No secret contents were read in this assessment. |
| Managed identity | Restricted visible-process lookup found no matching production Node cwd. This proves neither its managed UID nor an outage; staging identity still requires verification. |
| Prior Linux validation | 19 Node, 3 Python and 7 native checks passed, including scanned recognition, IPC authentication, timeout/crash/EOF/restart and cleanup. Not managed API/UI acceptance. |
| Capacity | Earlier production-account measurement: about 34.68 GB and 215,971 filesystem-entry headroom. Recheck the selected staging account; these figures do not establish another account's capacity. |

Read-only commands used: `hosting websites list`, `hosting nodejs build-settings firms.mzpospro.com`, `hosting nodejs list-builds firms.mzpospro.com`, and CLI help for website creation, upload and build. No create/upload/build/restart/environment-replacement command was executed. No database query or production environment load was needed. The CLI lists other hosting accounts; none was selected as staging or inspected for private data.

The installed CLI supports Node 22, managed archive deployments and asynchronous website setup. Free website slots, staging domain availability and per-app isolation are not verified. See [Hostinger managed deployment guidance](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/).

## 2. Required staging boundary

Proposed hostname: `firms-ocr-stage.mzpospro.com`, subject to availability, ownership and staging-only DNS/TLS approval. A provider temporary domain is acceptable. Never change production DNS or overwrite an existing website.

| Component | Required configuration |
|---|---|
| Identity | Different Unix UID from 963318110 and no readable production filesystem/process environment. A new FTP user, website record or hPanel collaborator alone is insufficient. Same-UID staging requires independently demonstrated equivalent provider sandboxing before reconsideration. |
| Website | New empty managed Node app on an approved staging order/account, with one canonical hostname. |
| Private root | `<STAGE_HOME>/uts-ocr-stage-private-<RUN_ID>`, outside all served/release trees; 0700. |
| Configuration | New `staging.env`, 0600. Fresh staging installation secret, application encryption key and admin credentials. Never copy production env, encrypted DB config, key, session cookies or backup contents. |
| Database | New empty staging DB and separate user with staging-schema privileges only. Do not reuse the retained recovery-drill database/user or import production SQL. |
| DB config | New staging-only `data/database-config.enc`, using the existing application configuration mechanism and staging key. This adds no backup encryption system and changes no production key. |
| Files | New staging `data/` and `tmp/`; no shared production uploads, symlinks, bind mounts, Studio assets or restored private backups. |
| Mail/auth | Staging-only users/sessions, host-only Secure cookies, staging origin. SMTP unset, `LOCAL_MAILBOX=false`; only synthetic identities. |

Before app import/startup, verify from the staging execution identity:

- UID/home/private/temp paths match the approved target. Production private environment/configuration, backups, restore directories, uploads and sensitive process metadata are inaccessible. Use meaningful permission probes without reading secret bytes; probing an incorrect/nonexistent path does not establish isolation.
- `SHOW GRANTS` permits global USAGE only plus the staging schema, without other-schema grants or broad roles. `SELECT DATABASE()` returns staging. Target tables/views/routines/triggers/events are empty before initialization.
- If databases share a server, staging credentials must be denied both `USE production_db` and `SELECT 1 FROM production_db.uts_knex_migrations LIMIT 1`. Do not test production writes or supply any production password. When servers differ, verify endpoint/namespace boundaries too.

Database grants alone are insufficient if staging can recover production credentials from files.

## 3. Adapter, runtime and environment preparation

### Staging adapter — required, not implemented here

Keep original release/rollback ZIPs unchanged. A future staging derivative should replace **only `server/hostinger.cjs`** with a reviewed staging-only adapter. Retain all other original member hashes, including compiled OCR/engine/frontend files. Generate a new manifest/hash recording the one-file difference. No dirty-working-tree rebuild and no production loader fallback.

Before importing `./dist/index.js`, the staging adapter must:

1. Require the fixed staging environment path, approved UID and real private roots; reject symlinks, unexpected ownership/modes and production paths. Under the preferred separate-UID design, reject UID 963318110.
2. Parse only staging configuration and fail closed when absent/invalid. Do not fall back to project `.env`, production paths or backup files.
3. Reject conflicting inherited application settings. Apply validated staging settings deterministically rather than relying on dotenv's default non-override precedence; preserve the provider-required listening port/runtime variables. Strip unrelated DB/SMTP/OCR credentials and audit Node/Python startup hooks without dumping the environment.
4. For installed staging, validate/decrypt only its own encrypted connection file with its own key and require the exact approved staging DB endpoint/name/user before app import. For first launch, allow only an absent staging connection file and the protected first-run installer; no guessed DB fallback.
5. Require the stdio selector, executable paths and thread caps below. Log no keys, credentials, tokens or environment dumps.

### OCR runtime

Existing tested reference paths:

```text
/opt/alt/alt-nodejs22/root/usr/bin/node
/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python
/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/tesseract/bin/tesseract
```

Do not loosen production permissions to reuse user-owned tools across accounts. Use provider-supported tooling or separately provision a matching staging runtime. A copied virtualenv is not assumed relocatable: check interpreter/symlinks, `pyvenv.cfg`, package/native-library versions, tessdata and absolute references. Repeat bounded component checks if the runtime changes. No installation/copy was performed here.

Proposed staging values, documented only:

```dotenv
NODE_ENV=production
SERVE_FRONTEND=true
FRONTEND_ORIGIN=https://<STAGING_DOMAIN>
APP_URL=https://<STAGING_DOMAIN>
PRIVATE_DATA_DIR=<STAGE_PRIVATE>/data
PUBLIC_WEB_ROOT=<ACTUAL_STAGE_PUBLIC_ROOT>
APP_ENCRYPTION_KEY=<NEW_STAGE_ONLY_64_HEX_CHARACTERS>
INSTALLATION_SECRET=<NEW_STAGE_ONLY_RANDOM_SECRET_AT_LEAST_32_CHARACTERS>
OCR_MODE=local
OCR_LOCAL_TRANSPORT=stdio
OCR_PYTHON=<APPROVED_STAGE_PYTHON_ABSOLUTE_PATH>
TESSERACT_CMD=<APPROVED_STAGE_TESSERACT_ABSOLUTE_PATH>
OPENBLAS_NUM_THREADS=1
OMP_NUM_THREADS=1
OMP_THREAD_LIMIT=1
OPENCV_FOR_THREADS_NUM=1
TMPDIR=<STAGE_PRIVATE>/tmp
TMP=<STAGE_PRIVATE>/tmp
TEMP=<STAGE_PRIVATE>/tmp
PYTHONDONTWRITEBYTECODE=1
PYTHONUNBUFFERED=1
LOCAL_MAILBOX=false
```

Do not hard-code/overwrite Hostinger's listening `PORT`; confirm how the selected managed runtime supplies it. `DATABASE_URL` is not authoritative here: Knex loads `database-config.enc`. Local stdio generates fresh channel tokens/generations; no external OCR credentials are needed.

In the eventual managed process verify Node 22, UID, real paths, effective temp directory/selector and non-secret thread-cap settings. Check `cv2.getNumThreads() == 1` in a sanitized same-identity Python environment with those exact settings. Source inspection/env lines are not proof of an effective staging thread count. None of these managed checks has run yet.

## 4. Exact controlled sequence — future execution only

All commands must explicitly name the selected staging account/domain; never rely on repository-linked production defaults. Replace placeholders only after recording the target. Stop at a failed gate.

1. Obtain approval for the isolated account/site, provider Python child support, free website slot, adequate staging quotas, SSH/private files, new DB/user and staging DNS/TLS. Confirm a safe staging-only monitoring/stop method.
2. Create a new empty website on that approved order, then wait for setup completion. CLI forms:

   ```text
   hostinger hosting websites create STAGING_ORDER_ID --domain STAGING_DOMAIN --no-input
   hostinger hosting websites list-setups --help
   ```

   Verify the list-setups domain filter from installed help and poll only staging until completed. If hPanel's Web App flow is needed, withhold automatic deployment until configuration/isolation gates pass. Do not use a production clone or WordPress staging tool.
3. Create private/data/tmp directories 0700 and staging.env 0600. Provision independent tooling and a new empty DB/user; generate secrets privately. Verify section 2 boundaries before starting the app/installer. Recheck target disk/inodes/RAM/process headroom.
4. Review the adapter and derive the staging ZIP. Verify the original release SHA, every retained member, its lockfile/workspace paths, assets and the sole adapter difference. Exclude env/private files, fixtures, virtualenvs and node_modules. Keep test fixtures/monitors separate and private.
5. Obtain an upload URL for staging only:

   ```text
   hostinger hosting files generate-upload-url --domain STAGING_DOMAIN --username STAGING_ACCOUNT --no-input
   ```

   Use the CLI-documented TUS create POST/PATCH sequence with its private authentication headers. Upload a unique archive name without overwrite; verify length and server-side SHA-256. Never upload secrets or log upload credentials.
6. Create non-secret `staging-source-options.json` with actual staging-relative `archive_path` and a descriptive `message`. Deploy only the reviewed derivative to the empty staging site:

   ```text
   hostinger hosting nodejs start-build STAGING_DOMAIN --username STAGING_ACCOUNT --node-version 22 --runtime node --app-type express --package-manager npm --entry-file server/hostinger.cjs --source-type archive --source-options @staging-source-options.json --no-input
   ```

   Archive root; **no build script/output directory** for the precompiled package. Managed deployment installs dependencies; verify retained-lockfile resolution/install logs. Do not run `ocr:setup`, static-only publishing or a broad local rebuild. Builds replace the selected website, so verify the empty staging target first.
7. Poll the returned staging build UUID using `nodejs build`/`build-logs`; inspect staging-only runtime logs. Verify managed identity/port, HTTPS, private roots, startup/handshake and caps. Any production path, HTTP OCR worker or unexpected migration target stops acceptance.
8. Securely initialize the fresh staging DB with its staging `X-Installation-Key` and credentials through `/api/v1/installation/test-connection` and `/install`; create the first staging admin through `/api/v1/auth/setup`. The existing installer runs the package's 15 migrations on staging only. Verify expected migration names and lock state. Startup performs migration checks, making pre-import DB validation mandatory. Do not put installer payloads/passwords in evidence.
9. Create synthetic firms/customers/items/users through staging UI/API. No real names/emails/records or production SQL. Verify setup locks after installation. Restrict preview access using provider controls if available; never weaken application authorization.
10. Run the acceptance matrix sequentially. Controlled managed restarts/fault injection require future staging execution authorization, full staging target identification and owned PID/start-time checks. Recheck isolation and runtime after restart/redeploy.
11. Stop on isolation failure, incorrect values, resource alarms or restart loops. Stop only staging via supported controls and positively identified descendants. Preserve sanitized evidence; do not use broad process-name kills, reset schemas, change production or silently fix unrelated defects.

## 5. Managed API/UI acceptance

Use real staging HTTPS, the unchanged prebuilt frontend and separate browser/cookie contexts. Website intake is **raw `application/pdf`**, not multipart:

```text
POST /api/v1/business/purchase-orders/extract
Content-Type: application/pdf
X-File-Name: synthetic-scan.pdf
X-Firm-Id: <authorized-stage-firm-id>
Cookie: <private-stage-session>
```

The engine's HTTP multipart contract is separate; stdio must not call that service.

| Area | Required acceptance evidence |
|---|---|
| Authentication | Anonymous/expired sessions denied on protected extraction/retry/review/file routes. Secure/HttpOnly/SameSite=Strict host-only session cookie; no production cookies/sessions. |
| Permissions | Super Admin, allowed employee, missing purchase-orders module permission, missing firm OCR right, other firm and other upload owner. Direct API negatives must preserve existing 403/404 behavior with no document/text/ID disclosure. Test file read/export and review separately. |
| Scanned recognition | Image-only synthetic PDF with empty text layer; assert OCR evidence contains exact `25`, `120.01`, `3000.25`. Separately use a recognized supplier PO layout for structured fields. The earlier unruled scan was layout `unknown`, not a successfully parsed PO. |
| Decimals | Synthetic ledger: exact strings debit `100.01`, credit `25.00`, net `75.01`. Confirm recognized/reviewed item values in UI/API without float coercion. Reviewed synthetic bill example: 2 × 100.01 + entered tax 5.00 = `205.02`. |
| Human review | Every OCR result retains `manual_review_required: true`, `auto_post_allowed: false`. Extraction/review alone creates no transaction, bill, invoice, DC or retained PO. Invalid/unverified save fails. Only explicit human-reviewed save creates linked synthetic records; audit/retention and duplicate-save idempotency verified. |
| Temporary retention | Unsaved sources remain process-local, not retained database/file records. Explicit document save retains only in staging. Managed restart can lose unsaved temporary uploads by design; UI safely requests re-upload, with no silent posting. |
| Input/errors | Small invalid PDF, wrong extension, encrypted PDF, 31-page synthetic PDF and oversized request return safe existing errors. Distinguish proxy/app limits. Preserve 25 MiB PDF, 8 KiB frame-header and 10 MiB result bounds; earlier maximum-payload protocol test was not a maximum-size scanned OCR test. |
| Busy/rate handling | One extraction in flight per worker; second distinct document safely rejected busy, no replay. Use distinct bytes to avoid duplicate-cache false positives. Existing limiter: 10 OCR requests/15 minutes; pace tests without disabling it. Distinguish rate-limit 429 from worker-busy 429. |
| IPC auth | Managed readiness requires authenticated matching ping/pong, no token in logs/API. Wrong-token/framing negatives use the separate private component harness, not a debug endpoint or altered managed extraction worker. |
| Worker crash | Identify staging PID/group/start time; kill only its owned Python child during a synthetic request. Pending request fails safely, fresh generation authenticates, next scan succeeds, old descendants/scratch disappear. No automatic business replay. |
| Managed restart | Staging-only provider restart idle/in-flight: old worker/Tesseract processes disappear, no zombies/scratch, new worker ready; login/re-upload succeed. Never signal production or kill process names globally. |
| Timeout/proxy | Preserve actual 180-second IPC deadline. A bounded, authorized pause of an owned staging OCR descendant can test real timeout cleanup. Record earlier 120-second proxy disconnect and continuing job lifetime; do not claim a clean 180-second UI error. Verify safe retry/status and no auto-post. |
| Scratch | Effective staging-private temp root, session mode 0700, no job remnants after success/error/crash/restart; final recorded PID absence. Explicitly saved synthetic attachments are expected durable data, distinct from scratch. |
| No OCR localhost dependency | Effective selector stdio, worker `-u stdio_worker.py`, no `managed.py` listener or OCR TCP connections. Inspect owned process/socket metadata and sanitized logs. Normal managed HTTP proxy and DB network traffic remain expected. |
| UI/regressions | Login/navigation/upload/review/correction/save, retained PO view/download, linked Bill/Invoice/DC and PDF smoke export. Compare exact API/UI values; preserve typography/layouts. Capture synthetic data only. |

## 6. Resource controls and stop criteria

Earlier native peak: **374,216 KiB (~365 MiB)**, excluding supervisor/full managed app. Add backend/dependencies, SQL connections and the process-local temporary-upload cache (up to 128 MiB per Node instance). A 512 MiB component-test threshold is not a demonstrated full-app budget.

- Check actual managed Node instance count and target account memory/process/thread/CPU headroom first. One worker per Node process multiplies resource use; avoid alternate hostname instances. Start with one small page and sequential jobs, then a short representative synthetic document; no stress/max-size OCR on the production account.
- Record an idle baseline. Proposed test abort criteria: owned full-app/OCR tree above **768 MiB RSS**, staging account RAM above **80%**, or account CPU above **80% for 30 seconds**, tightened further if headroom is smaller. These are proposed monitoring stops, not existing enforced app limits.
- Sample only staging descendants identified by PID/start time every 250–500 ms; pair with provider account metrics. If attribution or a safe independent staging stop controller cannot be established, skip fault/load execution and record the blocker.
- Require all four thread caps, especially `OPENCV_FOR_THREADS_NUM=1`, and effective OpenCV thread verification. Do not infer this from OMP settings alone.
- Do not blindly apply the earlier 1,536 MiB address-space harness limit to the full managed app: Undici/WebAssembly initialization failed under that test constraint. Do not increase application timeouts or weaken assertions to pass.
- Long timeout/parent-death tests need a bounded external staging controller and provider permission. Keep fixtures/monitors/logs outside served roots and the production release.

The 120-second proxy versus 180-second IPC deadline remains a production acceptance risk. This plan does not authorize async jobs, API changes or timeout changes; any needed application correction needs separate scope.

## 7. Permissions and completion gate

Required future permissions: new isolated managed website/order selection, staging DNS/TLS, SSH/private files, independent staging runtime provision if necessary, new DB/user/grants, stage-only secrets/installer/admin, code-only upload/build, synthetic staging record creation, staging-only restart/owned-process fault injection and staging logs/resource counters. No production privilege/ACL/settings changes or live data access are required.

Before GO for staging execution, record the approved account/domain/order and free slot; denied production filesystem access; provider-supported Python child lifecycle; safe monitoring/stop method; reviewed staging adapter/derivative manifest; staging-only DB/config and verified runtime/tessdata/thread/port settings. Configuration and runtime checks dependent on a created staging application are acceptance gates, not already-passed findings.

The later `HOSTINGER_OCR_MANAGED_STAGING_TEST_REPORT.md` should report actual build/hash/runtime, isolation proof, API/browser results, exact synthetic values, before/after staging record counts, memory/thread peaks, owned-process/scratch cleanup, restart findings and proxy-timeout behavior. No managed pass is claimed here.

**Final: NO-GO for staging creation/deployment until isolation and managed Python support are resolved; the validation plan is prepared. Production remains unchanged.**
