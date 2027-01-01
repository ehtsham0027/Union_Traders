# GST-inclusive prices and separate labor / works

User-requested changes, 1 January 2027 (Asia/Karachi).

## First deployment: GST-inclusive prices

Deployed and publicly verified at https://firms.mzpospro.com using the managed Hostinger archive workflow and SSH inspection on port 65002.

- Live build: `01a2cd85-a96f-7af9-8864-697af798d860`.
- Base: the actual live Customer Commission release, `01a2cd71-608c-7c9f-9792-b24a14e97d4f`.
- Release: `artifacts/releases/hostinger-gst-inclusive-20270101/Union_Traders_GST_Inclusive_2027-01-01.zip`.
- SHA-256: `43d3dec65a7e3dce3fc3687d7ebbbd6da7243cc9e983aaae499da76782f2bf67`.
- Rollback: verified Customer Commission ZIP, SHA-256 `ac7aff05cdeddddc97866c9c1fdc12cdd2b8d25b51b0388567f0241ca3fd2cff`.
- Scoped changes: heading becomes Items, per-line inclusive checkbox, decimal-safe inclusive calculation, persisted inclusive mode. 100 / 1.18 rounds to 84.75 before tax and 15.25 GST; gross remains 100.00.
- Release candidate type checks, compiled build, 11 unit tests, real API/Chrome save/reopen/update/linked documents/PDF preview passed. Initial candidate build lacked its local compiler link and test helper; those fixture dependencies were repaired and checks rerun successfully.
- Preflight/postflight checked 559 release files, 55 tables, 15 applied migrations, zero pending migrations, unlocked migration state, verified backup integrity and prior isolated restore evidence, 18 durable files, private environment and encrypted database configuration.
- Entire SQL dump SHA remained `c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7`; no database changes.
- Public HTML, JavaScript and CSS hashes match the release; checkbox logic is present; health HTTP 200 and unauthenticated business API HTTP 401. Runtime API and OCR stdio readiness observed. Two generic startup API-error log entries occurred, as in previous releases; subsequent health checks passed.

## Labor / Works behavior

The user explicitly requested a separate Labor / Works section with 16% PST and Items with 18% GST. This task-specific instruction establishes the section defaults. Existing entered rates and amounts remain editable. No exemption is inferred from classification.

- Items and Labor / Works share the existing catalogue. Their rows retain a `lineSection` in canonical transaction/document JSON; legacy rows without a section use their saved 16% rate to display under Works, otherwise Items. Stored historical records are not rewritten.
- New item rows default to 18%; new work rows default to 16%. Each section has the matching inclusive-tax checkbox. A manual move control updates the section and its default rate, recalculates tax, and records manual editor evidence.
- Summary shows Items total before tax, GST, Items subtotal including GST; Works total before tax, PST, Works subtotal including PST; combined Grand Total. Server `sectionTotals` aggregate authoritative rounded line amounts. Existing overall subtotal/tax/amount fields retain their meanings for accounting and PDF generation.
- Inclusive amounts use gross divided by 1 + rate/100, with before-tax value rounded half-up to two decimals; tax is the gross remainder. Gross is not taxed twice.
- OCR normalizes supplied `tax_percent`, `tax_rate` or `taxRate`; if absent, it infers a rate from the extracted amount and tax. Standard 16/18 rates are recognized only when exactly one matches the rounded tax. 18% goes to Items and 16% to Works. Other/unknown rates remain in Items for review. Explicit OCR tax amounts and mismatches are retained with override evidence. Manual section changes survive OCR reruns through the existing conflict mechanism.
- Extraction remains review-only; no automatic posting. Original OCR results and review evidence remain retained.
- No migration, dependency, print-contract, template preference, OCR-engine, adapter or private-configuration change.

Evidence and release files are under `artifacts/works-pst-deploy` and `artifacts/releases/hostinger-works-pst-20270101`; permanent tests are in `server/tests/editor-model.test.ts`, `server/tests/workflow-policy.test.ts`, and `tests/works-pst-acceptance.mts`.

## Second deployment: Labor / Works

**DEPLOYED / ACTIVE / VERIFIED** on 1 January 2027, Asia/Karachi.

- Live managed build: `01a2cd8e-14a2-74ed-9619-22fc3c71fe6d`, completed.
- Release: `artifacts/releases/hostinger-works-pst-20270101/Union_Traders_Works_PST_2027-01-01.zip`, 3,714,333 bytes / 563 manifest files.
- SHA-256: `c496fa56ee786d51d7dc40cc60def58f91096f9a8c31fbfc3bfd68eafc7882b9`.
- Rollback is the verified first GST-inclusive release above. Both uploaded archives passed SSH byte-count and SHA checks before activation.
- Isolated release candidate: type checks and production build passed; 13 editor/calculation/PDF unit tests passed; real API + compiled Chrome Works/PST acceptance passed, covering both sections, defaults, inclusive PST, moving/removing rows, save/reopen, linked documents, PDF preview, and actual upload/retry/OCR routing of explicit 18/16 rates plus rounded inferred 16%. OCR extraction created no transaction.
- Broader real-database business regression passed after correcting its stale preview expectation. The old test expected “Assigned on saving” although the already deployed preview route uses the next suggested number; it now checks that suggested number, while retaining before/after numbering and no-write assertions. Two initial runs (workspace and release candidate) failed at that same outdated assertion; the corrected candidate run passed in 54.6 seconds.
- Preflight/predeploy/postflight passed. SQL dump SHA remained `c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7`. Private environment, database configuration, adapter, 18 durable files, all 55 tables and 15 migrations remained preserved. No pending migrations.
- Public HTML/JavaScript/CSS hashes match the release; Works/PST controls and both section subtotal labels are present. Health HTTP 200, unauthorized business API HTTP 401, existing CSP and frame protections retained.
- A read-only SSH check imported the deployed compiled calculation and OCR-normalization services. Synthetic 100-inclusive-GST + 100-exclusive-PST produced Items 84.75 + GST 15.25 = 100.00; Works 100.00 + PST 16.00 = 116.00; combined total 216.00. Recalculation was stable. Explicit 16% OCR normalization passed. No business writes.
- API and OCR stdio readiness observed. The same two generic startup API-error entries occurred before subsequent successful health checks. No production signed-in browser test or full server-suite run is claimed; browser acceptance used isolated synthetic data and the actual release artifacts.
