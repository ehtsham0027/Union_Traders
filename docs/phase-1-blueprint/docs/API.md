# API Contract and Integration Plan

## 1. API conventions

-   Base path: `/api/v1`.
-   JSON for application requests/responses, except multipart file
    uploads and binary downloads.
-   HTTPS only.
-   Server-side authentication and firm-level authorization on every
    protected route.
-   Validate request bodies, query parameters and file metadata on the
    server.
-   Use consistent errors, request IDs and audit logging.
-   Never return database credentials, OCR tokens, private file paths or
    raw stack traces.

## 2. Proposed route groups

### Installation and health

  ---------------------------------------------------------------------------------
  Method                  Route                             Purpose
  ----------------------- --------------------------------- -----------------------
  GET                     `/api/v1/health`                  Application health

  GET                     `/api/v1/install/status`          Whether first-run
                                                            installation is
                                                            complete

  POST                    `/api/v1/install/test-database`   Test user-entered
                                                            database credentials

  POST                    `/api/v1/install/complete`        Save private
                                                            configuration and run
                                                            migrations
  ---------------------------------------------------------------------------------

Installer routes must be disabled/locked after installation.

### Authentication and users

  Method           Route                            Purpose
  ---------------- -------------------------------- ----------------------------------
  POST             `/api/v1/auth/login`             Login
  POST             `/api/v1/auth/logout`            Logout
  GET              `/api/v1/auth/me`                Current user and permitted firms
  POST             `/api/v1/auth/forgot-password`   Start password reset
  POST             `/api/v1/auth/reset-password`    Complete password reset
  GET/POST/PATCH   `/api/v1/users`                  User administration
  GET/POST/PATCH   `/api/v1/roles`                  Role/permission administration

### Firms and master data

-   `/api/v1/firms`
-   `/api/v1/customers`
-   `/api/v1/parts`
-   `/api/v1/services`
-   `/api/v1/firm-prices`
-   `/api/v1/units` (if a managed unit list is needed)

Use pagination and firm-aware filters for list endpoints.

### Purchase Orders and OCR

  ------------------------------------------------------------------------------------
  Method                  Route                                Purpose
  ----------------------- ------------------------------------ -----------------------
  POST                    `/api/v1/purchase-orders/ocr`        Upload PDF and request
                                                               OCR

  POST                    `/api/v1/purchase-orders`            Save reviewed PO

  GET                     `/api/v1/purchase-orders`            List POs

  GET                     `/api/v1/purchase-orders/:id`        View PO and OCR
                                                               evidence

  PATCH                   `/api/v1/purchase-orders/:id`        Correct PO metadata

  GET                     `/api/v1/purchase-orders/:id/file`   Authenticated original
                                                               PDF download
  ------------------------------------------------------------------------------------

The OCR route should return extracted data for review only. It must not
create a transaction until the user confirms the corrected values.

### Transactions and documents

-   `POST /api/v1/transactions/from-purchase-order`
-   `POST /api/v1/transactions/manual`
-   `GET /api/v1/transactions`
-   `GET /api/v1/transactions/:id`
-   `PATCH /api/v1/transactions/:id`
-   `GET /api/v1/documents`
-   `GET /api/v1/documents/:id`
-   `PATCH /api/v1/documents/:id`
-   `GET /api/v1/documents/:id/print`
-   `GET /api/v1/documents/:id/pdf` (only if server-side PDF is
    implemented)
-   `POST /api/v1/quotations`
-   `PATCH /api/v1/quotations/:id`
-   `POST /api/v1/quotations/:id/convert`

Transaction creation must be atomic: transaction + lines + one Bill +
one Invoice + one Delivery Challan + number history.

### Settings, templates and recovery

-   `/api/v1/numbering-settings`
-   `/api/v1/document-templates`
-   `/api/v1/activity-logs`
-   `/api/v1/recycle-bin`
-   `/api/v1/recycle-bin/:id/restore`
-   `/api/v1/recycle-bin/:id/permanent-delete`

Permanent deletion must require Super Admin authorization.

## 3. Existing BuildTrack OCR contract

The supplied release is BuildTrack OCR Engine **2.2.0**, a FastAPI
service. Its documented endpoints are:

### Health

`GET https://ocr.mlkdevelopers.online/health`

The health response reports service status, engine and
`auto_post_allowed: false`.

### OCR upload

`POST https://ocr.mlkdevelopers.online/ocr`

-   Content type: `multipart/form-data`
-   File field: `file`
-   Header: `X-OCR-Token: <server-side secret>`
-   Accept: `application/json`
-   PDF maximum: 25 MiB
-   Supported service page range documented in release README: 1--30
    pages
-   The service processes one OCR request at a time; a busy request can
    return HTTP 429.
-   The supplied PHP wrapper uses a 15-second connection timeout and
    180-second total timeout.

The exact deployed endpoint and token must be verified before
production. The source code in the supplied `purchase_order.php`
identifies this URL and header.

### Response content

The PHP wrapper accepts a JSON object containing either `document` or
`pages`. The OCR release describes metadata, item rows/transactions,
totals, validation checks, OCR candidate evidence, confidence estimates,
warnings and processing time.

The review UI should preserve and display, where available: - `file` -
`engine_version` - `elapsed_seconds` - `manual_review_required` -
`auto_post_allowed` - document/page `type` - `metadata` - `rows` -
`totals` - `validation` - `issues` - `raw_text` - `native_text`

Do not assume every field is present on every PDF. Unknown layouts and
missing fields must be shown as review issues, not silently discarded.

### OCR error handling

Handle at least: - 401 --- invalid/missing token. - 413 --- PDF exceeds
size limit. - 415 --- invalid/non-PDF file. - 422 --- invalid, encrypted
or unsupported PDF. - 429 --- OCR engine busy; offer safe retry. - 503
--- service/runtime unavailable. - 504 --- OCR processing timed out.

Do not log the token or include it in client-visible errors.

## 4. Existing PHP review page

`https://ak.mlkdevelopers.online/purchase_order.php` is a standalone
HTML upload/review page. The supplied PHP source forwards the PDF to the
OCR service and renders the response. It explicitly states that it does
not save accounting records and requires no database.

The new Node application should call the OCR service directly from its
backend. Do not parse/scrape the PHP HTML page as an integration
contract.

## 5. Suggested OCR application response

The Node API should wrap the OCR result in a stable application
response, for example:

``` json
{
  "review_required": true,
  "can_auto_post": false,
  "ocr_engine": "BuildTrack OCR 2.2.0",
  "purchase_order": {
    "metadata": {},
    "items": [],
    "totals": {},
    "validation": {},
    "issues": []
  },
  "evidence": {
    "raw_text": "",
    "native_text": "",
    "raw_response": {}
  }
}
```

This is a proposed normalized response, not the exact OCR service
schema. Preserve the raw response for traceability.

## 6. API error format

Use a consistent envelope:

``` json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please correct the highlighted fields.",
    "fields": {
      "customer_id": "A customer is required."
    },
    "request_id": "server-generated-id"
  }
}
```

Do not reveal SQL errors, filesystem paths, credentials or stack traces.

## 7. Concurrency and idempotency

-   Transaction creation should accept an idempotency key or equivalent
    duplicate-submit protection.
-   PO-to-transaction creation must be guarded by a database
    uniqueness/locking rule.
-   Number allocation and document creation occur in one database
    transaction.
-   OCR retries must not accidentally create duplicate Purchase Orders
    or transactions.
