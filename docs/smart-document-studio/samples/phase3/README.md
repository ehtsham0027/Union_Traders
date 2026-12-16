# Phase 3 synthetic PDF evidence

These files contain synthetic fixtures only. They are stress/verification layouts,
not proposed customer stationery. Production PDFKit workers generated the PDFs;
the existing OCR Python test environment supplied independent PDFium inspection.
The application does not require Python for PDF generation.

| Kind | Short | Long-description stress fixture |
| --- | --- | --- |
| Bill | [1 page](bills-custom-short.pdf) | [64 pages](bills-custom-multipage.pdf) |
| Invoice | [1 page](invoices-custom-short.pdf) | [64 pages](invoices-custom-multipage.pdf) |
| Quotation | [1 page](quotations-custom-short.pdf) | [64 pages](quotations-custom-multipage.pdf) |
| Delivery challan | [1 page](delivery-challans-custom-short.pdf) | [28 pages](delivery-challans-custom-multipage.pdf) |

Every stress fixture contains all100 numbered rows. PDFium checks every page and
non-whitespace glyph for clipping, verifies row completeness, and rasterizes the
first, middle and last pages. Custom fixtures pass these checks. JSON bounds files
also expose the renderer's measured display list; tests check text non-overlap.

Built-in preservation evidence compares pixel-identical original/preserved pairs:

- [Standard original](standard-baseline-original.pdf) / [preserved](standard-baseline-preserved.pdf).
- [Compact original](compact-baseline-original.pdf) / [preserved](compact-baseline-preserved.pdf).
- [Letterhead original](letterhead-baseline-original.pdf) / [preserved](letterhead-baseline-preserved.pdf).

**Existing defect:** the letterhead style places some totals/notes beyond the right
page edge. Original and preserved files reproduce identical pixels and clipping
coordinates; the original renderer was not modified. These samples establish
preservation parity, not a clean-layout certification for that existing style.

See [visual-validation.json](visual-validation.json) for all14 PDFs, page counts,
raster ink bounds, clipping coordinates and the three parity results. Selected PNGs
are saved alongside each PDF. Full command results, earlier failures and remaining
host/UI release gates are in [TEST-MATRIX.md](../../TEST-MATRIX.md).

Regenerate the custom fixtures with `STUDIO_SAMPLE_OUTPUT` pointing to this folder
and `node --import tsx --test server/tests/studio-renderer.test.ts`. Built-in pairs
are emitted by `server/tests/print-preservation.test.ts` under the same environment
variable using isolated synthetic databases. Inspect with:

```powershell
& 'BuildTrack_OCR_V2_4_FINAL/.venv/Scripts/python.exe' server/tests/inspect-studio-pdfs.py docs/smart-document-studio/samples/phase3
```
