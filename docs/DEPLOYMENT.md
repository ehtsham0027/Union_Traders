# Deployment Plan --- cPanel Shared Hosting

## Current target: localhost (2026-12-09)

The user has deferred hosting migration. Run `npm run dev` from the repository
root and open `http://localhost:5173`; the API listens on loopback port 3001.
Use APP_URL=http://localhost:5173 and LOCAL_MAILBOX=true for local password-reset
delivery through the login screen's local inbox. Keep NODE_ENV=development.
The user authorized a fresh local reset. Existing test accounts, business data
and active private uploads were cleared. The application now installs one clean
baseline schema and initializes its first Super Admin interactively. The older
migration chain, unversioned API aliases and runtime record repair were removed.

Local build, isolated database integration, encrypted backup/restore and real
API browser acceptance have been verified. The hosting instructions below are
for a future migration and do not represent an executed production deployment.
The implemented startup wrapper is `server/app.cjs`; optional
SERVE_FRONTEND=true serves the built frontend through Node. Use SMTP and a
public HTTPS APP_URL for production recovery; the local inbox is disabled there.
See [current status](IMPLEMENTATION-STATUS.md) and [operations](../server/README.md).

## 1. Verified hosting information

From the user's cPanel/terminal: - Hosting type: shared hosting with
cPanel. - PHP version shown by the user: 8.3. - Node.js command:
`v20.20.2`. - npm command: `10.8.2`. - Node executable path:
`/opt/alt/alt-nodejs20/root/usr/bin/node`. - cPanel has **Setup Node.js
App**. - cPanel version selector displayed **24.22.3 (recommended)** and
22.23.5 among other versions. - phpMyAdmin is available. - The user can
create databases and database users in cPanel.

Exact MySQL/MariaDB version, storage quota, memory/CPU limits, process
limits and application timeout remain to be checked.

## 2. Database preparation

1.  In cPanel, create a database with the name chosen by the user.
2.  Create a database user with the name chosen by the user.
3.  Assign that user privileges on the selected database.
4.  Record the host, database name, username and password securely.
5.  Do not put credentials in the React source or public files.

The application installer accepts the selected values, tests the
connection and runs migrations. It must not require a particular
database name or username.

## 3. Node.js application setup

In cPanel: 1. Open **Setup Node.js App**. 2. Create the application
using the version selected for the deployment. 3. Prefer Node.js 24.22.3
if dependency compatibility and cPanel runtime tests pass. 4. Set
application mode to Production. 5. Choose a dedicated application root
outside the public web root. 6. Choose the application URL/subdomain. 7.
Set the startup file to the implemented `app.cjs` wrapper with server as the
application root. 8. Configure environment variables. 9. Install
production dependencies using the cPanel-provided application
environment. 10. Build the React frontend and TypeScript backend. 11.
Restart the application and verify the health endpoint.

The exact root, URL and startup file must be set from the user's actual
cPanel account; do not assume a path or domain.

## 4. Runtime verification

The shell's default Node version (20.20.2) differs from the cPanel
selector's recommended version (24.22.3). After creating a test app,
activate the cPanel-generated virtual environment and run: - `node -v` -
`npm -v` - `which node` - `which npm`

Confirm that the app itself runs on the intended version. Do not infer
the app runtime from the login shell.

## 5. Environment variables

Planned server-side configuration: - `NODE_ENV=production` - `APP_URL` -
`SESSION_SECRET` - `DB_HOST` - `DB_NAME` - `DB_USER` - `DB_PASSWORD` -
`OCR_SERVICE_URL` - `OCR_API_TOKEN` - `MAX_UPLOAD_MB=25` - `LOG_LEVEL`

Use cPanel environment-variable controls or a private config file
outside the public web root. Do not commit a populated `.env` file.

## 6. Application installer

The first-run installer should: 1. Check whether the app is already
installed. 2. Accept host, database, username and password. 3. Test the
connection. 4. Confirm the target database name to the user. 5. Run
versioned migrations. 6. Seed essential roles and default settings only.
7. Create the initial Super Admin securely. 8. Create an installation
lock. 9. Disable or protect installer endpoints after success.

Do not automatically drop, truncate or overwrite an existing database.

## 7. Frontend and routing

Possible deployment approaches: - Serve the Vite build from the Node
app, keeping API and frontend same-origin; or - Serve static frontend
assets through cPanel and proxy/API-route to the Node app.

Select the simpler supported approach after testing the account's URL
mapping. Configure SPA fallback routing so refreshing a React route does
not return a 404.

## 8. File storage

-   Store uploaded POs, OCR evidence and generated artifacts in a
    private directory outside public web root.
-   Store only metadata and storage identifiers in the database.
-   Serve files through authenticated backend routes.
-   Apply file size limits and cleanup rules.
-   Monitor cPanel disk quota.

## 9. OCR deployment check

OCR_MODE=local is now the default. Deploy BuildTrack_OCR_V2_4_FINAL alongside
server/, outside the public web root. Install Python 3.11+, Tesseract 5.x with
English trained data and run `npm run ocr:setup` at the repository root.
The Node startup owns the Python child process, allocates a private loopback
port and generates a fresh server-only token. It restarts failed workers and
closes them when Node stops. No separate public OCR domain is required.

Local Python dependencies and Tesseract have been verified on the development
machine. Shared cPanel support remains unverified: confirm that the account
allows Python child processes, loopback sockets, native packages, Tesseract and
the required CPU/memory and request duration before enabling local OCR there.
If unsupported, select OCR_MODE=external and configure OCR_URL and OCR_API_TOKEN
for a separately hosted engine. There is no automatic fallback that sends PDFs
to an external service.

For hosts with working Python children but unavailable loopback TCP, the optional
`OCR_LOCAL_TRANSPORT=stdio` keeps extraction entirely inside private child pipes.
The default remains `OCR_LOCAL_TRANSPORT=http`; external mode remains HTTP.
Include `BuildTrack_OCR_V2_4_FINAL/stdio_worker.py` and the compiled Node IPC
modules in the release, retaining the engine alongside `server/`. Existing
`OCR_PYTHON` and `TESSERACT_CMD` settings apply. Do not configure internal
`OCR_IPC_*` variables manually; Node creates the token, generation and private
scratch directory for each worker.

Before opting in, run the protocol, native HTTP/stdio, Python and generated-DB
API tests documented in the engine README. Confirm Linux process-group cleanup
or Windows Job Object assignment, the hosting process/thread/memory quota and
upstream request-duration limits. The stdio transport removes sockets, not OCR
resource costs. Readiness requires an authenticated protocol round trip; mandatory
human review, firm permissions and source-retention rules remain unchanged.

Only an authorized release should set `OCR_LOCAL_TRANSPORT=stdio` and restart the
application. Check pending startup migrations first. Validate an authenticated
image-only PDF upload in the managed runtime, restricted-user denial, timeout
cleanup and a subsequent retry. Keep production passwords/tokens private. Roll
back by selecting `http` and restarting through the normal authorized process;
on hosts with broken loopback, manual entry remains the fallback.

Run `npm run test:ocr` for private worker startup, token rejection, valid PDF
extraction, invalid PDF handling, mandatory review and shutdown. Also test:
authenticated `/api/v1/business/ocr/status`. - Valid PDF upload. -
Invalid PDF. - Oversized PDF. - OCR busy/429 response. - Request
duration through the cPanel application. - Response parsing and review
UI.

Do not assume cPanel's Node process timeout permits a 180-second OCR
request; test it. If not, consider an asynchronous job/polling design
only after verifying an allowed background mechanism.

## 10. PDF output

Initial release: print-optimized HTML/CSS and browser Save as PDF. Test
on the user's actual browsers and printers.

Only add server-side PDF generation after verifying the required runtime
dependencies and resource usage on shared hosting.

## 11. Production checklist

-   HTTPS and application URL configured.
-   Node runtime verified inside cPanel app environment.
-   Production mode enabled.
-   Database selected/tested and migrations applied.
-   Initial Super Admin created.
-   Local OCR dependencies/process support verified, or external OCR token rotated.
-   Private file storage verified.
-   Installer locked.
-   Session/cookie settings verified over HTTPS.
-   Backups configured and restoration tested.
-   Error logs do not contain secrets.
-   Firm isolation and permissions tested.
