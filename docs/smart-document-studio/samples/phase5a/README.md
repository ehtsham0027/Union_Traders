# Phase 5A review artifacts

Synthetic evidence only. No active installation, customer data or secrets are
included. Phase 5B/6 and deployment remain out of scope.

## Working UI

- [Desktop first page](fixed-first-desktop.png)
- [Desktop continuation page](fixed-continuation-desktop.png)
- [Authoritative server preview](fixed-server-preview.png)
- [390px viewport](fixed-390.png), [768px viewport](fixed-768.png)

The browser test uses real sessions/API, creates an independent v2 draft, uploads
an immutable licensed font, edits Urdu/RTL text, drags/resizes with real mouse events,
checks undo/redo and keyboard moves, changes paper/orientation, defines a typed
condition, saves and renders a real 100-row server PDF. The canvas loads the selected
private font; PDF output remains authoritative.

## PDFs and independent review

- [A4 portrait bill](bills-A4-portrait.pdf)
- [A5 landscape invoice](invoices-A5-landscape.pdf)
- [Letter landscape quotation](quotations-Letter-landscape.pdf)
- [Custom portrait Delivery Challan](delivery-challans-custom-portrait.pdf)
- [100-row PDF](multipage.pdf), [tall-row PDF](tall-row.pdf)
- [Working UI multipage PDF](ui-multipage.pdf)
- [Stamp and signature assets](stamp-signature.pdf)
- [Format matrix](format-matrix.json): all 32 kind/format/orientation cases
- [Independent glyph/extraction report](independent-pdf-inspection.json)
- [Independent raster contact sheet](independent-contact-sheet.png)

Each matrix PDF also has measured bounds, its exact synthetic layout JSON and
independently rendered first/last-page PNGs. PDFium checks actual glyph boundaries;
MuPDF checks glyph IDs and logical Arabic/Urdu/mixed extraction; pypdf verifies
standard ActualText and embedded font objects. The contact sheet and UI screenshots
were directly visually inspected. Reader extraction heuristics vary: raw PDFium text
uses visual RTL order; MuPDF logical extraction is the tested contract.

## Exact commands and results

| Exact command (repository root, PowerShell) | Final result |
| --- | --- |
| `npm test --workspace server` | PASS: 103 tests, 0 failures; includes all Phase 1?4 suites and v2 integration/rendering; 259080.8308 ms |
| `node --import tsx --test server/tests/studio-v2.test.ts` | PASS: 5 tests, 0 failures; 32 multilingual format PDFs plus multipage/tall/image/negative cases; 148052.0292 ms |
| `node --import tsx --test tests/studio-editor-model.test.ts` | PASS: 1 test, 0 failures |
| `$env:STUDIO_REGRESSION_OUTPUT='docs/smart-document-studio/samples/phase5a/phase4-regression'; npm run test:ui` | PASS: full commercial and existing Studio browser acceptance |
| `$env:STUDIO_V2_UI_ONLY='true'; npm run test:ui` | PASS: fixed designer upgrade, typed conditions, embedded font/Urdu, drag/resize, undo/redo, first/continuation, server preview, 390/768/1440px |
| `npm run test:ocr` | PASS: 1 native OCR integration test, 0 failures; 29002.2454 ms |
| `npm run typecheck` | PASS: frontend and backend |
| `npm run build` | PASS: frontend production and backend build; existing Vite >500 kB chunk advisory remains (681.92 kB JS before gzip) |
| `.tmp/pdf-review/Scripts/python.exe server/tests/inspect-studio-v2-pdfs.py docs/smart-document-studio/samples/phase5a` | PASS: 36 PDFs, 16,508 actual glyph boundaries; declared element/page bounds, MuPDF logical RTL extraction, ActualText, embedded fonts and PDFium raster review |
| `git diff --check` | PASS; only existing working-tree CRLF notices |

The final focused browser run waits for the responsive layout to settle before
checking document width. The first immediate check at 390px raced layout transition;
no overflow remained once settled. Assertions still require document width within
one pixel of the viewport. Exact output is in `samples/phase5a/logs` (or `logs` from
this sample directory). Negative-test sanitized API error lines are expected.

Full server and browser tests use isolated generated DBs; no active installation
migration/reset, deployment or destructive down migration occurred. Runtime font
packages are pure JavaScript. There is no production Python dependency. No Phase 5B
or Phase 6 work was implemented.


PowerShell UI environment variables are removed between focused/full runs. Tests
create randomly named isolated databases and temporary private storage, then clean
only those explicit test targets. No destructive down or production CLI was run.

Independent tooling can be recreated with:

```powershell
python -m venv .tmp/pdf-review
.tmp/pdf-review/Scripts/python.exe -m pip install -r server/tests/pdf-review-requirements.txt
.tmp/pdf-review/Scripts/python.exe server/tests/inspect-studio-v2-pdfs.py docs/smart-document-studio/samples/phase5a
```

## Recovery and limits

Read [migration/recovery notes](../../MIGRATION-AND-ROLLBACK.md) before any later
operational work. Startup skips the new additive metadata migration for an existing
installation. Separate authorization is required before applying it there. Explicit
upgrade creates a new draft; publication never changes assignment, and assignment
never rewrites existing documents. Original/latest ready bytes remain immutable.

Static single-face TTF only (four fonts/6 MiB aggregate, 2 MiB each); no font fallback.
Overlaps are conservatively rejected. Paper changes keep coordinates; complex v1
upgrades can need manual repair. There was no deployment, production hosting/printer
check or third-party human linguistic certification. See the complete
[delivery record](../../IMPLEMENTATION-STATUS.md) for all limitations.
