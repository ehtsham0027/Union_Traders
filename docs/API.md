# Current API contract

Only `/api/v1` is supported. Requests use JSON except raw PDF uploads. Responses
include X-Request-ID. Errors contain `error.code`, `message`, `fields` and
`request_id`. Credentials, private paths and stack traces are not exposed.

## Installation and authentication

| Method | Route under /api/v1 | Purpose |
| --- | --- | --- |
| GET | /health | Health/installation flag |
| GET | /installation/status | First-run state |
| POST | /installation/test-connection | Test submitted database credentials |
| POST | /installation/install | Install the fresh baseline |
| GET | /auth/status | Setup and recovery availability |
| POST | /auth/setup | Initialize first Super Admin |
| POST | /auth/login | Cookie session |
| GET | /auth/me | Current profile |
| PATCH | /auth/profile | Profile update |
| POST | /auth/password | Verify current password and change it |
| POST | /auth/logout | Revoke session |
| POST | /auth/forgot-password | Accepted response without account enumeration |
| POST | /auth/reset-password | Consume an expiring one-use token |
| GET | /auth/local-inbox | Explicitly enabled development/loopback inbox |

Installer mutations and initial account setup require X-Installation-Key.
The installer locks after setup; no default login exists.

## Workspace

Routes below are under `/api/v1/business` and require authentication.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /workspace?context=true | Firm selection/preferences/capabilities |
| GET | /workspace?summary=true | Grouped metrics and bounded recent records |
| GET | /records | Permission-filtered search, sort and pagination |
| POST | /records/:kind | Directory, quotation or canonical bill-led creation |
| GET | /records/:id | Record and generated relationships |
| PATCH | /records/:id | Shared transaction, quotation or directory update |
| DELETE | /records/:id | Soft delete; generated sets delete together |
| POST | /records/:id/restore | Restore complete linked set |
| DELETE | /records/:id/permanent | Super Admin purge with dependency checks |
| GET | /records/:id/versions | Actual document versions |
| PATCH | /records/:id/presentation | Independent document number/remarks |
| GET | /transactions/:id | Canonical details/documents/activity/versions |
| GET | /documents/pdf?ids=... | Actual PDF attachment, up to four documents |
| GET | /documents/pdf?ids=...&inline=true | Same renderer for preview/print |
| GET/PUT | /settings/:firmId | Preferences, templates and numbering |
| GET/POST | /users | Existing administration |
| PUT | /users/:id | Existing firm/action assignment |
| GET | /activity | Recorded accessible activity |
| GET | /export?kind=... | Filtered, formula-safe CSV |

Lists accept kind, firmId, q, customer, status, from/to (ISO dates), page,
pageSize (1-100), sort, direction and deleted. `transaction=true` returns one row
per canonical transaction. `availability` accepts po/quotation/complete/incomplete;
`unconverted=true` returns selectable quotations. Search traverses linked document
numbers, optional quotation, PO number, transaction ID, customer, firm and line
snapshots. Results contain records, total, page and pageSize. Permissions apply
before counting. Invoices and DCs cannot be independently created.

Employees must have `read` plus the requested action on the relevant firm.
Employees with no readable firm receive no workspace records, including shared
directory entries. User administration, directory mutations, firm settings changes
and permanent deletion require Super Admin. Role and assignment changes revoke
the affected user's existing sessions. Quotation save retries recheck current
`create` permission before returning a previously saved result.

## OCR, files and conversion

| Method | Route under /business | Purpose |
| --- | --- | --- |
| GET | /ocr/status | Provider configuration without credentials |
| POST | /purchase-orders/extract | Retain/process raw application/pdf |
| GET | /purchase-orders/extractions | Saved states, evidence and review drafts |
| POST | /purchase-orders/:id/retry | Retry retained PDF/stale processing |
| PATCH | /purchase-orders/:id/review | Save unfinished review without posting |
| GET | /purchase-orders/:id/file | Download original private PDF |
| GET | /purchase-orders/:id/file?inline=true | Preview original PDF |
| POST | /purchase-orders/:id/bill | Confirmed source to canonical transaction |
| POST | /quotations/:id/convert | Preserve quote and create linked documents |

Uploads use X-File-Name (URL encoded) and optional X-Firm-Id (required for an
employee). The backend sends multipart file and X-OCR-Token to BuildTrack.
Maximum size is 25 MiB; provider timeout is 180 seconds. States are Uploaded,
Processing, Review Required, Failed and Converted. Checksums reuse retained
sources. PO number plus original PO date prevents duplicate transactions.
Failed attempts and raw evidence remain available for review.

Original PDF attachments require `export`; inline PDF previews require `print`,
matching generated document PDF permissions. Source metadata and OCR evidence
remain available with `read`. Draft editor PDF previews also require `print`.

Extraction lists accept page/pageSize (maximum 100), q, firmId, status, from/to,
sort and direction. They return extractions, total, page and pageSize. Uploads
create an explicit PO registry record before conversion; reports can locate
unconverted source records. Review corrections update searchable source metadata
without changing the retained original PDF or raw OCR evidence.

OCR conversion requires reviewed=true. Quotation conversion optionally accepts
sourceExtractionId. A PDF containing several POs must be split.
A consumed PO/quote cannot convert again, including after deletion or purge.

Lines accept decimal strings/numbers, itemId and optional taxRate and
taxOverrideReason. Grand total is subtotal plus tax.
Tax is applied as explicitly entered; items have no Part/Service classification. The backend calculates authoritative totals.
clientRequestId makes manual retries idempotent; version rejects stale commercial
edits. Document date and original poDate are separate.

## Full-page editor

All endpoints require authentication under `/api/v1/business`.

| Method | Path | Result |
| --- | --- | --- |
| POST | /editor/upload | Raw application/pdf plus X-File-Name/X-Firm-Id; retain only, no OCR call |
| GET | /editor/sources/:id | Authorized metadata, size, OCR result and saved review; no private paths |
| POST | /editor/calculate | Validated items to authoritative decimal totals; no mutations |
| POST | /editor/preview?kind=bills | Actual PDF; also invoices, delivery-challans and quotations; no permanent records or number allocation |

Existing record create/edit and quotation conversion accept optional internalNotes, sourceExtractionId and documentNotes
(a map keyed by document kind). Internal notes never render in PDFs. Attached transaction saves
require explicit reviewed=true. Quotation creation also supports clientRequestId;
repeated identical saves return the original result and changed payloads reject.

See [editor report](EDITOR-REDESIGN.md) for UI and migration details.

Type, Unit and Source are no longer line-item fields. Normalized OCR, record
payloads and CSV/PDF outputs omit them. OCR review metadata stays in memory and
is excluded from saves. Original PO association and raw provider evidence remain.

Due Date and Reference / Project are removed from forms, API models and PDFs.
Migration `202612090004_remove_due_project.cjs` removes existing typed columns
and saved metadata; fresh migrations do not create these fields.

Firm settings include `defaultTaxRate` (number, 0?100, up to six decimal places; initial value 0). New editor items prefill this preference; line tax rates remain editable.

Firm directory POST/PATCH payloads accept separate `taxNumber` (NTN No.) and
`gstNumber` (GST No.) strings, each optional and limited to 120 characters. Empty
strings clear the respective value; omitting a value on PATCH preserves it.
Leading zeros are retained. List/detail responses include saved identifiers.
These fields do not affect financial calculations. New print contexts optionally
capture `firm.gstNumber`; old contexts without it remain valid and unchanged.
