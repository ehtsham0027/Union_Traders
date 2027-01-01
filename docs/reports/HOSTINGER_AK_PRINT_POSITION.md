# A.K. Associates physical print positioning and signature/stamp space

User supplied a printed A.K. letterhead Bill and requested a centered table, Bill/reference number and date at the two sides, and bottom space for signature and stamp. Scope is the active A.K. sectioned Bill; other firms and A.K. Invoice retain their layouts.

The Bill now explicitly centers its full content width on physical A4: the average of configured left/right margins becomes both side margins, retaining the configured total width. At the current 15/15 mm settings the PDF was already mathematically centered; this prevents future asymmetric margin settings from shifting it. It cannot automatically calibrate printer scaling, paper feed or non-A4 driver settings. Bill number aligns to the left table edge and date to its right edge on a shared vertically centered row. Amounts remain centered and descriptions left/middle aligned.

A.K.'s Seller/Buyer heading block is slightly more compact (same font size, tighter leading/padding), and unnecessary vertical gaps after totals are removed to make room while retaining the configured bordered writing-row count and height. The final page provides a 150-point-wide signature line plus a 150 x 43-point stamp box, with 64 points reserved above the existing footer. Larger content starts a continuation page if the reserved area does not fit; no data/rows are discarded or reduced. No Received by / Authorized by fields are restored. Signature/Stamp appear once, after totals and remarks.

Only the renderer is overlaid on the verified live archive. No data, numbering, template settings, migrations/dependencies or retained original-history PDFs are changed. Existing top/bottom letterhead reservations are respected.

Evidence: artifacts/ak-print-position-deploy/. Validation and live details follow after verification.


Backend typecheck/build and 23 PDF regression tests passed. The photographed-style synthetic Bill fits one A4 page with ten configured 6-mm writing rows, unchanged exact amount 3,200 + 576 = 3,776, one signature line and stamp box. Coordinate proof verifies every full-width rectangle centered on A4 even with asymmetric test margins, metadata at opposite edges, and signature/stamp after total/words. Multi-page Bill has exactly one final signature/stamp area; A.K. Invoice and other firms do not gain them. Sample visually inspected.

Package SHA256 `e4f5bc0f896f3d53838d2cc33191c7e8f6dfba6864dbef2055edd2df0c2b1063`; verified rollback `bf5ff351cfbc2913c6b616fb00e42d65313c907519f5a4bb56f2b0436fc04b7d`. 567 files; only renderer source/runtime/map changed. Predeploy schema/private/durable state matches initial baseline; SQL digest `01f9489386b34018f6b3abd53716474b42e894a2330ea9e3c59911152fddb199`.


Live build `01a2d0c0-e626-71df-8fff-e372fc8448d7` completed and all 567 deployed file hashes match. Public assets/health/authentication passed. Live synthetic Bill/Invoice previews generated for all three firms; downloaded A.K. Bill passes A4 table centering, left number/right date, one-page layout, signature/stamp after totals, and actual stamp-box dimensions. Invoice/other firms contain no added signature/stamp. Existing 10-row/6-mm A.K. settings and 65/25/15/15-mm letterpad margins retained. Full SQL digest and private/durable inventory unchanged; 15 migrations applied, none pending. Synthetic previews created no production records.
