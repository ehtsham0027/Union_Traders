# Document-number PDF filenames ? 2026-12-30

Status: deployed and verified on firms.mzpospro.com. Managed Node 22 build `01a2c5e3-8d67-71c6-8980-dc2c211d137f` completed 2026-12-30T07:39:38Z.

## Correction

Normal PDF routes previously used internal record IDs in Content-Disposition; frontend download code also forced internal IDs and historical exports used snapshot IDs. Both layers now use the number in the authorized rendered document context. Original/exact-revision files use that revision's printed number, even after a document-number edit. Combined PDFs join the selected printed numbers with double underscores.

A pure shared helper sanitizes filesystem-invalid characters without changing document numbers, preserves Unicode through UTF-8 filename headers, handles reserved Windows names, controls/bidi, unpaired surrogates, bounded length and malformed encoded headers. Filenames end in .pdf.

Saved-document iframe and print windows use authenticated same-origin server URLs so native saved-PDF viewers receive the filename header. The existing pending-PDF polling and current authorization remain in force. Editor preview POST responses include the actual tentative/rendered filename; a download control in the preview header names the unsaved PDF correctly. Historical exports and the application PDF viewer also use the server filename. No document numbers are reserved or changed by these output operations.

## Changed files

- server/src/shared/pdf-filename.ts
- server/src/services/document-print.service.ts
- server/src/routes/transaction-workspace.routes.ts
- server/src/routes/document-studio.routes.ts
- src/business.ts
- src/components/DocumentPreview.tsx
- src/pages/DocumentEditor.tsx
- src/studio/PrintHistory.tsx
- src/studio/PdfViewer.tsx
- server/tests/pdf-filename.test.ts
- tests/pdf-filename-acceptance.mts

## Executed checks

- `node --import tsx --test server/tests/pdf-filename.test.ts`: 1 passed, 0 failed (table-driven cases).
- `node --import tsx tests/pdf-filename-acceptance.mts`: passed against isolated generated databases. Checked Bill/Invoice/DC, attachment/inline headers, unsaved previews, Studio exports, original/history filename after rename, original bytes, combined names and denied-firm access without disclosure.
- Actual Chrome application helper download: suggested filename BILL-2026-0040.pdf. Compiled release editor preview download: same expected filename, matching the PDF. Candidate acceptance rerun passed both browser checks.
- Initial browser harness navigation to the whole development app timed out while Vite scanned other artifact releases. The download-helper harness was isolated to a small explicit entry and ignored artifacts; the actual editor check uses the compiled candidate frontend. No timeout was increased or assertion removed to obtain a browser pass.
- `node --import tsx --test server/tests/pdf-filename.test.ts server/tests/print-preservation.test.ts server/tests/letterpad.test.ts`: 21 passed, 0 failed; 117,542 ms. Includes immutable originals, pinned history, edits, authorization, corruption/recovery, concurrency, receipt-independent commercial capture and letter-pad rendering.
- Candidate `npm run typecheck` and `npm run build`: exit 0; existing annotation/chunk warnings only.
- Candidate `node --import tsx tests/pdf-preview-policy.mts`: passed; permitted blob PDF frames and other security restrictions preserved.

## Deployment and preservation

Release `artifacts/releases/hostinger-document-filenames-20261230/Union_Traders_Document_Filenames_2026-12-30.zip`; SHA-256 `445fd4775641fe11313a9a63a0e6419dd174dca8a38048e25772b4829224871e`. Rollback `artifacts/releases/hostinger-preview-toolbar-20261228/Union_Traders_Preview_Toolbar_2026-12-28.zip`; SHA-256 `23d90a47d87ace5525a6aad4a162748aea64b81fc20572b1a32cfd0e95a01e2b`. Both uploaded packages remotely hash-verified before managed deployment; no rollback required.

The candidate was built from the exact prior live ZIP with only scoped files overlaid. Unrelated local firm GST and template-builder changes were excluded. Existing A.K. tax-rate template assignments remain in the unchanged database.

Pre/post checks: exact previous 527-file and new 531-file manifests; backup checksums/ZIP and prior isolated restore proof passed. All 55 table contents, migration rows (15 applied, zero pending), database SQL hash, 10 durable files, private configuration and Hostinger adapter are unchanged. OCR remains stdio; no configuration edit or manual migration/restart. Public index and hashed JS/CSS return 200 and match the release; health ok/installed; unauthenticated business API remains 401. Runtime shows API listening and stdio ready, with two generic startup API error entries/two startup sequences as in earlier deployments; logs are not claimed error-free.

## Limits

No authenticated production browser session was available. Actual compiled UI and APIs were tested with isolated generated data; live source manifests, public assets, health and preservation were checked. Full server suite was not run. In unsaved editor previews, use the application header's download button; browser-specific Save As controls inside a blob viewer can still choose their own blob-based name. Filenames containing slashes or other filesystem-invalid characters use hyphens. Historical saved PDFs retain their original bytes and printed numbers.

Evidence: artifacts/document-filenames/.
