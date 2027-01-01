# Printed document cell alignment

User requested all firms use centered/middle-aligned numeric values, left/middle-aligned text, and centered/middle-aligned Bill number/date fields. The existing commercial PDF renderer now uses a shared cell-text block positioner for tables, wrapped content, boxed metadata, customer text and total cells. Quantities, rates, percentages and monetary amounts center horizontally; labels/descriptions align left. Bill/Invoice linked references are centered. Bill/title/date header geometry is retained. Document titles retain their title alignment; section labels align left.

A.K., Umer and Four Star active layouts use the same rule, including Bill and Invoice grids and DC item cells. Each cell vertically centers its complete wrapped block, so a short number remains in the middle beside a longer description. Header metadata fields center in their own columns. Grand-total amounts center in their assigned amount area. Total labels remain left aligned. No numbers are recalculated or rewritten.

Only the PDF renderer and compiled implementation/map are packaged over the last verified release; settings, frontend, business data, print contract and original/exact-history artifacts remain unchanged. No dependencies/migrations. Uses managed Hostinger deployment with verified rollback.

Verification includes generated samples for all three firms' Bills and Invoices, exact totals, unchanged contexts and wrapped descriptions. A separate PDF-coordinate check verifies centers/left edges of numeric, metadata and text cells and their vertical middle positions. During regression checks a test-only PDF text extractor was found to strip a valid terminal compressed CR byte as part of the PDF line ending; the helper now retries decompression with that CR restored. The PDF itself parsed/rendered correctly using PyMuPDF. No runtime workaround was needed.

Evidence: artifacts/document-alignment-deploy/. Final test/deployment results follow after verification.


Backend typecheck/build and all 22 final PDF tests passed. Coordinate checks passed across six synthetic Bill/Invoice PDFs, including long description rows, centered amounts/quantities/tax rates, centered boxed metadata, left-aligned customer/description/total labels and vertical middle positioning. The helper's font-size offset was validated against extracted text bounds, not just visual appearance. Archive SHA256 `bf5ff351cfbc2913c6b616fb00e42d65313c907519f5a4bb56f2b0436fc04b7d`; verified rollback `35bf48d37ebb68be300b235debc17b7a86c95a0d33a12a55940f4e722c6a0da5`; 567 files. Frontend and all other runtime files match the previous verified release.


Live build `01a2d09b-5a45-7feb-9f29-fcf4f7d92631` completed; all 567 deployed file hashes and public assets match. Health 200, unauthenticated API 401. Actual deployed-service synthetic Bill and Invoice PDFs generated for all three firms, preserving layouts/paper preferences/filenames. Downloaded PDFs passed numeric and boxed metadata center/middle coordinate checks, and selected textual labels passed left/middle checks; a seller's telephone number is treated as contact text rather than a numeric table value. Live sample visually inspected.

Full SQL digest remains `facd15e4f4691415ea043b9c6dcab1185d0c8ad7a228c723317cccb9644ee17b`. Private/durable inventory preserved, all 15 migrations applied and none pending. Synthetic previews created no production transactions.
