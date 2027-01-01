# A.K. Associates split-tax Bill and GST-only Invoice

Authorized scope: implement the approved existing-service Bill/Invoice design for M/S A.K. Associates, and remove Received by / Authorized by. No new rendering dependency or migration.

## Behavior

- New `ak-sections-v1` output preference: Bill has separate Items / Goods and Labor / Works tables, each with net amount, GST or PST, and subtotal; one combined Grand Total Payable and dynamic amount in words. Signature labels are omitted.
- Invoice projects the goods portion only, with the linked Bill number and its existing GST-summary columns. A works-only bill yields a zero-value GST Invoice with an explicit no-GST-items message.
- Explicit section classifications take precedence; legacy missing sections infer 16% as works. Inclusive unit rates display before tax while authoritative tax and line totals remain unchanged.
- Saved output obtains section/inclusive metadata from the pinned record revision and checks alignment with its retained print context. Drafts use reviewed normalized rows. Canonical transaction and linked record balances remain unchanged: the Invoice projection is a print presentation, not another financial charge.
- Only A.K. Bill and Invoice layout keys are activated. Existing paper preferences, margins, DC configuration and all other firms are preserved. Original and explicitly selected history copies retain their historical appearance.

## Verification

- Isolated release candidate over the previous verified release excludes unrelated workspace edits.
- Typecheck and frontend/backend production builds passed.
- Five split-tax tests passed: both paper modes, exact sums, input immutability, explicit section override, inclusive unit rate, works-only Invoice, inconsistent-input rejection, multipage bounds/continuation, dynamic words and absence of signatures. Eight existing reference/commercial regressions passed.
- Isolated MySQL/API acceptance passed for saved pinned classifications, draft previews, canonical data/numbering/print history preservation and unchanged other-firm settings.
- Plain Bill and Invoice PDFs were rendered and visually inspected.

## Release

Archive: `artifacts/releases/hostinger-ak-split-tax-20270101/Union_Traders_AK_Split_Tax_2027-01-01.zip`
SHA256: `6260b612f32ff61d191f966cd6261ec467650b06dc460852038b92145386079c`
567 files. OCR adapter, print contract and Hostinger entry unchanged.
Rollback archive: previous verified section-tax/dropdown release, SHA256 `2b64e73a034d939a9c31185444252c19ce4b3095aa098be5be3f6ee12e065420`.

Deployment evidence is stored under `artifacts/ak-split-tax-deploy/`. Managed build `01a2d040-6d2a-7ea3-babd-492144f06729` completed and is active. Public HTML/JS/CSS hashes match the package, API health is 200 and unauthenticated business access is 401.

Before activation, all 567 deployed files matched and the full SQL digest was unchanged (`3e9bf76c5261a1de7a465c9c1f43d86bda4f75a5866e46c2127ab51b1583591c`). Activation changed only the A.K. settings row and added one settings audit event (359 to 360). All other 53 tables, private environment/database configuration and 18 durable files were preserved. All 15 migrations remain applied, with none pending.

Live deployed-service synthetic previews passed for both A.K. documents using its preserved preprinted paper preferences: split GST/PST Bill, GST-only Invoice and no signature labels. No synthetic transaction was saved to production. Final SQL digest after authorized settings/audit changes is `5d3246258e0e966d3406fdd4e341f0384fb936c40f56ff0e4b2cfd03242c215d`. The private operator retains a two-key settings rollback in addition to the verified previous-code archive.
