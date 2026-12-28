# Light-header purchase-order OCR support

Date: 2026-12-28. Status: implemented and verified locally; not deployed.

Subsequently deployed on 2026-12-28 after user authorization. See
[Hostinger deployment verification](HOSTINGER_OCR_LIGHT_HEADER_DEPLOYMENT_REPORT.md).

## Reproduction and correction

The supplied one-page PO was a valid raster PDF. Before this change the engine
returned `unknown`, zero rows, and `Unsupported or unrecognized layout; manual
extraction required`. It did not time out. Its pale shaded header and one item
produced only two horizontal bands. The legacy detector required three bands,
while the alternative detector required a dark header.

The engine now detects a pale header using broad pixel coverage, then requires
observed body separators and long vertical rules. The existing column parser,
Decimal calculations and reconciliation are reused. Light-header extraction
requires all ten recognized PO column labels; it does not use positional header
fallback. Strong, observed OCR header alternatives can resolve a weaker spelling
such as `Tex Amount`; original header evidence is retained. Footer label/value
separation accommodates the shorter tax label on these layouts.

Dark-header and legacy paths remain available. HTTP/stdio protocols, timeouts,
authentication, permissions, database schema and posting behavior are unchanged.

## Changed files

- `BuildTrack_OCR_V2_4_FINAL/buildtrack_ocr.py`: detection, shared body-grid helper,
  header evidence and light-header footer handling.
- `BuildTrack_OCR_V2_4_FINAL/test_light_header_po.py`: six permanent tests using
  generated synthetic documents only.
- `BuildTrack_OCR_V2_4_FINAL/README.md`: support and test instructions.
- `docs/reports/OCR_LIGHT_HEADER_PO_IMPLEMENTATION.md`: this record.

Existing unrelated working-tree edits were preserved. The supplied business PDF
was read from its original Downloads location; it was not added as a fixture or
uploaded to production. Disposable investigation outputs are under ignored
`.tmp/ocr-po-investigation/`.

## Supplied PDF verification

SHA-256: `25d5a64646317112ed2d6d2a3f0543b71efb382af2f4075fe10a1ef8157f7811`.

The final local authenticated stdio-worker check completed in **11.281 seconds**:

| Field | Extracted value |
| --- | --- |
| Rows | 1 |
| Quantity | 8 |
| Unit price | 1400.00 |
| Amount exclusive of tax | 11200.00 |
| Tax | 2016.00 |
| Total inclusive of tax | 13216.00 |

PO number was extracted and asserted against the supplied document. All four
financial validations passed. Price, quantity, amount and tax were checked against
their preserved OCR candidates. Printed totals agreed with line calculations.
`manual_review_required: true`, `auto_post_allowed: false`; worker scratch removed
after close. The check ran only the OCR worker, without the application backend
or any database connection.

Review warnings remain for blank terms and uncertain metadata/pack size. Names,
email, dates and all financial output still require human checking. Recognizing
this template does not guarantee arbitrary third-party PO formats.

## Executed verification

Python commands used `BuildTrack_OCR_V2_4_FINAL/.venv/Scripts/python.exe` with
`TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe`,
`OMP_THREAD_LIMIT=1`, and `OPENBLAS_NUM_THREADS=1`.

From the OCR directory:

```powershell
.venv/Scripts/python.exe -m unittest -v test_light_header_po
.venv/Scripts/python.exe -m unittest -v test_light_header_po test_stdio_worker
.venv/Scripts/python.exe test_full_sample_batch_v24.py --output ../.tmp/ocr-light-header-regressions --api-smoke
.venv/Scripts/python.exe test_cross_document_consistency_v24.py --results ../.tmp/ocr-light-header-regressions --output ../.tmp/ocr-light-header-regressions/cross_document_validation.json
```

- Final new-format suite: **6/6 PASS**, 26.444 seconds. Covers single/multiple
  rows, two image scales, exact money with observed evidence, footer totals,
  missing headers, blank/no-body rejection, scanned PDF and authenticated stdio
  output/cleanup.
- Earlier combined run: **12/12 PASS**, 65.445 seconds (five initial new tests
  and all seven existing worker/protocol tests). The sixth new test, stdio
  extraction of the synthetic new-format PDF, passed in the final six-test run.
- Full sample batch: **23/23 PASS**, API smoke **PASS**, no auto-post enabled.
- Cross-document comparisons: **7 pairs / 55 line items PASS**.

From repository root:

```powershell
node --import tsx --test server/tests/ocr-ipc.test.ts server/tests/ocr-transport.test.ts server/tests/ocr-timeout.test.ts
npm run typecheck
npm run build
BuildTrack_OCR_V2_4_FINAL/.venv/Scripts/python.exe .tmp/ocr-po-investigation/verify_supplied.py
git diff --check -- BuildTrack_OCR_V2_4_FINAL
```

- Node OCR tests: **25/25 PASS**, no skips.
- Typecheck: **PASS**, frontend and backend.
- Production build: **PASS**. Existing Zod annotation and bundle-size warnings
  remain; these are not build failures.
- Supplied PDF authenticated stdio verification: **PASS**.
- Diff whitespace check: **PASS** (Git reported Windows line-ending notices).

Initial synthetic test failures exposed scaled-band splitting and footer-gap
handling; these were corrected before the final passes. Assertions were retained.
The full server/database suite and production acceptance were not run for this
Python parser change. No production deployment, restart, configuration change,
database access or business-data write was performed.
