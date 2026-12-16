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
3. Install Python 3.11+ and Tesseract with English data, then run `npm run ocr:setup`.
   Create an empty database using your local MySQL/MariaDB administration tool.
4. Run `npm run dev`, open http://localhost:5173 and complete database setup.
   A database account without a password may leave the password blank.
5. Create the first Super Admin interactively using the installation key.

No default account or business data is seeded. The local test installation was
reset on 2026-12-09 at the user's request. There is one fresh-install schema;
old databases are not automatically converted.

For local recovery set APP_URL=http://localhost:5173 and LOCAL_MAILBOX=true with
NODE_ENV=development. Forgot password offers a local email inbox. Configure
OCR_MODE=local (the default) uses the bundled BuildTrack OCR engine. Node starts
Python on a private, automatically allocated loopback port, shares a temporary
token and restarts it after unexpected exits. No external OCR domain is needed.
Windows automatically detects Tesseract under Program Files; set OCR_PYTHON or
TESSERACT_CMD in server/.env for custom executable locations. Never put secrets
in React or source control. Public hosting migration is deferred.

OCR uploads continue through the authenticated application route
`/api/v1/business/purchase-orders/extract`; users review results before saving.
Missing OCR dependencies leave manual entry available and return a retryable OCR
error. The engine processes one PDF at a time; other requests receive a busy
response and can be retried. No persistent queue is added.

For production, keep the OCR directory alongside server/, outside the public web
root. Run `npm run build`, then `npm start`; set SERVE_FRONTEND=true in server/.env
to serve React and API from one public URL. Python and Tesseract must also be
installed on that host. For hosting that cannot run Python child processes, use
OCR_MODE=external and explicitly configure OCR_URL and OCR_API_TOKEN.

## Verification

```bash
npm run typecheck
npm run build
npm test --workspace server
npm run test:ui
npm run test:ocr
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
