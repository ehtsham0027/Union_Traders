# Firm NTN and GST identifiers

Date: 2026-12-28. Implemented and verified locally. Not deployed; the letter-pad
feature from the preceding task also remains pending production deployment.

## Behavior

Each firm has separate **NTN No.** and **GST No.** inputs, list columns and readable
detail labels. Existing NTN uses its original `taxNumber` key; GST uses the new
`gstNumber` property in the existing JSON directory record. Both are text, preserve
leading zeros, accept up to 120 characters and may be blank so existing firms can
be edited without fabricating registration numbers. Omitted PATCH fields remain
unchanged; an empty string clears the selected identifier. No database migration,
master-data rewrite, uniqueness rule or new tax formula was introduced.

New standard PDFs include labelled NTN/GST registration details when GST is
supplied. The prior header path is unchanged for contexts without GST. Existing
saved originals and revisions retain their captured registrations and bytes.
Physical letter-pad output omits both identifiers with the firm header.

The optional `firm.gstNumber` print-context property has no default; parsing an
older snapshot does not add the property or change its hash. New GST-bearing
contexts capture the value, so later directory changes cannot alter their
registration details. Studio exposes `firm.gstNumber` alongside the existing
`firm.taxNumber` binding. Custom templates must explicitly place the binding;
published custom layouts were not edited or reassigned automatically.

## Changed application files

- `src/pages/MasterData.tsx`: fields, load/reset/save, columns and detail labels.
- `src/business.ts`: optional GST property in the frontend record type.
- `server/src/routes/business.routes.ts`: optional bounded GST input validation.
- `server/src/shared/document-studio/print-contract.ts`: optional captured GST.
- `server/src/shared/document-studio/field-registry.ts`: public nullable GST binding.
- `server/src/services/print-context.service.ts`: capture GST only when supplied.
- `server/src/services/pdf.service.ts`: labelled registration line for GST-bearing
  firm contexts; unchanged legacy header path otherwise.

Permanent acceptance: `tests/firm-tax.mts`. Documentation: `docs/API.md` and
`docs/BUSINESS-RULES.md`.

## Executed verification

- `npm run build`: **exit 0**. Includes frontend TypeScript, Vite production build
  and backend TypeScript compilation. Existing annotation/chunk-size advisories
  remain; they did not fail the build.
- `node --import tsx tests/firm-tax.mts`: **exit 0**. Uses a generated isolated
  database and the compiled frontend with the real API. Covers legacy NTN
  preservation, separate values across firms, omitted fields, leading zeros,
  length/type validation, form save/reload, list/details, new-form reset, GST
  clearing without losing NTN, new PDF labels and exact financial values,
  unchanged old PDF bytes, pinned GST after directory changes, old-context
  compatibility, Studio binding validation and letter-pad omission. The isolated
  database and private directory are removed in cleanup.
- `node --import tsx --test --test-concurrency=1 server/tests/document-studio.test.ts server/tests/letterpad.test.ts server/tests/print-preservation.test.ts`:
  **40 passed, 0 failed, 0 skipped**, 205,318.0512 ms. Verifies shared contract and
  canonicalization compatibility, letter-pad geometry/precision, built-in and
  custom print preservation, authorization, concurrency, corruption handling and
  isolated recovery. Generic API error messages from deliberate negative probes
  are expected; their assertions passed.
- Standard synthetic PDF rendered to PNG and visually inspected with both
  registration labels visible. Evidence: `artifacts/firm-tax/`.
- Scoped `git diff --check`: passed.

A new full application-wide server run or production acceptance is not claimed.
No production services, settings, firm records, encryption keys or database were
accessed or modified during this task. Customer NTN behavior remains unchanged.

## Deployment compatibility

This reader supports older snapshots unchanged. Older application releases with
the previous strict print schema cannot parse newly captured GST-bearing
contexts. Any future deployment/rollback package must retain the GST-aware
context reader once such documents have been created; a blind code rollback to
the old strict reader is insufficient. Existing stored original PDF bytes remain
preserved. This task did not deploy or create production GST-bearing documents.
