# Independent GST / PST inclusive pricing and unclipped editor dropdowns

1 January 2027, Asia/Karachi. Explicit user correction to the previous shared header setting.

- The GST header checkbox applies only to Items. The PST header checkbox applies only to Labor / Works. Switching either recalculates all rows in that section and preserves the other section's values and overrides.
- Optional `taxInclusiveSections: {items: boolean, works: boolean}` in transaction/document JSON retains both settings, even for an empty section. New rows and OCR additions use their own section mode; moving a row uses its destination section's mode. Saving/reopening retains the separate settings.
- Older per-line modes and the previous `pricesIncludeTax` document flag remain readable. When a legacy bill's checkbox is changed, both current section modes are captured and only the selected one is changed. Deployment does not rewrite historical bills or amounts.
- Product search dropdowns in editor rows and section toolbars opt into a body portal with fixed viewport positioning. This escapes the scroll container's clipping. The menu follows its anchor on table/page scroll and resize, opens above when space below is limited, stays within viewport width/height, and retains mouse/keyboard selection, Escape/Tab, outside-click dismissal and ARIA IDs. Clicking an already-focused search input also reopens a dismissed menu. Other RecordSelect consumers retain their default rendering.
- No migrations, dependencies, private settings, template preferences, print contracts, OCR-engine or adapter changes.

Validation: 14 editor/calculation/PDF unit tests; `tests/section-tax-dropdown-acceptance.mts` exercises independent toggles, new/moved/reopened/OCR rows, linked-document save, forced scroll-container clipping, mouse and keyboard selection, scrolling, outside click and narrow viewport bounds. Existing browser fixtures were updated for independent section semantics.

Release candidate starts from live build `01a2cd94-1ac1-7c7e-bc64-a348d7e9ec99`. Evidence and rollback files are under `artifacts/section-tax-dropdown-deploy`.

## Deployment and executed checks

**DEPLOYED / ACTIVE / VERIFIED** at https://firms.mzpospro.com on 1 January 2027, Asia/Karachi.

- Managed build: `01a2cda1-e90b-76c4-afe6-045956e1acb9`, completed.
- Release: `artifacts/releases/hostinger-section-tax-dropdown-20270101/Union_Traders_Section_Tax_Dropdown_v2_2027-01-01.zip`, SHA-256 `2b64e73a034d939a9c31185444252c19ce4b3095aa098be5be3f6ee12e065420`, 3,716,511 bytes / 563 manifest files.
- Verified rollback: previous bill-tax-toggle release, SHA-256 `fca497e891a4475f4da0a880d240617e641da0cef7a3c3da1d8e04bbab2690b0`. Both uploaded archives passed SSH integrity checks before activation.
- Release candidate type checks and production build passed. All 14 editor/calculation/PDF unit tests passed. Real API + compiled Chrome acceptance passed for independent switches, section-specific new/moved/reopened/OCR rows, UI save and linked-document settings, forced clipping, actual mouse hit testing/selection beyond the table, keyboard selection, Escape, outside-click dismissal, scroll anchoring and 390-pixel viewport bounds. The screenshot of the unclipped menu was visually inspected.
- Intermediate browser runs corrected a one-pixel test-anchor measurement and an ambiguous heading selector. A narrow-screen run found the actual focused-input reopening issue; the initial candidate was not deployed. The final v2 build includes that fix and passed the entire browser test. Superseded candidate archives/evidence were retained under candidate1 filenames.
- Preflight/predeploy/postflight passed: all 563 release files match, 55 tables, 15 applied migrations, zero pending migrations, and 18 durable files preserved. Entire SQL dump SHA remained `c9ea16d3a8138680c7ff4cf8a1e4a5b1b666c2f2fe8292afd2c1e6966ffbf0d7`. Private environment, encrypted database configuration, adapter and stored assets remained intact.
- Public HTML/JS/CSS hashes match the release; the independent section settings and dropdown portal are present. Health HTTP 200, unauthenticated business API HTTP 401, existing CSP/frame protections retained.
- Read-only deployed-service verification accepted `{items:true,works:false}`, rejected a non-boolean mode, and confirmed 100.00 GST-inclusive goods + 116.00 PST-exclusive labor = 216.00 with no business writes.
- API and OCR stdio readiness observed. The same two generic startup API-error entries occurred before successful health checks. No production signed-in browser test or full server-suite run is claimed; browser checks used isolated synthetic data and the actual compiled candidate.
