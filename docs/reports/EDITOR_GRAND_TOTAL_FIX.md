# Editor Grand Total display correction

31-12-2026. Implemented and verified locally; not deployed in this task.

The calculate endpoint reused the persistent line schema, requiring a nonempty item description even for unsaved editor rows. A newly added unnamed row therefore failed calculation, cleared the total, and exposed raw validation feedback. The frontend fallback also contained a garbled em-dash literal.

Changes:
- server/src/routes/transaction-workspace.routes.ts: a calculation-only description field accepts empty/omitted text with the existing maximum length. All decimal, precision, tax rate, override and total-limit validation is retained. Save and PDF preview still require the original strict lineSchema. No fabricated descriptions or placeholder records.
- src/pages/DocumentEditor.tsx: readable `Check amounts` fallback for genuinely invalid numeric inputs; ASCII `Calculating...` status. Successfully calculated blank zero-value rows display Rs. 0.00.
- tests/editor-grand-total-acceptance.mts: isolated API/compiled Chrome regression. Empty/whitespace/omitted descriptions calculate zero; 100.25 + 18.05 = 118.30; bad precision, negative/blank quantity, invalid rates and missing override reasons rejected; save/preview reject unnamed lines; GUI zero/valid/error/recovery states verified; no business records created. Generated database/private directory cleaned up.

Executed:
- npm run typecheck: PASS.
- npm run build: PASS, existing Rollup annotation/chunk-size warnings only.
- EDITOR_TOTAL_TEST_PORT=5211 node --import tsx tests/editor-grand-total-acceptance.mts: PASS, exit 0.

Initial browser fixture incorrectly assumed the new editor starts with a row; it starts empty, so the numeric input timed out. Fixed fixture to click Add line, reproducing the reported screen. One repeated run started before that fixture update and failed identically. Final corrected run passed. No application behavior/assertion was weakened to bypass that failure.

Screenshot: artifacts/editor-grand-total/fixed.png, visually checked. No schema/formula/financial workflow change. Full server suite not run; production files/config/data/services untouched.


Subsequently deployed on 31-12-2026. See HOSTINGER_EDITOR_ADVANCE_DEPLOYMENT.md for live deployment and preservation evidence. Earlier local-status statements above describe the implementation stage.
