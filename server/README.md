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

This is the backend foundation and database installer. Authentication, user/role management, firm data, business document tables, numbering services and OCR proxy routes are subsequent milestones. The existing frontend login is still a clearly labelled demo until real authentication is implemented.
