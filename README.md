# Union Traders Business Suite

Multi-firm transaction and business document management using React, TypeScript,
Vite, Express, Knex and MySQL/MariaDB. The Transactions workspace contains
Transactions, Quotations and Purchase Orders tabs. Every confirmed transaction
owns exactly one Bill, Invoice and Delivery Challan.

Start manually, review an uploaded PO, or convert a quotation. New customers and
catalogue items register atomically with the documents. Tax is entered explicitly;
saved prices remain historical snapshots. PO number plus original PO date is
the workspace-wide duplicate identity. Preview, print and download use the same
generated PDF; original POs always use retained private files.

## Local setup

1. Run `npm install` at the repository root with Node >=20.19.
2. For a new checkout, copy `server/.env.example` to `server/.env` and configure
   independent INSTALLATION_SECRET and APP_ENCRYPTION_KEY values. The encryption
   key must contain 64 hexadecimal characters. Preserve the existing local .env.
3. Create an empty database using your local MySQL/MariaDB administration tool.
4. Run `npm run dev`, open http://localhost:5173 and complete database setup.
   A database account without a password may leave the password blank.
5. Create the first Super Admin interactively using the installation key.

No default account or business data is seeded. The local test installation was
reset on 2026-12-09 at the user's request. There is one fresh-install schema;
old databases are not automatically converted.

For local recovery set APP_URL=http://localhost:5173 and LOCAL_MAILBOX=true with
NODE_ENV=development. Forgot password offers a local email inbox. Configure
OCR_URL and OCR_API_TOKEN server-side for BuildTrack OCR. Never put secrets in
React or source control. Public hosting migration is deferred.

## Verification

```bash
npm run typecheck
npm run build
npm test --workspace server
npm run test:ui
```

Tests use generated, isolated MySQL databases and synthetic records, then remove
them. They do not seed the application. The test database account needs database
create/drop privileges. AUTH_TEST_MYSQL_HOST/PORT/USER/PASSWORD override
localhost:3306/root/empty password. Browser tests use installed Chrome by default;
PLAYWRIGHT_CHANNEL overrides its channel.

See [implementation report](docs/TRANSACTION-REDESIGN.md),
[API contract](docs/API.md), [server operations](server/README.md) and
[deployment](docs/DEPLOYMENT.md).

The dedicated two-column Transaction/Quotation editors, inline OCR review and
validation results are documented in [docs/EDITOR-REDESIGN.md](docs/EDITOR-REDESIGN.md).
