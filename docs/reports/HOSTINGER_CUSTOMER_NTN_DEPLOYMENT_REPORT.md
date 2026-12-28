# Optional customer NTN deployment

Date: 2026-12-28. Target: https://firms.mzpospro.com.

**PASS — implemented, tested and deployed.** Hostinger managed Node 22 build
`01a2bc90-e9f4-7f33-911a-6609db62646d` completed at 12:12:48 UTC / 17:12:48 PKT.

## Change

`src/pages/MasterData.tsx` adds an accessible **NTN (optional)** text field to
customer creation/editing and an NTN column to the customer list. It reuses the
existing optional `taxNumber` API field, state and save/load behavior. The field
has the existing backend limit of 120 characters. Blank/omitted values are valid;
leading zeros and punctuation remain text. The column is explicitly non-sortable
because the existing server sorting contract does not include taxNumber.

No backend, migration, permission, accounting, OCR or document-rendering changes
were required. Existing customer values remain untouched until a user edits them.
The rule is documented in `docs/BUSINESS-RULES.md`.

## Verification

- `npm run build`: exit 0; frontend TypeScript, Vite and backend build passed.
  Existing Vite dependency annotation and bundle-size advisories remained.
- Isolated candidate frontend build: passed and produced identical frontend
  artifacts to the root build. The release was derived from the exact previous
  production package with only MasterData source and rebuilt frontend overlaid.
- `node --import tsx tests/customer-ntn.mts`: final execution exit 0. Real API
  checks passed for omitted NTN, leading zeros, maximum length validation, update,
  listing, unrelated edit preservation and clearing. Real browser checks against
  the compiled frontend and isolated API passed for optional input, save/reload,
  list display, clearing and creation without an NTN.
- Initial browser attempt timed out during Vite dependency scanning, including
  archived releases. A second development-server attempt was interrupted and its
  synthetic database was explicitly verified and removed. The test now uses the
  compiled frontend preview. Its first preview run correctly rejected an origin
  absent from the test API's allowlist; setting the test-only frontend origin to
  its actual preview URL resolved that harness configuration issue. Production
  security controls were not changed. No assertions were weakened.
- Final local test-database inventory was empty for this test's unique prefix.
  All test records were synthetic and isolated from production.
- Deployment completed through Hostinger's supported archive build/restart
  mechanism. All 514 deployed release files matched the manifest.
- Public HTML, JavaScript and CSS returned successfully and their SHA-256 hashes
  matched the package. The served JavaScript contains `NTN (optional)`.
- Public API health passed (`ok`, installed true). Runtime logs show API startup
  and stdio OCR readiness. Two generic API errors occurred during startup, as in
  prior releases; their generic messages do not establish causes. An error-free
  log claim is not made.

No production customer was created or edited for acceptance. Production checks
were read-only; authenticated customer edit behavior was tested locally against
the real API. A new full server suite or production authenticated-browser pass is
not claimed for this two-line frontend change.

## Package and preservation

Release: `artifacts/releases/hostinger-customer-ntn-20261228/Union_Traders_Customer_NTN_2026-12-28.zip`

SHA-256: `71f2a75878884040ac010bd727caca7f421d930e9ef4f3694ce1adbe78e2b066`.
Size: 3,625,585 bytes; files: 514. Upload hash verified on Hostinger.

The previous verified production release is the complete rollback package:
`artifacts/releases/hostinger-login-20261227/Union_Traders_Login_Viewport_Fix_2026-12-27.zip`.
SHA-256: `040a28539e98b9ce2361c86d7c473eec7d8e65bbca58cfe62722210022a1fad5`.
If needed, redeploy it through the same managed mechanism, retaining private
configuration and data. Rollback was not needed.

Production has 55 tables, 15 existing migration records, zero pending migrations
and an unlocked migration state. Before/after normalized native database hashes
were identical:
`df6e2d75d40d3068b0d54d60013e156542283cbb217316b6e2d87c57a5f47d4b`.

The existing uploads directory now contains four durable files. The historical
preflight's assumption that this directory must be absent was replaced with a
read-only file inventory/hash comparison; all four files were unchanged after
deployment. No existing uploads were deleted or replaced. Existing backup
checksums and ZIP integrity passed; historical backup differences were not
treated as proof of current data loss or an instruction to restore old data.

The Hostinger adapter, production environment, APP_ENCRYPTION_KEY, encrypted
database configuration and original thread caps remained unchanged. OCR remains
stdio with `OPENCV_FOR_THREADS_NUM=1`, retaining 90/105-second OCR deadlines. No
manual migrations, new database/site, production record writes or unrelated
working-tree changes were deployed.

Evidence: `artifacts/customer-ntn/` contains test logs, synthetic screenshot,
release metadata, preflight/postflight, build state, public hashes and runtime
summary. The cleanup and documentation changes made earlier are local repository
organization and were excluded from this minimal application release.
