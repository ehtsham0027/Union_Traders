# Phase 2 — Backend Foundation Progress

**Status:** First implementation milestone created; local dependency installation/build still needs to be run on a machine with npm registry access.

## Delivered in this milestone

- Node.js + Express + TypeScript API workspace in `server/`.
- Vite development proxy from `/api` to the API on port `3001`.
- One root command (`npm run dev`) intended to start the API and Vite together.
- API health endpoint and installation-status endpoint.
- First-run database wizard integrated before the demo login screen.
- MySQL/MariaDB connection test using the user-entered host, port, database, username and password.
- Installer access key required on connection-test and install requests; key is entered at runtime and is not compiled into the frontend.
- Knex migration runner and initial `uts_`-prefixed foundation tables.
- Database credentials encrypted at rest with AES-256-GCM in a private server-side directory.
- Rate-limited installation endpoints, timing-safe installation-key comparison, installation lock, restricted CORS, Helmet and safe generic database error responses.

## Initial database tables

- `uts_installation_meta`
- `uts_app_settings`
- `uts_audit_events`
- `uts_knex_migrations` and its lock table (Knex-managed migration history)

No existing tables are dropped or overwritten. The full business schema is not part of this first migration.

## Local developer setup

1. Run `npm install` from the repository root.
2. Copy `server/.env.example` to `server/.env`.
3. Generate two separate 32-byte random secrets with Node's `crypto.randomBytes(32).toString('hex')` command. Set the first as `INSTALLATION_SECRET`, and the second as `APP_ENCRYPTION_KEY`.
4. Run `npm run dev` from the repository root.
5. Open the Vite URL and complete the database wizard.

Do not send the secrets or database password in chat, screenshots, source control or the frontend build.

## Database location note for local development

When the API is running on the developer's laptop, `localhost` means the laptop, not the cPanel server. To use a cPanel-hosted database from local development, the hosting provider must support Remote MySQL and the developer's current public IP must be allow-listed. Otherwise, use a local MySQL/MariaDB instance during local development. When the Node application itself is deployed on the same cPanel account, the database host is commonly `localhost` (confirm the host value in cPanel).

## Not yet implemented

- Real user authentication and first Super Admin creation.
- Roles, permissions and firm-level authorization.
- Business schema for firms, customers, parts, services, purchase orders, transactions and documents.
- Automatic document number allocation and sequence settings persistence.
- OCR server-to-server integration.
- PDF/print generation and persistent document workflows.
- Production cPanel deployment and live database migration.

The login remains demo-only until the authentication milestone. The frontend records remain sample data until their API endpoints are implemented.
