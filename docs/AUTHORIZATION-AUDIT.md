# Authentication and authorization audit — 2026-12-13

The application has server-side authentication, role checks and per-firm action
permissions. This audit found and fixed four inconsistent authorization paths.
It reviews application source and exercises HTTP requests against isolated test
databases; it does not certify an untested production hosting configuration.

## Findings fixed

| Finding | Previous behavior | Corrected behavior |
| --- | --- | --- |
| Shared directory exposure | An employee without any readable firm could receive globally shared customers/products from `/workspace`, while `/records` returned none. | The workspace returns no records to that employee. |
| Original PDF action checks | A firm reader could download or open original PDFs without print/export grants. | Attachments require `read` + `export`; inline previews require `read` + `print`. |
| Editor PDF action checks | A firm reader could submit document data to generate a draft PDF with only `read`. | PDF generation requires `read` + `print`, consistent with saved-document previews. |
| Quotation retry after revocation | Replaying an existing `clientRequestId` could return a saved quotation before checking current firm permissions. | Returning the saved result requires current `read` + `create` access to its firm. |

Read access still permits viewing authorized transaction data, OCR results and
source metadata. Print/export permissions restrict the application's PDF/CSV
operations; they cannot prevent someone manually copying data they may read.
Employees who review original PDFs must have `print` permission for that firm.

## Controls verified

- Passwords use salted scrypt hashes and constant-time hash comparisons.
- Sessions use random 256-bit tokens; only SHA-256 token hashes are stored.
- Cookies are HttpOnly, SameSite=Strict and Secure in production. Sessions expire
  after 12 hours, or 30 days when the user selects remember-me.
- Every business router is behind session authentication. Expired, malformed,
  unknown and disabled-user sessions are rejected.
- Password changes, password resets and administrator changes to a user revoke
  the affected user's sessions. Logout revokes its session.
- Reset links are hashed, expire after 30 minutes and are single-use, including
  concurrent reset attempts. Recovery replies do not disclose account existence.
- Login, recovery, installation and OCR endpoints have request rate limits.
- Installer writes and first administrator setup require the installation key.
- Employees cannot create/promote users, change firm settings, directly mutate
  directories or permanently delete records. The last active admin is protected.
- Firm scope applies to record IDs, lists, transactions, histories, OCR sources,
  original files and generated PDFs. Cross-firm identifiers are rejected.
- Firm action grants control creation, editing, deletion, restoration, OCR,
  printing and export. Print and export grants are tested independently.
- Untrusted browser origins are rejected. The development recovery inbox is
  restricted to explicit development mode and local address/host checks.
- The bundled OCR process listens on loopback and requires its private token;
  browsers use the authenticated Node endpoints.

## Verification

`server/tests/authorization.test.ts` adds HTTP-level regression coverage for the
findings and role/firm/session boundaries. The existing auth integration suite
covers password recovery, concurrent reset, cookie flags and revocation. Tests
create and remove generated databases and temporary private storage, leaving the
application's actual users and business data unchanged.

Run `npm test --workspace server`, `npm run typecheck` and `npm run build`.
`npm run test:ocr` separately verifies the native Python/Tesseract integration.

The audit did not test deployed HTTPS, reverse-proxy behavior or multi-instance
rate-limit coordination. Rate limits currently use process-local memory, and
multi-factor authentication is not implemented.
