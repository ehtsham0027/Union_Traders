# Union Traders API

Express/TypeScript, Knex and MySQL/MariaDB; Node >=20.19. Install dependencies at
the repository root. `npm run dev` starts frontend and loopback API port 3001.
Open http://localhost:5173, test/install an empty database, then initialize the
first Super Admin. A blank database password is supported. No business or account
seeds are installed.

The schema is `migrations/202612090001_application_schema.cjs`. The user authorized
a fresh test reset; the previous migration chain and runtime reconciliation have
been removed. Do not apply this baseline to a populated old schema. Add versioned
migrations for subsequent deployed changes.

## Security and recovery

Configure server/.env from .env.example. INSTALLATION_SECRET and the 64-hex
APP_ENCRYPTION_KEY must be independent and private. Passwords use salted scrypt
hashes. HttpOnly cookies are Secure in production; password changes/resets revoke
sessions. Recovery links expire after 30 minutes and can be used once.

Local recovery uses LOCAL_MAILBOX=true and APP_URL=http://localhost:5173 in
development. The login inbox is restricted to loopback addresses and localhost
hosts. Production recovery requires SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER,
SMTP_PASSWORD, SMTP_FROM and a public HTTPS APP_URL.

## Business services

Canonical transactions own DECIMAL line/adjustment rows and explicit links to
three documents. Typed firms, customers, catalogue, association, firm price and
quotation tables support relational integrity. The record registry and JSON
snapshots serve grids and history. Relationships are never inferred from names
or document numbers.

All creation paths call createTransaction. Master registration uses normalized
identity locks and conflict checks within the same SQL transaction. Numbering is
independent per firm/type and remains reserved after purge. Shared commercial
edits synchronize generated documents; independent document remarks/numbers do
not propagate. Saved firm identity is locked to protect numbers and sources.

OCR_MODE=local (default) starts the bundled BuildTrack Python engine on a private
loopback port with a generated token, automatic restart and parent shutdown.
Run `npm run ocr:setup` from the repository root first. OCR_PYTHON and TESSERACT_CMD
override executable detection. OCR_MODE=external uses OCR_URL and OCR_API_TOKEN
instead. The OCR proxy uses multipart field file and X-OCR-Token. PDFs up to 25 MiB are
retained under PRIVATE_DATA_DIR/uploads before processing, with checksums, states
and attempt history. Failed processing is retryable. Save unfinished review
corrections without posting; only explicitly confirmed review creates documents.

PDFKit creates actual PDFs for preview, print and download, with multipage table
headers, firm templates, DC visibility and combined selected output. No runtime
browser or native PDF dependency is required. The same renderer serves all three
actions. See [API routes](../docs/API.md); only /api/v1 is supported.

## Backups and verification

From the repository root:

```bash
npm run backup --workspace server
npm run backup:verify --workspace server -- <absolute-backup-file>
npm run restore:empty --workspace server -- <absolute-backup-file> <separate-empty-database>
npm run preflight --workspace server
npm test --workspace server
npm run test:ui
```

Backups include schemas, rows and referenced private uploads, compressed and
encrypted with APP_ENCRYPTION_KEY. Keep that key separately. Restore refuses
the active or any nonempty target, revokes sessions/reset tokens and writes
files into a separate private restore directory. An old-schema recovery snapshot
is not an automatic upgrade path to the fresh baseline.

Tests create/remove isolated databases. Use AUTH_TEST_MYSQL_HOST/PORT/USER/PASSWORD
to override their connection. The actual application stays empty after reset.

Hosting migration is deferred. For future deployment build both workspaces,
keep private storage/.env outside public_html, use server/app.cjs and optionally
SERVE_FRONTEND=true. Verify hosting runtime, HTTPS, SMTP, private-file access and
backup recovery in that environment before going live.

The dedicated two-column Transaction/Quotation editors, inline OCR review and
validation results are documented in [the editor report](../docs/EDITOR-REDESIGN.md).
