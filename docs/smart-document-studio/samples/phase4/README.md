# Phase 4 working Studio evidence

All screenshots and files are from generated synthetic test databases. They show
the actual React application and real authenticated Express/MySQL/PDFKit paths.
No production customer data, provider credentials, private PO or active installation
backup is included. Dates use the browser test timezone Australia/Brisbane.

| Evidence | File |
| --- | --- |
| Three-region visual editor | [Desktop](editor-desktop.png) |
| Responsive editor | [390px](editor-390.png), [768px](editor-768.png), [1440px](editor-1440.png) |
| Safe local draft retention on conflict | [Conflict](draft-conflict.png) |
| Template library and explicit assignment | [Library](template-library.png) |
| Real publication review | [Publication](publication-review.png) |
| Authoritative multipage preview / zoom | [Preview](server-pdf-preview.png), [server PDF](editor-multipage.pdf) |
| Credential-free AI repair workflow | [Repair screen](ai-repair.png) |
| Official self-contained prompt | [Synthetic prompt](synthetic-ai-prompt.txt) |
| Sanitized repair prompt | [Repair prompt](synthetic-repair-prompt.txt) |
| Independent import / real library export | [Import JSON](synthetic-import.json), [export JSON](synthetic-export.json) |
| Original/latest/exact revision history | [History](print-history.png) |
| Explicit comparison and reapplication confirmation | [Reapplication](reapplication-review.png), [proposed server PDF](reapplication-proposed.pdf) |
| Explicit baseline warning / confirmation | [Baseline](baseline-review.png), [proposed server PDF](baseline-proposed.pdf) |

`tests/studio-ui-acceptance.mts` creates these artifacts during the existing
`npm run test:ui` harness. Backend tests independently cover per-document batch
baseline/reapplication recovery, token/expiry/source conflicts, idempotency,
permissions and backup/restore. Screenshots are evidence of the executed paths,
not a substitute for those assertions. The native PDF plugin paints asynchronously;
screenshot capture alone does not certify every page. Actual PDFs are saved for
independent inspection; Phase3's full renderer/geometry suite remains in regression.

See [test matrix](../../TEST-MATRIX.md), [implementation report](../../IMPLEMENTATION-STATUS.md)
and [user guide](../../USER-GUIDE.md). No Phase5A/5B/6 acceptance is claimed here.

Independent PDFium inspection: all3 saved PDFs pass glyph/page bounds and nonblank
raster checks; the4-page preview includes every one of100 numbered rows. See
[pdf-inspection.json](pdf-inspection.json), [preview raster](editor-multipage-page-1.png),
[reapplication raster](reapplication-proposed-page-1.png) and
[baseline raster](baseline-proposed-page-1.png).

Re-run the independent PDF inspection after browser acceptance:

```powershell
& 'BuildTrack_OCR_V2_4_FINAL/.venv/Scripts/python.exe' server/tests/inspect-studio-ui-pdfs.py docs/smart-document-studio/samples/phase4
```
