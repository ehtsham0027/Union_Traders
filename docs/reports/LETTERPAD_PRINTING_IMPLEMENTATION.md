# Physical letter-pad printing

Date: 2026-12-28. Implemented locally; production has not been deployed or changed
for this feature.

Subsequently deployed after authorization on 2026-12-28. See
[Hostinger deployment verification](HOSTINGER_LETTERPAD_DEPLOYMENT_REPORT.md).

## Behavior

Settings → Document templates → choose firm → select printing paper separately
for Bill, Invoice, Delivery Challan or Quotation:

- **Plain paper — full firm design**: default; uses the document's retained layout.
- **Preprinted letter pad — details only**: A4 portrait body output without firm
  name/logo/contact branding, artwork/background or template header/footer text.

Reserved blank space is configurable in millimetres on every page. Defaults:
top 40, bottom 25, left/right 15. Bounds: top 15–65, bottom 10–50, left/right 10–30.
Use printer actual size/100% and align these values to the real paper.

The mode applies to regular latest preview/print/download. Original and exact
print-history requests deliberately retain their original designed PDF. Switching
back to full design returns the same preserved bytes. No stored revision,
assignment, original PDF or historical context is rewritten. The output carries
`X-Print-Preservation: letterpad-copy` instead of claiming it is a preserved PDF.

The body prints document number/date, customer, applicable PO, items, saved tax
and totals, remarks and supported signature labels. Authoritative DECIMAL strings
are formatted with Decimal.js, with no financial recomputation or conversion to
floating-point Number. Saved Delivery Challan price/tax/total restrictions remain
enforced. Existing module, firm, print/export and active-user authorization occurs
before resolving the paper preference or rendering output.

No schema migration, dependency, uploaded letter-pad image or external service is
needed. Existing full-layout rendering and retained-artifact materialization are
unchanged. The new body renderer uses the existing bounded PDF worker, queue,
memory, time, character, byte and page budgets. Descriptions/notes wrap and flow;
table headers repeat after page breaks. Premeasured lines are drawn without
PDFKit's second automatic wrapping pass, preventing spill into reserved margins.

## Files

- `src/components/PrintPaperControls.tsx`: selector and accessible margin inputs.
- `src/pages/Settings.tsx`: per-document integration.
- `server/src/shared/letterpad.ts`: shared server margin validation.
- `server/src/routes/settings.routes.ts`: validated paper preference persistence.
- `server/src/services/letterpad-print.service.ts`: authorized-call preference
  lookup and dispatch into the existing worker.
- `server/src/services/letterpad-pdf.service.ts`: asset-free body renderer.
- `server/src/services/document-print.service.ts`: latest-copy and draft-preview
  selection; explicit original/revision output stays preserved.
- `server/src/services/studio-render-worker.ts`: bounded letter-pad task.
- `server/tests/letterpad.test.ts`: permanent layout/precision/policy regressions.
- `tests/letterpad-acceptance.mts`: real isolated API and compiled-frontend browser
  acceptance.
- `docs/BUSINESS-RULES.md`: paper-output semantics.

## Verification

- `npm run typecheck`: exit 0.
- `npm run build`: exit 0, including frontend and backend TypeScript. Rebuilt after
  the empty-margin input display guard. Existing dependency annotation and large
  bundle advisories remain.
- `node --import tsx --test --test-concurrency=1 server/tests/letterpad.test.ts server/tests/print-preservation.test.ts`:
  **20 passed, 0 failed, 0 skipped**, 148,208.9499 ms. Includes full existing
  print-preservation tests: publication, original/revision inheritance, custom
  assignments, concurrency, corrupt/missing PDFs, authorization and recovery.
- New PDF assertions verify portrait dimensions, exact large monetary values,
  every text origin/width within selected blank margins across multiple pages,
  repeated table headings, missing branding, unchanged input contexts and hidden
  Delivery Challan finances. Invalid margins fail closed. An initial fixture
  exceeded the existing maximum money contract and was corrected to a valid
  near-limit value; the contract was not weakened. Layout assertions also caught
  PDFKit double wrapping, which was fixed before the passing run.
- `node --import tsx tests/letterpad-acceptance.mts`: real API/browser acceptance
  passed against the compiled frontend in a newly generated isolated database.
  Covers paper settings/margins, exact amounts, previews, unauthorized firm and
  settings writes, unchanged original/exact history, browser save/reload and
  switching back to byte-identical full design. The final rerun also passed the
  Invoice path and empty-margin input display checks. Expected negative access
  probes emit generic API error logs; the asserted responses were HTTP 403.
- Actual body PDF was rendered to PNG and visually inspected. Synthetic evidence:
  `artifacts/letterpad/` (PDFs, screenshot, build and regression/acceptance logs).

## Limits and deployment

No full application-wide server suite is claimed; the focused renderer tests,
existing print-preservation suite, isolated API/browser acceptance, typecheck and
build were executed. No production records, configurations or services were
accessed or modified for implementation/testing. Deployment remains pending.

The output is a standard details-only representation, not the original custom
artwork with selected pixels removed. Decorative custom fields, stamps and
backgrounds are not reproduced; preserved original/revision PDFs retain them.
Built-in supported Latin fonts/text are used; unsupported glyphs fail rather
than silently disappearing. Physical printer offsets/scaling require calibration
with the actual letter pad. No local firm templates were installed on the server
as part of this feature.
