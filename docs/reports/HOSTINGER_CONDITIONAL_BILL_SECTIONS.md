# Conditional Bill sections and configured writing rows

User requested absent goods/works sections and associated totals omitted, with bordered blank writing rows following settings, for all three firms. Changes are confined to the existing commercial PDF renderer used by active A.K., Umer and Four Star Bill layouts.

- Populated section list is determined by actual saved line classifications, not financial amount. Zero-price lines remain visible. Missing sections print neither title/table/placeholder nor their subtotal/tax/summary rows.
- A.K. retains present-section net/tax/subtotal and combined Grand Total Payable/amount in words. Umer dynamically uses three summary columns for a single present section or four for both. Four Star dynamically includes only present section value/tax pairs, then Grand Total.
- The configured minimum row count applies to the whole Bill, not separately to both tables. Blank slots equal max(0, configured minimum minus actual line count); they are shared evenly across present sections, with the first getting an odd remainder. A single section receives every blank slot. Actual rows above the minimum are never padded. Each blank slot has the configured height and fully bordered cells, without invented serial/quantity/price/tax values.
- Configured writing-row count/height and paper margins remain authoritative. When the requested geometry exceeds one page, existing pagination repeats headers and continues sections rather than shrinking rows or dropping data. Missing tables are never added to fill space.
- Invoice/DC formats, canonical amounts, pinned metadata, original/history PDFs, filenames, preview downloader and quantity controls are retained. No settings, dependencies, schema or migrations change.

## Verification

18 PDF tests passed, including goods-only/works-only/mixed/zero-price entries for all firms on both paper modes, exact totals, immutable input, structural rectangle counts (each additional writing row has five borders), shared count under uneven line distribution, existing inclusive/explicit-section behavior, long pagination and Invoice/DC regressions. Backend typecheck and production build passed. Visual samples inspected; tall configured layouts correctly paginate.

Evidence: artifacts/conditional-bill-sections-deploy/. Live release details will be recorded after verification.


Isolated MySQL/API acceptance passed across all three active-layout configurations: goods-only, works-only and mixed saved Bills and draft previews, unchanged canonical records/numbering/print snapshots and identical original PDFs. Release overlays only one source file and its compiled implementation/map onto the last verified release; frontend assets and all other runtime files are unchanged. Archive SHA256 `45ce35b53ee3530f8ae2b7a6cd11697ff15ee609f1e4eb3ed766080b3ea4c988`, verified rollback `0ef3297a85648db1044e9692b981d38afc3ee4993d5f61d2d38732121d10a89a`, 567 files.


## Live result

Managed build `01a2d080-8c5f-7cf9-8980-944ffc6e2adb` is active. All 567 deployed file hashes match, public assets/health/authentication checks passed. Deployed-service synthetic previews passed all nine goods-only/works-only/mixed variants for A.K., Umer and Four Star, including exact money, absent tax sections, no placeholders, preserved firm-number filenames and paper preferences. Downloaded PDFs passed structural border counts at each actual configured row height and minimum count and text-bounds checks on every page. Live settings: A.K. 10 rows / 6 mm; Umer 12 / 7 mm; Four Star 10 / 8 mm. Settings were read, not modified. Synthetic previews saved no production records.

The full SQL digest remains `facd15e4f4691415ea043b9c6dcab1185d0c8ad7a228c723317cccb9644ee17b`. Private/durable inventory and all 15 applied migrations unchanged, none pending.


## Final pagination correction

Live visual review found an inherited conservative 130-point reservation could move A.K.'s Grand Total to a new page despite enough actual space after configured rows. The final renderer reserves the measured grand-total box and actual wrapped amount-in-words height. A realistic long-seller-header regression now confirms the single-section 10-row/6-mm Bill stays one page without changing any paper/row settings. Four new section tests and five A.K. regressions passed after this correction, with backend typecheck/build passing.

Final archive SHA256 `03c60660ae4c640263f1ce940fff53caf931cc9274f8f62c2b12bf0f56f4be7b`, immediate rollback `45ce35b53ee3530f8ae2b7a6cd11697ff15ee609f1e4eb3ed766080b3ea4c988`. The earlier pre-task rollback `0ef3297a85648db1044e9692b981d38afc3ee4993d5f61d2d38732121d10a89a` remains verified and available. Final evidence: artifacts/conditional-bill-sections-v2-deploy/.


Final active build `01a2d083-ba37-7deb-b13a-ad578a03b040` passed all 567 deployed hashes, public assets/health/authentication, and all nine live synthetic Bill variants. Downloaded PDFs again passed exact configured row/border counts and all-page text bounds. A.K. goods-only and works-only Bills now retain the grand total on one page at the existing 10-row/6-mm settings. Larger mixed layouts still paginate when their full configured geometry needs it. Full SQL digest remains `facd15e4f4691415ea043b9c6dcab1185d0c8ad7a228c723317cccb9644ee17b`, with private/durable inventory unchanged and no pending migrations. No production settings or financial data were written.
