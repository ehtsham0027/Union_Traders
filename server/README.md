# Union Traders API

Node.js + Express + TypeScript API for the Union Traders Business Suite.

## Local setup

1. From the project root, run `npm install` (the API is an npm workspace).
2. Copy `server/.env.example` to `server/.env`.
3. Generate two independent secrets from the project root:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Run it twice. Put the first output in `INSTALLATION_SECRET` and the second output in `APP_ENCRYPTION_KEY` in `server/.env`. The encryption key must be exactly 64 hexadecimal characters.
4. Start both frontend and API from the project root with `npm run dev`.
5. Open `http://localhost:5173`. The first-run database setup wizard appears until installation is complete.

## Database setup

Create a MySQL/MariaDB database and a dedicated database user in cPanel (or your local MySQL administration tool). Grant that user privileges on that database. Enter the host, port, database name, username and password in the first-run wizard. The application does not create cPanel databases/users and does not need a global/root database account.

The wizard first tests the connection. Installation then runs versioned Knex migrations and stores the connection details encrypted with AES-256-GCM in the private data directory. The password is never returned by the API. The installer is locked after successful setup. If the Node process is forcibly terminated during installation and leaves `installation.lock`, first verify that no install is running, then remove that lock file from the private data directory before retrying.

The initial migration creates only `uts_`-prefixed application foundation tables. It does not drop, rename or overwrite existing tables. Business tables will be introduced in later migrations.

## API endpoints

After installing the database, create the first administrator on the login screen. Enter a name, email address, password of at least 8 characters and the server's `INSTALLATION_SECRET`. This one-time setup is locked after the first account exists. There are no default login credentials.

The API applies pending migrations when starting an installed application. Profile details are stored in MySQL. Passwords are salted and hashed using scrypt. Sign-in sessions use HttpOnly cookies (Secure in production); only token hashes are stored in the database. Remember me keeps the session for 30 days; other sessions expire after 12 hours and the cookie is removed when the browser session ends. Changing a password requires the current password and invalidates all existing sessions, including the current one.

Use **Update profile** in the topbar account menu to edit the name/email or change the password. After a password change, sign in again with the new password. Email changes also change the login email.

- `GET /api/auth/status` reports whether administrator setup is needed.
- `POST /api/auth/setup` creates the first administrator; requires `X-Installation-Key`.
- `POST /api/auth/login` validates email/password and creates a session.
- `GET /api/auth/me` returns the authenticated profile.
- `PATCH /api/auth/profile` updates the authenticated name/email.
- `POST /api/auth/password` accepts `currentPassword`, `newPassword` and `confirmPassword`.
- `POST /api/auth/logout` invalidates the current session.

- `GET /api/health` — API health and installation flag.
- `GET /api/installation/status` — reports whether first-run installation is complete.
- `POST /api/installation/test-connection` — tests submitted MySQL/MariaDB credentials without saving them.
- `POST /api/installation/install` — runs initial migrations and securely saves the connection configuration.

The two POST endpoints require the `X-Installation-Key` header. The key is entered at runtime in the setup wizard and is not embedded in the frontend bundle.

## cPanel deployment notes

- Use cPanel's Setup Node.js App and select a supported Node.js runtime (the project blueprint records 24.22.3 as the recommended selector option; verify the runtime actually assigned to the app).
- Keep the Node application root and `PRIVATE_DATA_DIR` outside `public_html`.
- Set `INSTALLATION_SECRET`, `APP_ENCRYPTION_KEY`, `PRIVATE_DATA_DIR`, `NODE_ENV`, `PORT` and `FRONTEND_ORIGIN` as server-side environment variables in cPanel.
- Do not upload a populated local `.env` file or include secrets in the ZIP/repository.
- Use HTTPS for the public application.

## Current boundary

The backend includes database installation, administrator setup, session authentication, profile/password updates, persisted directory/document records and purchase order OCR to draft bills. Advanced roles/firm permissions, configurable numbering, document printing and exports remain future work.

## Purchase order OCR and empty installations

Set `OCR_URL=https://ocr.mlkdevelopers.online/ocr` and `OCR_API_TOKEN` in `server/.env` (or the hosting environment). Restart the API after changing environment values. This uses the same BuildTrack API as the standalone PHP viewer: multipart `file`, `X-OCR-Token` authentication, no redirects and a 180-second timeout. The browser sends the PDF to the application's authenticated proxy; the token is never bundled into the frontend or returned to it.

Add your own firm under Firms, then open Purchase Orders and upload a PDF. The review shows editable customer/PO/date/item fields, source PDF, OCR metadata and validation warnings. Missing numeric values remain blank. Tax is a currency amount per line, not a percentage. Verify everything, check the confirmation box and create a draft bill. The server recalculates the totals in cents and saves the bill, linked draft invoice, linked draft delivery challan and converted PO together in one transaction. Manual bill creation also creates both linked drafts. Each document receives its own short ID and document number, while keeping the customer, firm, PO reference, date, item quantities, rates and taxes from the bill. If any insert fails, the entire creation rolls back. Startup completes missing linked documents for existing active bills without duplicating existing links. Linked documents are snapshots at creation; later edits are made to each document separately. Repeated conversion of the same extraction is rejected. PDFs containing different PO references must be split before conversion. The original PDF is previewed in the browser; extraction JSON is stored server-side, but PDF files are not retained.

- `GET /api/business/workspace` returns saved records, including soft-deleted records for the recycle bin.
- `POST /api/business/records/:kind` creates a directory entry or manual document.
- `PATCH /api/business/records/:id` updates an entry.
- `DELETE /api/business/records/:id` moves an entry to the recycle bin.
- `POST /api/business/records/:id/restore` restores an entry.
- `GET /api/business/ocr/status` reports configuration without exposing the token.
- `POST /api/business/purchase-orders/extract` accepts raw `application/pdf` with optional encoded `X-File-Name` (maximum 25 MB) and returns extraction JSON and its ID.
- `POST /api/business/purchase-orders/:id/bill` saves explicitly reviewed fields as a bill, linked invoice and delivery challan (all drafts), plus the converted PO.

All business endpoints require a signed-in session. The single administrator can access all firms; advanced per-firm permissions are not yet implemented. The application installs with **zero business records**, no demo customers, firms, products, documents, OCR results or activity, and no default user account. Only installation metadata is inserted automatically. Document sequences are created on demand starting at 1. Existing user-created records are preserved by migrations. Dashboard and report figures come from saved records; they start at zero.

Business IDs use short, sequential prefixes: `CUS-000001`, `PRD-000001`, `FIR-000001`, `BIL-000001`, `INV-000001`, `DC-000001`, `QT-000001`, `PO-000001` and `OCR-000001`. Counters are allocated within database transactions and IDs are retained through edits, deletion and restoration. An upgrade migration converts existing UUIDs, including linked bill/PO/extraction references, without changing existing document numbers. IDs and document numbers have independent counters.

Run authentication integration checks with `npm run test --workspace server` from the project root. They create and remove a separate temporary MySQL database and private directory. Tests default to localhost:3306 with root and an empty password; override with `AUTH_TEST_MYSQL_HOST`, `AUTH_TEST_MYSQL_PORT`, `AUTH_TEST_MYSQL_USER` and `AUTH_TEST_MYSQL_PASSWORD` as needed. The test database user must be allowed to create and drop test databases.
