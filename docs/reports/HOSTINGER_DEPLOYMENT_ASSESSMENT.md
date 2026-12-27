# Hostinger deployment assessment — Union Traders

Date: 27 December 2026, Asia/Karachi. Target: **firms.mzpospro.com**.

## Assessment outcome

**NOT READY to deploy with the current hosting settings.** Hostinger exposes a managed Node.js deployment service for this website, and the application's core React/Express architecture is a plausible fit. However, the website is configured as a static Vite application, with the wrong build script, no backend entry file and no managed environment variables. No successful deployment or running Union Traders API was found.

The existing application cannot provide all of its current features unchanged on this Linux host: local OCR still lacks Tesseract, and the Phase 4 DPAPI/Windows scheduling backup workflow is Windows-specific. Database authentication, schema compatibility, managed-runtime access to persistent files and resource limits remain unverified. These are deployment prerequisites, not claims of completed deployment.

This assessment used source inspection, authenticated **read-only** Hostinger CLI commands, read-only SSH filesystem/metadata inspection, HTTP GETs, an unauthenticated database handshake and Python dependency imports with bytecode writing disabled. **Only this local Markdown report was created.** No deployment, upload, hosting-setting change, database SQL, package installation, application startup, migration, key generation or key rotation was performed during this assessment. Existing files from earlier preparation were observed, not created again. Credential values are omitted.

## 1. Actual project architecture and startup

| Component | Source finding | Deployment implication |
|---|---|---|
| Frontend | React 18, TypeScript, Vite 6; root `src/`, `public/`, `index.html`. Vite emits root `dist/`. | Requires a built browser bundle. This is one part of the application, not a complete static-only website. |
| Backend | Express 4, TypeScript, ESM, npm workspace `server`. Backend build emits `server/dist/`. | A persistent Node server must run the API, authentication, finance, reports, documents, file access and installer. |
| Combined hosting | `server/src/app.ts` serves root `dist/` when `SERVE_FRONTEND=true`; API routes remain under `/api/v1`. | Prefer one HTTPS origin for frontend and backend. Preserve both root `dist/` and `server/dist/`. |
| Database | Knex with `mysql2`, MariaDB/MySQL protocol, utf8mb4, UTC sessions, exact decimal strings; connection pool maximum five. | Requires an authenticated database and compatible versioned schema. It is not SQLite or browser-only storage. |
| Private storage | Encrypted connection configuration, PO PDFs, Studio assets/fonts/backgrounds, preserved PDF artifacts and backup files reside under `PRIVATE_DATA_DIR`. | Database rows alone do not recover these files. Storage must survive code releases and remain outside public serving paths. |
| PDFs/Excel | PDFKit, pdf-lib, fontkit and ExcelJS. PDF jobs run in bounded Node worker threads. | Worker threads, dependency/font availability, CPU/memory and writable artifact storage must work in the production runtime. |
| OCR | Node starts a private Python child process from the bundled OCR directory, using a loopback socket and temporary token; explicit external OCR mode is also supported. | Local OCR needs the interpreter, Python packages, Tesseract/English data, child-process permissions and private loopback connectivity. |
| Backup/recovery | Phase 4 key protection uses Windows DPAPI and PowerShell; task preparation targets Windows Task Scheduler. Native tool defaults are Windows paths. | Not portable to Linux unchanged. Changing only native binary paths does not solve the DPAPI/scheduler incompatibility. |

Source references: [root package](../../package.json), [server package](../../server/package.json), [Express app](../../server/src/app.ts), [database client](../../server/src/database/knex.ts), [configuration storage](../../server/src/services/database-config.service.ts), [PDF worker](../../server/src/services/studio-render-runner.service.ts), [OCR lifecycle](../../server/src/services/local-ocr.service.ts), [backup keys](../../server/src/services/database-backup-key.service.ts).

### Commands and Node requirements

- Root dependency management uses npm workspaces and `package-lock.json`; install from the project root rather than treating `server/package.json` as an unrelated application.
- Root `npm run build` runs `tsc -b`, `vite build`, then the server workspace build. `server/scripts/build.mjs` compiles backend TypeScript; it replaces the backend build directory. No build was run in this read-only assessment.
- Root `npm start` invokes the server workspace's `node dist/index.js`. When called through npm, the workspace runs from `server/`.
- `server/app.cjs` dynamically imports `server/dist/index.js`. It is a valid compiled-backend entry wrapper; its cPanel comment is not proof that Hostinger is configured correctly.
- Declared backend minimum: **Node >=20.19.0**. Hostinger's configured Node 22 is not below that minimum. Node 24 is a reasonable target for alignment with the current development/release environment, subject to target-runtime smoke tests.
- Production startup listens on `0.0.0.0` and consumes a numeric `PORT`; allow the managed platform to supply its port. A nonnumeric socket path would fail the current environment schema.
- `dotenv/config` reads `.env` relative to the process working directory. Selecting `server/app.cjs` does not change that directory to `server/`. Hostinger-managed environment variables and an absolute storage path avoid this ambiguity.
- Before listening, startup calls `migrateInstalledApplication()`. It can apply pending migrations to an already configured database. Five migrations are explicitly excluded from automatic startup: Studio v2, Studio v3, payment settlements, receipt revisions and deduction ordering. A fresh installer runs the complete migration chain. **A startup is not a read-only database probe.**

The existing `docs/DEPLOYMENT.md` contains an older cPanel/local-development plan. Findings here follow actual source and the current Hostinger API rather than treating that older document as current production configuration.

## 2. Hostinger configuration and capabilities observed

Authenticated CLI version: **11.1.1**, build `1ebb0aa`.

| Property | Read-only observation |
|---|---|
| Domain/account | `firms.mzpospro.com`, hosting account `u963318110` |
| Hosting order | `1007948022`, status `active` |
| Plan identifier | `hostinger_unlimited_v2`; no marketing plan name, CPU quota or memory limit returned |
| Website type | `nodejs`, enabled, addon vhost |
| Website setup | `completed`; this is provisioning status, not a successful application deployment |
| Runtime / Node version | `node` / `22` |
| Application type | `vite` |
| Root directory | `null`, indicating the default project root |
| Output directory | `dist` |
| Build script | `ocr:setup` — the stored script name, executed as `npm run ocr:setup` |
| Entry file | `null` |
| Package manager | `npm` |
| Managed environment | **0 variables** returned |
| Builds | One build, UUID `01a2b64c-2b24-7378-a1c1-c5b0119927f1`, state `failed` |
| Failed build time | 27 December 2026, approximately **11:59 PKT** |
| Failure diagnostic | `spawnSync python3 ENOENT`; source was the previously uploaded Union Traders ZIP |
| Runtime logs | Empty; `started_at` and `last_deployed_at` both `null` |
| Public HTTP check | `/` returned 200, serving the hosting placeholder; `/api/v1/health` returned **404** |

CLI help reports selectable Node majors **18, 20, 22 and 24**, framework choices including Express and Other, compiled JavaScript/CJS/MJS entry files, npm/workspace deployment settings, archive/Git builds, environment management and runtime/build inspection. These are available control surfaces, not proof that this particular application has run successfully. No modifying capability was invoked.

Hostinger describes managed builds and frontend/backend entry settings in its [Node deployment guide](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/). Its [monorepo guide](https://www.hostinger.com/support/how-to-deploy-monorepos-with-npm-yarn-or-pnpm-on-hostinger/) describes npm/workspace roots. The application's root workspace must remain intact.

## 3. MariaDB connectivity and existing database risk

The application obtains host, port, database, user and password from **`database-config.enc` under private storage**. It does not consume generic `DB_HOST`/`DB_NAME`/`DB_PASSWORD` environment variables as its authoritative connection configuration. `APP_ENCRYPTION_KEY` must continue to match that encrypted file.

An unauthenticated TCP connection from the SSH environment to loopback port 3306 succeeded. The server handshake reported **`12.3.4-MariaDB-log`**. No login, credential use, SQL, table listing, migration or database modification occurred. This proves a MariaDB listener exists in the SSH environment; it does **not** prove that the managed Node runtime can reach the intended database host, authenticate, run the schema or obtain required privileges. The version also differs from the previously tested local MariaDB 10.11 environment, so schema/transaction compatibility needs a separate isolated verification before production use.

The domain-filtered Hostinger database list returned **one unassigned database**, created **3 December 2026**, with **10 MB reported usage** and a **3,072 MB reported maximum**. No database was reported as explicitly assigned to `firms.mzpospro.com` in that response. Hostinger includes unassigned databases in this filter, so its presence is not evidence that Union Traders owns it. Its account/database identifiers and credentials are deliberately not reproduced here.

**Preserve that existing database.** Usage metadata does not establish its schema, business ownership or emptiness. Do not repurpose, reset, migrate or restore into it without explicit identification and authorization. The returned maximum is metadata for that database, not a verified quota for a future new database.

Before deployment can be considered ready, establish the intended database and correct hostname/port, credentials, transactional engine/schema compatibility, utf8mb4 behavior and required application/migration privileges. Do not substitute the successful loopback handshake for an authenticated application-runtime connection test. Native backup `BACKUP STAGE` privileges and restore event-scheduler controls are separate requirements and were not verified.

## 4. Files, private storage and preservation

Read-only SSH inspection found:

| Location under `/home/u963318110/domains/firms.mzpospro.com/` | Current state / preservation requirement |
|---|---|
| `public_html/` | Contains only `default.php`. Preserve a recovery copy before an eventual authorized publish; a 200 response here is not Union Traders running. |
| `hbuilds/source/` | Contains the extracted Union Traders package, frontend `dist/`, backend/source/migrations, OCR source, package manifest and reports. Preserve the uploaded release/source. |
| `hbuilds/versions/` | Empty |
| `hbuilds/current` | Absent |
| Legacy `nodejs/` | Absent |
| `app-private/production.env` | Existing, mode **0600**, parent mode **0700**. Metadata confirms application encryption/installation secrets exist. Values were not displayed or changed. |
| `app-private/data/` | Intended persistent data directory, but **does not yet exist** |
| `ocr-runtime/` | Existing private Python environment, earlier incomplete symlink-based environment and preparation/log files. Preserve until their ownership/use is reviewed. |

The configured private path in the prepared environment is outside both `public_html` and the managed release tree. The SSH identity has access to its existing parent directory. **Managed-runtime identity, access to this path, write permissions, availability after restart/redeploy and persistence guarantees have not been demonstrated.** A read-only assessment cannot establish write durability by creating files or switching releases.

No `database-config.enc` or database dump/security-key file was found in the inspected target metadata scan, and the intended data directory is absent. Therefore no installed Union Traders database configuration was observed at the target. This is a bounded filesystem finding, not proof that the account or every possible storage location contains no business data.

The prepared environment file is **not the running environment**: the managed environment API returned zero variables. It is not imported automatically merely because it exists outside the release. Preserve its secrets and any future encrypted database configuration together; do not regenerate keys during an update.

The application needs durable preservation of `database-config.enc`, uploaded POs, `studio-assets`, `studio-pdfs` and any retained recovery artifacts. Set `PRIVATE_DATA_DIR` explicitly before the first process starts; a default relative directory inside a release could cause lost files or an apparent fresh installation after a code update.

Hostinger's CLI warns that a first successful Node deployment can replace existing document-root contents. File/DB preservation and rollback preparation must precede any later authorized deployment. No deployment was attempted here.

## 5. Environment requirements

| Variables | Requirement / current assessment |
|---|---|
| `NODE_ENV` | `production` for public runtime, production security behavior and Secure cookies. |
| `SERVE_FRONTEND` | `true` for the recommended single Express service. |
| `APP_URL`, `FRONTEND_ORIGIN` | Actual HTTPS origin `https://firms.mzpospro.com`; CORS rejects unapproved origins. |
| `PORT` | Platform-provided numeric listening port; avoid a development-port assumption. |
| `PRIVATE_DATA_DIR`, `PUBLIC_WEB_ROOT` | Absolute private path outside public serving/release paths, and the real public root so the existing containment guard applies. |
| `APP_ENCRYPTION_KEY` | Required 64-hex key for encrypted connection configuration. Existing prepared secret must be preserved, never embedded in the frontend or archive. |
| `INSTALLATION_SECRET` | Independent secret, minimum 32 characters. Required by protected first-run installation/setup; it is not a default admin password. |
| `OCR_MODE`, `OCR_PYTHON`, `TESSERACT_CMD` | Local mode requires valid runtime executables and native language data. The prepared interpreter is described below; Tesseract remains unresolved. |
| `OCR_URL`, `OCR_API_TOKEN` | Required for an explicitly chosen external OCR service; no endpoint/token was verified. Do not silently select or invent an external provider. |
| `OPENBLAS_NUM_THREADS`, `OMP_NUM_THREADS`, `OMP_THREAD_LIMIT` | Prepared environment contains thread controls. Single-thread numeric imports were verified; full document processing was not. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Configure appropriate production mail delivery for password recovery. Prepared file has no SMTP keys; no production SMTP delivery was verified. |
| `LOCAL_MAILBOX` | Keep false for production. The development-only inbox is not a production recovery service. |
| `DATABASE_BACKUP_*`, `MARIADB_*` | Do not activate the Windows-specific database backup workflow on this host. Setting Linux native-tool paths alone is insufficient. |

Do not infer that `.env.example` provisions production configuration. Import approved values into the managed runtime through its supported configuration mechanism. Do not copy masked API responses back into an environment replacement request. No environment values were replaced during this assessment.

## 6. Compatibility and missing requirements

| Finding | Impact / required resolution |
|---|---|
| Static Vite configuration, no backend entry | **Blocker.** A static frontend publish would leave authentication, finance, PDFs and all API operations unavailable. Select an actual server application type/entry before an authorized deployment. |
| Wrong build script | **Blocker.** `ocr:setup` installs/checks OCR; it does not build the frontend/backend. It already failed with missing `python3` in the build environment. |
| Zero managed environment variables | **Blocker to configured production use.** Prepared private secrets/settings are not currently supplied to the runtime. |
| Database ownership/authentication/schema not verified | **Blocker.** A working database listener and an unrelated unassigned database are not application provisioning. |
| Persistent runtime access/durability not verified | **Blocker to production data acceptance.** Never place authoritative private files in replaceable `hbuilds` releases. |
| Node 22 configured | Compatible with the declared minimum; **not itself a confirmed incompatibility**. Node 24 is also exposed and its SSH executable reports v24.24.0; Node 22 reports v22.24.0. SSH versions do not certify a future managed runtime. |
| Local OCR incomplete | Python **3.11.18** and imports of OpenCV, NumPy, pdfplumber, pypdfium2, Pillow, FastAPI, Uvicorn and httpx passed using the existing private interpreter and thread limits. **No Tesseract on PATH or configured working native OCR executable was established.** English trained data, real OCR output and managed child-process/loopback permissions remain unverified. No package was installed during this assessment. |
| Windows backup architecture | **Confirmed Linux incompatibility for the current Phase 4 workflow.** DPAPI/PowerShell and Windows scheduling are unavailable as equivalent Linux primitives. Resolve backup/recovery requirements through a separately approved compatible design or operating environment; do not claim full feature parity merely after the website starts. |
| PDF/Excel load and host limits | Existing PDF workers allow two active jobs, a four-job queue, 20-second render budget and 192/32 MB old/young worker heap limits. Actual account memory/process/CPU/request quotas were not returned. Test production documents under realistic load without weakening existing limits. |
| SMTP/reverse proxy behavior | Password-reset delivery is unverified. HTTPS cookies, CORS, CSP/PDF previews, forwarded client-IP/rate-limit behavior and platform request timeouts require production smoke tests. These are unverified deployment behaviors, not confirmed rendering/authentication defects. |

## 7. Recommended deployment approach — not executed

Use **one managed Express Node application at the project root**, with Express serving the built frontend and `/api/v1` on the same HTTPS domain. Keep the project-relative directory structure, the workspace dependency graph, compiled worker files, root frontend `dist/`, backend `server/dist/`, migrations and required assets together. Do not publish application source as an ordinary static document root.

### Preferred initial release: existing verified prebuilt archive

The already uploaded release includes both compiled outputs. This avoids requiring TypeScript/Vite builds and Python setup inside the managed build sandbox.

| Setting | Recommended future value |
|---|---|
| Application type | `express` |
| Runtime | `node` |
| Node major | Prefer `24`, or retain compatible `22` after verification |
| Package manager | `npm`, installed at workspace/project root |
| Root directory | Project/archive root (`.` / default root) |
| Entry file | `server/app.cjs` |
| Build script | **Omit/null for the already compiled package** |
| Output directory | **Omit/null when there is no build step**, per CLI contract; retain the server application's project structure |
| Frontend serving | Runtime `SERVE_FRONTEND=true` |
| Private storage | Absolute durable directory outside public/release trees, proven accessible to the runtime |

These are proposed settings only. Confirm that the selected artifact matches reviewed source and that the managed backend packaging retains both compiled trees. Dependencies must be installed for the server OS; do not copy local Windows `node_modules` or a local virtual environment into the release. The CLI help explicitly distinguishes a backend application type from a static publish and rejects an output directory on a build with no build script.

### Alternative: managed source build

Use the same server type/entry, run the root package's **`build`** script (`npm run build` in hPanel), and retain the full project-root server package rather than publishing only frontend `dist/`. If an output directory is required, the project root `.` is the layout to validate for this combined app. Ensure the build stage includes Vite/TypeScript development dependencies even when the runtime has `NODE_ENV=production`. Do not use `ocr:setup` as the web build. Hostinger's [redeployment guide](https://www.hostinger.com/support/how-to-redeploy-a-node-js-application/) explains that these settings can be reviewed on a subsequent authorized deployment.

### Required sequence before production acceptance

1. Preserve target files, the existing private configuration/Python environment and any identified existing database. Establish rollback independently of the Windows-only backup feature.
2. Decide explicitly whether this is a new empty installation or a migration of the existing local business database and private files. The code ZIP contains neither business data nor uploads. Do not run the installer against the unrelated unassigned database or reset an existing installation.
3. Verify a dedicated authorized database, application credentials, schema/engine/version compatibility and runtime network reachability. Plan existing-database migrations explicitly because startup is not migration-free.
4. Confirm private storage persistence/access, preserve the matching encryption key and import the approved managed environment. Never start a restored installation against a different key or a missing private directory.
5. Resolve OCR and compatible backup/recovery requirements, or obtain an explicit scoped acceptance of unavailable features. Python installation alone is not OCR acceptance.
6. Only under a later deployment instruction, apply the reviewed backend settings and publish. Verify `/api/v1/health`, installer/auth status, HTTPS login, existing data, PO/document access, commercial/financial PDF and XLSX, permissions, private-file durability, SMTP and chosen OCR behavior. Test a controlled restart/redeploy for persistence after a recovery point exists.

**Recommendation:** approve a separate deployment implementation only after the database, persistence, OCR and recovery decisions are settled. The target is technically plausible for the core Node application, but this assessment does not certify full current-feature compatibility or authorize deployment.

## 8. Read-only execution record and limits

Executed Hostinger reads: `version`; `hosting nodejs build-settings`; `list-builds --all`; `list-environment-variables` (output reduced to count/names); `runtime-logs`; `build-logs` for the failed build; `hosting websites list` and `list-setups` filtered to this domain; `hosting orders list --all` filtered locally to the target order; and `hosting databases list` for this account/domain. Command help was inspected for capabilities and safe read-only query parameters.

Two filtered queries returned **HTTP 422**: `orders list --order-ids 1007948022` reported an array-validation error; `databases list ... --is-assigned` reported boolean validation failure. Broader read-only queries succeeded and were filtered locally. Those errors are CLI/API query limitations observed here, not evidence that hosting or database service is absent. No CLI or API was modified to correct them.

SSH checks read directory entries, file modes and selected non-secret configuration metadata. Credential values and existing database contents were not printed. The database handshake was unauthenticated and executed **no SQL**. Python checks used `PYTHONDONTWRITEBYTECODE=1`, `OPENBLAS_NUM_THREADS=1` and `OMP_NUM_THREADS=1`; no application process or OCR server was started. HTTP checks were GET requests only.

No build, install, deploy, restart, environment replacement, database setup, migration, upload, task activation or hosting mutation command was run. No production secrets were generated or changed. **This report is the only intended repository change for this assessment.**
