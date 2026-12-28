# BuildTrack OCR Engine 2.4.0

A self-hosted Python/FastAPI extraction service for the Punjab e-Procurement document layouts supplied for this project. It processes Purchase Orders, Quoted Price sheets and Comparative Statements, and retains the existing supplier-ledger parser. The engine uses Tesseract, OpenCV, pdfplumber, PDFium/pypdfium2, NumPy and Python `Decimal`; no paid cloud OCR API is required.

## Integrated Union Traders runtime

From the Union Traders repository root, run `npm run ocr:setup` once, then
`npm run dev`. With `OCR_MODE=local` (default), the Node application starts
`managed.py` privately with a temporary token and an automatically allocated
loopback port. No separate public OCR URL or manually started Uvicorn process is
needed. The worker stops when its parent closes and is restarted by Node after
unexpected exits. Custom executable paths belong in server/.env as OCR_PYTHON
and TESSERACT_CMD. Run `npm run test:ocr` to verify this integration.

`OCR_LOCAL_TRANSPORT=http` is the default and preserves that loopback behavior.
For hosts where localhost connections are unavailable, explicitly select
`OCR_MODE=local` and `OCR_LOCAL_TRANSPORT=stdio`. Node then starts
`stdio_worker.py` using the same interpreter and Tesseract settings. No socket,
public OCR endpoint or manually configured token is used for this transport.
`OCR_MODE=external` continues to use the authenticated HTTP API below and ignores
the local transport selector. There is no automatic external fallback.

The stdio worker uses a versioned binary protocol: a four-byte big-endian JSON
header length (1–8192 bytes), the UTF-8 header, then its declared binary payload.
Requests carry a fresh per-worker token, generation and request ID. PDFs are
limited to 25 MiB; encoded JSON responses to 10 MiB. Stdout is reserved for frames;
ordinary diagnostics go to stderr and Node withholds their contents from logs.
An authenticated ping/pong establishes readiness. One extraction runs at a time;
another gets a busy error. The complete request has a 180-second deadline. A
failed or timed-out worker is stopped and restarted without replaying requests.
Temporary processing PDFs are private and are removed after the job/worker exits.

Linux workers own a separate process group. Windows uses a lightweight Python
supervisor and a kill-on-close Job Object to protect Tesseract descendants; if
assignment fails, startup fails closed. Parent EOF during extraction terminates
the owned process tree. This does not create a durable purchase-order attachment:
the application's existing reviewed-save transaction still controls retention.

Verification commands (from the repository root unless noted):

- `node --import tsx --test server/tests/ocr-ipc.test.ts` — bounded protocol and
  deterministic lifecycle tests, without Python or a database.
- `npm run test:ocr` — native local HTTP and stdio extraction integration.
- `npm run test:ocr:api --workspace server` — native stdio with a generated,
  isolated MySQL database and real API authorization/retention checks.
- From this engine directory, use the configured OCR Python to run
  `python -m unittest -v test_stdio_worker` — Python protocol/security tests and
  extraction parity including image-only PDF, PO, supplier ledger and native docs.

The tests do not activate a deployment. Hostinger's managed runtime, resource
limits and real authenticated uploads still require separate acceptance after an
authorized deployment. Reverting the selector to `http` requires a restart and
does not resolve a host's underlying loopback problem.

For a production build use `npm run build` and `npm start`, with
SERVE_FRONTEND=true to serve frontend and authenticated API at one public origin.
Keep this engine directory alongside server/ and outside the public web root.
The standalone API instructions below remain available for OCR_MODE=external.

## Supported document types

| `document.type` | Supported source layout | Main extracted fields |
|---|---|---|
| `purchase_order` | Existing 10/11-column Punjab e-Procurement PO tables, including light/dark header variants and the supplied embedded-raster PO pages | PO number/date, activity, supplier, contact details, validity/terms, item category/specification, unit, pack size, price, quantity, amount, tax amount, delivery dates and totals |
| `quoted_price` | 10-column digitally generated quoted-price table, including the supplied 1- and 3-page examples | Office, item category/specification, unit, pack size, unit price, quantity, amount, sales-tax rate, tax-inclusive amount and delivery date |
| `comparative_statement` | 17-column digitally generated supplier-comparison table, including single-supplier and multi-supplier, 1- and 2-page examples | Office, activity reference/name, supplier-wise item specifications, unit, pack size, quantity, price, amount, sales tax, tax-inclusive amount, supplier totals, delivery/quoted dates, contract-awarded and non-responsive fields/reason |
| `supplier_ledger` | Existing supplier ledger layout | Supplier, generated date, transactions, debit, credit and balances |

### Document relationship fields

- Purchase Order: `metadata.matching_reference` mirrors the extracted `po_number`.
- Comparative Statement: `metadata.matching_reference` mirrors the extracted `activity_no`.
- Quoted Price: the supplied form does not print a supplier or quotation reference, so those values remain `null` and must not be inferred.

The matching reference is a useful application-side linking key when the source values agree. The multi-tenant application must still confirm the relationship and enforce tenant ownership; this OCR service does not assign tenant IDs or save financial records to MySQL.

## Suggested workbook source mapping

| OCR document | Workbook worksheets to populate |
|---|---|
| `purchase_order` | Purchase Order details and the other bill-related sheets that use the approved PO values |
| `comparative_statement` | Cost Statement and Comparative Statement |
| `quoted_price` | Market Price |

The application should let the organization review and correct the OCR result before saving it. A Quoted Price PDF with no supplier or quotation reference must be linked to the relevant activity by the user rather than by a guessed identifier.

## Financial validation and cautious reconciliation

- Uses `Decimal` for money and arithmetic.
- Checks `quantity × unit price = line amount`.
- Checks tax-inclusive values and supplier totals for comparative statements.
- Checks PO line sums, subtotal, tax and grand total.
- Derives a PO quantity only when `amount ÷ unit price` is exact and the OCR quantity is missing or conflicts with that exact result. The field is marked as derived and requires review.
- If a printed PO grand total is unreadable but subtotal and tax are available, calculates the total and records `grand_total_source` as `calculated_from_subtotal_plus_tax`.
- Derives PO tax percentage and tax-inclusive line amount from the extracted tax amount and line amount, with source markers.
- Normalizes the common OCR confusion between `11` and `ll`/`Il` in date fields, retaining the original OCR value and the normalization event.
- Keeps competing supplier quotations separate. Supplier totals in a comparative statement are not added together as one organizational expense.

**Financial safety:** every financial document requires human review. The API always returns `manual_review_required: true` and `auto_post_allowed: false`. Derived values and OCR corrections are identified in the JSON; they are not silently treated as source-verified facts.

## Regression coverage on the supplied files

The package includes the exact 23 PDF samples uploaded for this release:

| Type | Files | Pages | Extracted line rows |
|---|---:|---:|---:|
| Purchase Orders | 9 | 9 | 66 |
| Quoted Prices | 6 | 10 | 92 |
| Comparative Statements | 8 | 10 | 90 |
| **Total** | **23** | **29** | **248** |

Run the complete regression suite from this directory:

```bash
python test_full_sample_batch_v24.py --api-smoke
python test_cross_document_consistency_v24.py
```

The suite checks document classification, expected page and row counts, core fields, arithmetic validations, supplier-total reconciliation, matching references, mandatory manual review, disabled auto-posting and authenticated API processing. It writes individual JSON outputs and `test_outputs/v24_full_sample_batch/summary.json`. The separate cross-document test verifies that seven Purchase Orders match their Comparative Statements on supplier, item, quantity, price, amount, tax and inclusive amount.

The test suite is based on the supplied PDF examples. Passing these tests establishes support for these sample layouts; it is not a guarantee for every unseen PDF, supplier template, scan quality or layout variation.

## Review cases retained from the supplied samples

The following are deliberately surfaced rather than silently accepted:

- `Purchase Order (36).pdf`: the printed grand-total cell was not confidently read. The engine calculates PKR 107,970.00 from the extracted PKR 91,500.00 subtotal plus PKR 16,470.00 tax and labels the value as calculated.
- `Purchase Order (37).pdf`: the Power Cables quantity was not confidently read. The engine derives 11 from PKR 2,750.00 ÷ PKR 250.00 and marks it for human confirmation.
- Some PO item descriptions and email metadata retain OCR review warnings.
- PO tax percentage and tax-inclusive line amount are calculated from the extracted line amount and tax amount because those PO table columns are not separately printed in the supplied PO layout.
- `Purchase Order (42).pdf` has no matching Comparative Statement in the supplied sample set, so no cross-document comparison is claimed for it.

## System requirements

- Python 3.11+ (tested on Python 3.13.5)
- Tesseract OCR 5.x with English trained data
- Linux recommended; CPU-only operation supported
- 25 MiB maximum PDF size; 1–30 pages per PDF

Install Tesseract on Ubuntu/Debian:

```bash
sudo apt update
sudo apt install tesseract-ocr tesseract-ocr-eng
```

Install Python dependencies:

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

## Process one PDF locally

```bash
python buildtrack_ocr.py "test_samples/Purchase Order (35).pdf" -o result.json
python buildtrack_ocr.py "test_samples/Quoted Price.pdf" -o quote.json
python buildtrack_ocr.py "test_samples/Comparative Statement (38).pdf" -o comparative.json
```

The JSON response includes the detected document type, metadata, line rows, totals, validation results, page information, OCR/native extraction evidence, review warnings and processing time.

## Start the authenticated API

Set a long random secret and bind the service to a private interface:

```bash
export OCR_API_TOKEN="replace-with-a-long-random-secret"
uvicorn api:app --host 127.0.0.1 --port 8001
```

Health check:

```bash
curl http://127.0.0.1:8001/health
```

Upload any supported PDF:

```bash
curl -X POST http://127.0.0.1:8001/ocr \
  -H "X-OCR-Token: $OCR_API_TOKEN" \
  -F "file=@test_samples/Comparative Statement (38).pdf"
```

API behavior:

- `POST /ocr` accepts one PDF and detects its type automatically.
- `GET /health` lists supported document types.
- Missing/incorrect token: HTTP 401.
- Invalid or encrypted PDF: HTTP 422/415 as appropriate.
- File over 25 MiB: HTTP 413.
- More than 30 pages: rejected.
- One active OCR request at a time; busy requests receive HTTP 429.
- OCR timeout/runtime failures return HTTP 504/503.

Keep the service behind a private network or reverse proxy with TLS. Do not expose the development server directly to the public internet.

## Laravel integration

Add to Laravel `.env`:

```env
OCR_SERVICE_URL=http://127.0.0.1:8001
OCR_SERVICE_TOKEN=replace-with-the-same-secret
```

Add to `config/services.php`:

```php
'ocr' => [
    'url' => env('OCR_SERVICE_URL'),
    'token' => env('OCR_SERVICE_TOKEN'),
],
```

Controller example:

```php
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

public function scanDocument(Request $request)
{
    $request->validate([
        'file' => 'required|file|mimes:pdf|max:25600',
    ]);

    $file = $request->file('file');
    $response = Http::withHeaders([
        'X-OCR-Token' => config('services.ocr.token'),
    ])
        ->connectTimeout(5)
        ->timeout(240)
        ->attach('file', file_get_contents($file->getRealPath()), $file->getClientOriginalName())
        ->post(rtrim(config('services.ocr.url'), '/') . '/ocr')
        ->throw();

    return response()->json($response->json());
}
```

The Laravel application should store the original PDF, OCR JSON and reviewed/corrected values under the authenticated organization/tenant. Do not trust a tenant identifier supplied by the PDF or by the OCR response. The OCR service is stateless and does not write to MySQL.

## Important limitations

- Light shaded-header Purchase Orders with the existing ten-column PO schema now support a single item as well as multiple rows. Header labels and observed table rules are checked before extracting financial cells; unknown schemas still require manual extraction. Run `python -m unittest -v test_light_header_po test_stdio_worker` for synthetic scan, financial-evidence and authenticated worker regressions.
- The supplied Quoted Price and Comparative Statement files are digitally generated PDFs with selectable text/table content. Their parsers use the native PDF table/text layer. Image-only scans or materially different table layouts are not covered by this release and must be added to the regression set before production use.
- Purchase Order samples use raster/image table extraction and Tesseract OCR. Low-confidence names, dates or item descriptions can still need correction.
- Handwriting, Urdu/Arabic content, severe blur, rotated pages, unusual third-party invoice layouts and documents outside the supplied e-Procurement templates are not guaranteed.
- OCR confidence is not a calibrated probability.
- Arithmetic reconciliation does not prove that the source document is genuine or that goods were delivered/inspected.
- All financial output must be reviewed by an authorized organization user before saving or using it in a financial workbook.
