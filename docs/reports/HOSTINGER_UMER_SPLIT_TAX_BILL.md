# Umer Traders split goods and works Bill

User reference implemented in the existing active `umer-v1` Bill format. Boxed Bill/date/customer heading remains, with Detail of Items / Works, Rate, Qty and Amount columns. Gray full-width A. MATERIALS / GOODS and B. SERVICES / WORKS bands divide classified lines; serial numbers restart for each section. Merged Materials Total / Works Total rows show before-tax amounts. The bottom four-column summary shows total before tax, goods GST, works PST, and combined grand total. Signature lines are absent.

Saved amounts and tax rates are authoritative: no tax is recomputed from rounded display rates. Inclusive prices show their before-tax unit rate. Explicit classifications override legacy tax-rate inference, so a manually assigned work at another entered tax rate remains works and its tax is in PST. Mixed rates are identified rather than mislabeled 18/16. Empty sections show zero without inventing a rate. The firm's current minimum writing-row count is distributed between both sections, preserving row-height/margins/paper settings. Long descriptions/sections paginate with repeated table and section headers.

The service reads classifications from the retained record snapshot for saved output and validates their match to the print revision. The existing Umer Invoice and DC formats, A.K. split layout, Four Star format and exact-original/history paths remain unchanged. No settings/data/schema/dependency changes are required.

## Verification

- Typecheck passed, frontend and backend production builds passed. Candidate backend build required the established local TypeScript junction; the rebuilt result passed.
- 13 tests passed: two new Umer tests, five A.K. split-tax regressions, six shared Bill/Invoice/DC regressions. Tests cover reference values, both papers, inclusive amounts, explicit sections, long rows/continuations, validation and unchanged contexts. Reference subtotal 157,000 + GST 27,360 + PST 800 = 185,160.
- Isolated MySQL/API acceptance passed for saved pinned classifications and draft Umer Bill output, absence of signatures, unchanged canonical records, numbering, retained print snapshots, originals and other-firm settings.
- Generated letterpad PDF was visually inspected; twelve configured writing rows and all four summary columns fit one A4 page.

## Package

Isolated overlay of three source files onto the last verified A.K. release, excluding unrelated workspace edits. Frontend assets, OCR adapter, entrypoint and print contract unchanged.
Archive: `artifacts/releases/hostinger-umer-split-tax-20270101/Union_Traders_Umer_Split_Tax_2027-01-01.zip`
SHA256: `5ac796347f929129d9d6da038d4a43163aeffefa40c1745bcb7f0e90a1b61b5f`
567 files. Verified rollback SHA256: `6260b612f32ff61d191f966cd6261ec467650b06dc460852038b92145386079c`.
Evidence: `artifacts/umer-split-tax-deploy/`.

## Live verification

Managed build `01a2d053-7af2-7614-8d41-aad6183def58` is active. All 567 deployed file hashes match. Public assets, health (200), unauthenticated access (401), and live Umer/Four Star PDF generation passed. Umer sample values match the reference; Four Star retains its bordered format. Live Umer remains `umer-v1` on preprinted paper with its existing margins. No signature lines appear. Full SQL digest remains `5d3246258e0e966d3406fdd4e341f0384fb936c40f56ff0e4b2cfd03242c215d`; private/durable configuration and all 15 applied migrations preserved, no pending migration. Production samples used previews without saving a transaction.
