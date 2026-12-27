# Union Traders Hostinger deployment status

Latest OCR update: Tesseract was subsequently installed and direct scanned-PDF recognition passed. A local TCP connection problem remains under investigation; website OCR is not yet verified. See `HOSTINGER_OCR_INSTALLATION_STATUS.md`. Database setup has also since been completed externally; the live API reports `installed: true`. The initial-deployment observations below are retained as historical evidence.

Date: 27 December 2026. Site: https://firms.mzpospro.com/

## Result

Application deployed; first-time database setup remains pending. This is not a claim of completed financial, database, OCR or backup acceptance testing.

- Hostinger build: `01a2b681-109e-765a-a50f-db5e79e71763`, completed at `2026-12-27T07:57:36Z`.
- Node 22, Express, npm, entry `server/hostinger.cjs`, no platform build script or output directory. Dependencies installed by Hostinger; compiled outputs came from the existing verified release.
- Original release SHA-256: `e11c9936a95479408567e39319824ae6dcc4594103d3370ff0e1edde5d8f63a1`.
- Deployment archive SHA-256 after adding the configuration adapter: `2b776dbf77c5a29ff44b8cd4197f544d724d80cbb2a9b82a8025e7c5a0649044`.

## Configuration and preservation

The deployment archive adds only `server/hostinger.cjs`: it loads the existing private production environment using dotenv before importing the compiled backend. It fails closed if that file cannot be read. It contains no secrets and does not replace existing process environment values. Repository application source was not edited for this deployment.

Private environment location on the server:
`/home/u963318110/domains/firms.mzpospro.com/app-private/production.env`

Existing managed `DATABASE_URL` was preserved without reading or replacing its masked value. The application uses its existing encrypted Knex configuration rather than that variable. No database password was supplied, guessed or retrieved. No database test, installation, migration, reset or data import was performed. The encrypted database configuration was absent before and after deployment.

The previous placeholder was preserved privately as `app-private/placeholder-before-deployment.php`. Hostinger generated its own public routing configuration and activated a versioned release under `hbuilds/versions/`. Existing private production configuration, keys and Python runtime were retained. No scheduled task or production backup was activated.

## Executed verification

- CLI build and runtime inspection: completed build; backend listening on port 3001 in production.
- HTTPS GET `/`: 200, Union Traders frontend.
- HTTPS GET `/api/v1/health`: 200, service `union-traders-api`, `installed: false`.
- HTTPS GET `/api/v1/installation/status`: 200, `setupRequired: true`.
- HTTPS GET `/.env`: 403. Request to `/server/hostinger.cjs` returned SPA HTML rather than source.
- Real browser: Playwright with installed Microsoft Edge; setup form, password input masking and installation-key field verified; no JavaScript page errors in the initial smoke test. Screenshot: `artifacts/hostinger-setup-deployed.png`.
- Protected connection-test endpoint with an empty body and no installation key: 401, installation key incorrect; rejected before database access.
- Initial browser document requests intermittently returned HTTP 403 from `hcdn`; subsequent navigation/reload returned 200 and the setup form. The cause was not established. This remains a hosting-edge observation to monitor, not a confirmed application fix.
- Default Playwright bundled Chromium was unavailable locally; browser verification succeeded using installed Edge instead.

## Remaining setup and limits

Enter the database password privately on the HTTPS setup page. Hostinger metadata supplied host `srv1539.hstgr.io`, port `3306`, database `u963318110_firms`; the assigned user matched the supplied username. Obtain `INSTALLATION_SECRET` privately from the existing production environment file for the installer key. Do not expose the environment file publicly.

Use Test connection first. Completing Install database executes migrations and changes the selected database. No authenticated database connectivity or schema compatibility has been verified during this deployment. The release does not include local business data or private uploads.

OCR runtime diagnostics confirm Tesseract is unavailable; manual entry remains available after installation. Windows DPAPI/Task Scheduler backup functionality remains incompatible with this Linux host. SMTP and database-backed functionality have not been accepted in production. These limitations from the deployment assessment remain unresolved.
