# Bill-wide inclusive-tax checkbox in column headers

1 January 2027, Asia/Karachi. User-requested refinement to the GST/PST editor.

- Removed per-row inclusive-tax checkboxes and their visible text.
- Added a compact checkbox beside the tax-rate column heading in each section. The native hover tooltip and accessible name are ?Price includes GST? or ?Price includes PST?. Both controls represent the same bill-wide setting and synchronize immediately.
- Switching either control applies the selected tax mode to every existing line across Items and Labor / Works, recalculates each line at its own rate, clears prior tax overrides, and records manual review evidence.
- The optional document JSON field `pricesIncludeTax` persists the selection when saving/reopening and when all lines are removed. Newly added rows and OCR rows inherit it. Server validation accepts only a boolean; existing per-line decimal calculation and canonical financial storage remain authoritative.
- Previously saved mixed-mode bills retain their amounts and show an indeterminate checkbox until the user explicitly chooses a bill-wide mode. Existing all-inclusive bills display checked. Historical records are not rewritten by deployment.
- No migration, dependency, private configuration, OCR-engine, template preference, document-print contract or adapter change.

Permanent validation: expanded `server/tests/editor-model.test.ts` plus `tests/bill-tax-toggle-acceptance.mts`. Existing GST and Works/PST browser fixtures were updated for the shared header controls.

The candidate is built on the verified live Works/PST release, build `01a2cd8e-14a2-74ed-9619-22fc3c71fe6d`. Deployment evidence and rollback metadata are under `artifacts/bill-tax-toggle-deploy`.

## Deployment and checks

**DEPLOYED / ACTIVE / VERIFIED** at https://firms.mzpospro.com on 1 January 2027, Asia/Karachi.

- Managed build `01a2cd94-1ac1-7c7e-bc64-a348d7e9ec99`, completed.
- Release: `artifacts/releases/hostinger-bill-tax-toggle-20270101/Union_Traders_Bill_Tax_Toggle_2027-01-01.zip`; SHA-256 `fca497e891a4475f4da0a880d240617e641da0cef7a3c3da1d8e04bbab2690b0`; 3,714,919 bytes, 563 manifest files.
- Rollback: verified Works/PST ZIP, SHA-256 `c496fa56ee786d51d7dc40cc60def58f91096f9a8c31fbfc3bfd68eafc7882b9`. Both uploaded archives passed SSH integrity checks before activation.
- Release candidate type checks, production build, and 14 editor/calculation/PDF unit tests passed. The first local type check identified a missing review-map type annotation, fixed before the passing checks; no production effect.
- Real API + compiled Chrome acceptance passed for native tooltip title, header-only checkboxes, synchronized GST/PST controls, changing all existing rows, new rows, retaining the mode after removing every row, exact 585/165 examples, saving through the UI, linked documents, reopening, and OCR additions under the selected bill mode. No OCR auto-post. The updated Works/PST browser regression also passed, including legacy mixed bills and PDF preview. Screenshots were visually inspected.
- Production preflight/predeploy/postflight passed: 563 files match; all 55 tables, 15 applied migrations and 18 durable files preserved; no pending migration. Entire SQL dump SHA remained `c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7`. Private configuration, encrypted DB config and adapter remained intact.
- Public HTML/JS/CSS hashes match the release; the header toggle and bill-wide mode are present and the old per-row checkbox class is absent. Health HTTP 200; unauthenticated business API HTTP 401; CSP/frame protections retained.
- Read-only deployed-service verification confirmed boolean mode validation and synthetic inclusive subtotals 750.00 Items + 116.00 Works = 866.00, without business writes.
- API/OCR stdio readiness observed. Two generic startup API-error entries matched the previous releases; subsequent health checks passed. No production signed-in browser test or full server-suite run is claimed.
