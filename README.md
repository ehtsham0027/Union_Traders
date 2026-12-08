# Union Traders Business Suite

A responsive React + TypeScript application with a Node.js + Express API foundation, designed around the approved navy, white and champagne-gold corporate visual direction.

## Included frontend screens

- Login (demo-only until the authentication milestone)
- Dashboard
- Bills, Invoices, Delivery Challans and Quotations
- Purchase Orders with live BuildTrack OCR, review and draft bill creation
- Customers, Products & Services and Firms
- Reports, Settings and Recycle Bin
- Reusable responsive navigation, modal forms, searchable dropdowns and data tables
- First-run database installation wizard

## Technology

- Frontend: React, TypeScript and Vite
- Backend: Node.js, Express and TypeScript
- Database: MySQL / MariaDB
- Query builder and migrations: Knex.js + mysql2
- Validation: Zod
- Security foundation: Helmet, restricted CORS, installation-key protection and rate limiting

## Local setup

1. Extract the project and open its root folder in VS Code.
2. Install all frontend and backend dependencies from the project root:

   ```bash
   npm install
   ```

3. Copy `server/.env.example` to `server/.env`.
4. Generate two separate secrets. Run this command twice from the project root:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Put the first output into `INSTALLATION_SECRET` and the second into `APP_ENCRYPTION_KEY` in `server/.env`. The encryption key must be 64 hexadecimal characters. Keep both values private.
5. Start the frontend and API together:

   ```bash
   npm run dev
   ```

6. Open the Vite URL shown in the terminal, normally `http://localhost:5173`.

The Vite development server proxies `/api` requests to the Express API on port `3001`.

## First-run database installation

1. In cPanel, create a MySQL/MariaDB database and a dedicated database user.
2. Grant that database user privileges on the database you created. Do not use a global/root account.
3. In the application setup wizard, enter the database host, port, database name, username and password. You may use any database you created and granted to that user; the application does not hard-code a database name or username.
4. Enter the `INSTALLATION_SECRET` from `server/.env`.
5. Select **Test connection**. If successful, select **Install database**.

The installer runs versioned migrations and stores the connection details encrypted on the server using AES-256-GCM. Database credentials and the encryption key are never returned to React. The installer is locked after successful installation. If the server is forcibly terminated during installation and leaves a stale `installation.lock`, verify no install is running before removing that lock file from the private data directory. The installer does not create cPanel databases/users and does not drop, rename or overwrite existing tables.

The initial migration creates only these application foundation tables:

- `uts_installation_meta`
- `uts_app_settings`
- `uts_audit_events`
- `uts_knex_migrations` (Knex migration history)

The business tables will be added in later milestones after their relationships and constraints are implemented.

## API endpoints in this milestone

- `GET /api/health` — API health and installation flag.
- `GET /api/installation/status` — first-run installation status.
- `POST /api/installation/test-connection` — tests submitted database credentials without saving them.
- `POST /api/installation/install` — runs the foundation migrations and securely stores the database connection.

The two POST endpoints require the `X-Installation-Key` header. The key is entered at runtime in the setup wizard; it is not embedded in the frontend bundle.

## Build and type-check

```bash
npm run typecheck
npm run build
```

## cPanel deployment preparation

- Use cPanel **Setup Node.js App** and select a supported runtime. The project blueprint records Node.js `24.22.3` as the recommended selector option; verify the actual runtime assigned to the application.
- Keep the Node application root and `PRIVATE_DATA_DIR` outside `public_html`.
- Set `INSTALLATION_SECRET`, `APP_ENCRYPTION_KEY`, `PRIVATE_DATA_DIR`, `PUBLIC_WEB_ROOT`, `NODE_ENV`, `PORT` and `FRONTEND_ORIGIN` as server-side environment variables in cPanel.
- `APP_ENCRYPTION_KEY` must be a randomly generated 32-byte value encoded as 64 hexadecimal characters. Back it up securely: losing it makes the stored database configuration unreadable.
- Do not upload a populated `.env` file or put secrets in source control or the frontend.
- Use HTTPS for the public application.

See `server/README.md` and `docs/phase-1-blueprint/` for more detail.

## Current development boundary

The application includes database installation, administrator setup, real login/profile/password APIs, persisted directory/document records and BuildTrack OCR for converting reviewed purchase orders into draft bills. Fresh installations start with no demo business data or default account. Configure OCR_URL and OCR_API_TOKEN on the server; see server/README.md for the upload/review workflow and API endpoints. Advanced roles, configurable numbering, printing and exports remain future work.
