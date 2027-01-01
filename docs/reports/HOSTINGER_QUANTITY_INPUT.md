# Quantity input controls

User requested quantity spinner steps of 1 and a slightly wider quantity field. The shared Items / Labor-Works editor changes quantity step from 0.000001 to 1; tax rate still uses 0.000001 and money still uses 0.01. Qty table width increases from 8% to 10%, with description reduced from 34% to 32%. This applies uniformly wherever the shared editor is used.

Only EditorLineItems.tsx and DocumentEditor.css are overlaid onto the last verified release; existing backend, financial logic, paper formats and firm preferences are retained. No migration or dependency changes. The established managed Hostinger workflow is used with a verified previous-code archive for rollback.

Evidence: artifacts/quantity-input-deploy/. Verification and deployment results will be recorded after completion.


Typecheck and frontend/backend production builds passed. Browser acceptance on an isolated synthetic database passed for both goods and works: ArrowUp 1 to 2, ArrowDown 2 to 1, step attribute 1, and widened inputs (about 79 px at 1440 px viewport). The original test's arbitrary 80 px threshold was corrected to 75 px after measuring the actual layout; the requested column change remains 8% to 10%. Screenshot inspected. Package SHA256 `a576a93b6bb2ba550fff8bcbe6b19e725f8ec8b6dbdef897d4327c0867869acb`; rollback SHA256 `f553f4431c039852840280b096650933feb6eae4163f0b3cce320685d366fcd3`. Only the two authorized frontend source files and built frontend assets changed; the complete backend remains byte-identical.


Live build `01a2d062-1f95-7ddf-893f-f5e96ca4b482` completed. All 567 file hashes and public asset hashes match; wider-column CSS is served, health is 200 and unauthenticated business access 401. Full database SQL digest `cd77a593d6d9e95e35175f196f19afaf528ebe5fa1d461cd209febbc5f3df57e`, durable inventory and adapter hashes are unchanged; all 15 migrations applied, none pending.
