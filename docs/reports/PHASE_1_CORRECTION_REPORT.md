# Phase 1 Correction Report

Local implementation and verification across 25?26 December 2026, Asia/Karachi.

## 1. Executive summary

Implemented targeted corrections for D1–D11 from `PHASE_1_CLOSURE_VERIFICATION.md` in the existing React/Express/Knex/MariaDB application. The assessment, implementation and closure reports were reviewed against the actual source.

The changes close alternate-route document disclosures, scope audit snapshots, enforce directory firm actions, preserve omitted opening-balance fields, separate billing defaults from Settings, complete the identified audit snapshots, and require canonical create request IDs and update versions. The remaining Studio schema-example test now selects a complete example of the intended version.

The confirmed formulas remain unchanged: Customer Account Balance = signed opening + active advances − actual money received, with actual money received zero in Phase 1; Outstanding Bills Balance sums active canonical bills once. Combined PKR customer-finance visibility remains available across firms without granting document, PDF or audit access.

No migrations were added or applied to the existing installation. No database reset, master-data cleanup, deployment, hosting, Gmail or Google Drive work was performed. Destructive tests used generated temporary databases and private storage. Existing reports, styles, typography, navigation, bill designs and rendering engines were preserved. Phase 2 was not started.

**Closure recommendation: PASS for the requested local Phase 1 scope.** D1?D11 are corrected, the final full server suite completed with 176 passing tests and no failures, and both full and restricted-user browser acceptance passed.

## 2. D1–D11 correction matrix

The adversarial tests use real HTTP requests with restricted fixture accounts. Denials are asserted independently of administrator/positive-flow tests. Test references below are in [phase1-corrections.test.ts](../../server/tests/phase1-corrections.test.ts).

| Finding | Status | Correction | Exact test evidence |
|---|---|---|---|
| D1: cross-firm audit disclosure | FIXED | Audit reads require the relevant entity module and every represented firm. Mixed-firm snapshots are withheld from partially authorized users. Unknown-scope historical events are administrator-only; global finance/advance events additionally require their respective module. Filtering precedes pagination. | `FIXED: Audit View excludes unauthorized firm snapshots` at [line 120](../../server/tests/phase1-corrections.test.ts#L120); `audit visibility denies other modules, mixed firms and unknown-scope history` at [line 227](../../server/tests/phase1-corrections.test.ts#L227). |
| D2: Studio PDF/history bypass | FIXED | The shared saved-document resolver enforces source Transactions/Quotations View, firm read/action and deleted-record access. All PDF/revision/history/materialize aliases use it. | `FIXED: Studio PDF honors denied Transactions View` at [line 53](../../server/tests/phase1-corrections.test.ts#L53); every alias plus an authorized history control at [line 128](../../server/tests/phase1-corrections.test.ts#L128). |
| D3: quotation-only canonical bill disclosure | FIXED | Linked projections include only authorized document kinds and permitted deleted records. An authorized quotation remains visible, while subsequent bill edits are excluded. | `FIXED: quotation-only list excludes canonical bill details` at [line 59](../../server/tests/phase1-corrections.test.ts#L59), including a bill edited after conversion. |
| D4: readable firm permits mutation | FIXED | Directory mutations require the matching firm create/edit/delete/restore action. Shared masters require authorization for all affected associations and price keys; PATCH checks both old and proposed scope. | Denied read-only mutation at [line 85](../../server/tests/phase1-corrections.test.ts#L85); explicitly allowed rename/delete/restore at [line 135](../../server/tests/phase1-corrections.test.ts#L135); denied cross-firm price/association changes at [line 143](../../server/tests/phase1-corrections.test.ts#L143). |
| D5: date-only PATCH zeroes opening | FIXED | Omitted opening fields are taken from the locked persisted opening. Explicit invalid values remain invalid. Matching optimistic versions are still required. | Date-only preservation at [line 92](../../server/tests/phase1-corrections.test.ts#L92); amount-only date preservation and stale conflict at [line 151](../../server/tests/phase1-corrections.test.ts#L151). |
| D6: Create-only edits existing opening | FIXED | Directory registration resolving to an existing record requires existing-record Edit and firm action before any opening update. Finance Edit remains an additional requirement. | Both PATCH and duplicate-name POST return 403, with the opening unchanged: [line 97](../../server/tests/phase1-corrections.test.ts#L97). |
| D7: editor exposes retained OCR | FIXED | Retained sources require PO View, firm/owner authorization and Recycle View when deleted. The same protection covers duplicate uploads, PO files and retained-source validation. Creator-owned temporary intake remains available. | Original editor-source bypass at [line 77](../../server/tests/phase1-corrections.test.ts#L77); duplicate upload, authorized source control and deleted-source denial in `retained PO review and permanent purge preserve audited state` at [line 241](../../server/tests/phase1-corrections.test.ts#L241). |
| D8: Recycle Bin bypass | FIXED | Default workspace hides deleted records for users lacking Recycle View; direct record/history and canonical-detail reads enforce it. Linked quotation projections also exclude unauthorized deleted data. Active extraction lists exclude deleted PO registry rows. | Workspace, explicit deleted listing, canonical detail and version-history denials at [line 68](../../server/tests/phase1-corrections.test.ts#L68); retained-source checks at [line 241](../../server/tests/phase1-corrections.test.ts#L241). |
| D9: workspace reveals protected settings/metrics | FIXED | Summary requests require Dashboard or Reports View, in addition to existing firm/module filtering. Workspace preferences expose formatting fields only. Protected Settings routes retain their authorization. | Summary 403 and context template exclusion at [line 114](../../server/tests/phase1-corrections.test.ts#L114); editor-default allowlist and foreign-firm denial at [line 157](../../server/tests/phase1-corrections.test.ts#L157). |
| D10: incomplete audits | FIXED | Added meaningful before/after states for the identified master, price, numbering, user, Studio, review and purge mutations, plus exact advance deletion state. Audit writes remain in the corresponding transaction. | Master/price [line 103](../../server/tests/phase1-corrections.test.ts#L103), numbering [line 109](../../server/tests/phase1-corrections.test.ts#L109), effective permissions [line 188](../../server/tests/phase1-corrections.test.ts#L188), deletion [line 200](../../server/tests/phase1-corrections.test.ts#L200), Studio rollback [line 206](../../server/tests/phase1-corrections.test.ts#L206), review/purge [line 241](../../server/tests/phase1-corrections.test.ts#L241); publication/reapplication assertions in [studio-authoring.test.ts](../../server/tests/studio-authoring.test.ts). |
| D11: restricted billing needs Settings View | FIXED | Added explicitly allowlisted editor defaults and document/item custom-field definitions under commercial authorization. The editor uses these projections rather than Settings/Studio administration. | API allowlist/denial tests at [line 157](../../server/tests/phase1-corrections.test.ts#L157); real restricted creation and attached-bill editing in [phase1-restricted-ui.mts](../../tests/phase1-restricted-ui.mts). |

## 3. Changed files

This list identifies changes made for this corrective task, rather than treating the pre-existing dirty working tree as new work.

| Area | Files |
|---|---|
| New scoped projections/authorization | `server/src/services/audit-query.service.ts`, `editor-defaults.service.ts`, `purchase-order-authorization.service.ts` |
| Permission, financial and commercial services | `server/src/services/module-permissions.service.ts`, `customer-finance.service.ts`, `document-print.service.ts`, `master-registration.service.ts`, `record-query.service.ts`, `transaction.service.ts` |
| Editor and retained-source services | `server/src/services/editor-metadata.service.ts`, `studio-custom-fields.service.ts`, `temporary-purchase-order.service.ts`, `ocr-intake.service.ts`, `ocr-query.service.ts` |
| Studio audit paths | `server/src/services/document-studio-library.service.ts`, `studio-plan.service.ts`, `print-revision-foundation.service.ts` |
| Routes | `server/src/routes/business.routes.ts`, `settings.routes.ts`, `transaction-workspace.routes.ts` |
| Existing frontend components | `src/pages/DocumentEditor.tsx`, `src/pages/DocumentStudio.tsx`, `src/studio/CustomDocumentFields.tsx` |
| New regression tests | `server/tests/phase1-corrections.test.ts`, `tests/phase1-restricted-ui.mts` |
| Existing test fixtures/assertions | `server/tests/authorization.test.ts`, `business.test.ts`, `document-studio.test.ts`, `print-preservation.test.ts`, `studio-authoring.test.ts`, `studio-v2-library.test.ts`, `studio-v3-library.test.ts`, `tests/ui-acceptance.mts`, `tests/studio-ui-acceptance.mts` |
| Deliverable | `PHASE_1_CORRECTION_REPORT.md` |

No accounting schema, financial formula, PDF layout, stylesheet or dependency manifest changed in this corrective task.

## 4. Permission fixes

[audit-query.service.ts](../../server/src/services/audit-query.service.ts) filters audit events by module and all firm identities in their structured state/metadata, including master associations and firm-price keys. Employees cannot use Audit View as an implicit global document permission. Super Admin retains complete history. Unscoped historical events are withheld rather than assigned invented ownership. The query scans bounded batches and paginates authorized events.

[document-print.service.ts](../../server/src/services/document-print.service.ts) now checks the saved source document's module centrally. The Studio endpoint's own permission and the firm's independent print/export action still apply. This covers history, revisions, PDFs, materialization and saved-document preview inheritance. [record-query.service.ts](../../server/src/services/record-query.service.ts) filters nested canonical documents, including deleted ones.

[module-permissions.service.ts](../../server/src/services/module-permissions.service.ts) distinguishes directory View from firm mutations. Shared master edits affect all associations, so every affected firm must authorize the action; unassigned masters retain their existing global-sharing semantics and require the action across active firms. Price-map keys count as affected firms, even when omitted from `firmIds`. Restore maps to the existing module Delete grant plus the firm's distinct Restore action. [business.routes.ts](../../server/src/routes/business.routes.ts) checks both existing and proposed directory scope to prevent adding/removing associations as an escape.

[purchase-order-authorization.service.ts](../../server/src/services/purchase-order-authorization.service.ts) centralizes retained PO access. The editor source route, duplicate-file intake, retained-source processing/validation and original-file route use it. Creator-owned unsaved intake remains temporary; this change does not persist every OCR attempt. A restricted bill editor preserves an existing source relationship without fetching denied OCR content ([DocumentEditor.tsx](../../src/pages/DocumentEditor.tsx)).

Workspace summary metrics require Dashboard or Reports View. Workspace context exposes only currency, display precision and timezone preferences. [editor-defaults.service.ts](../../server/src/services/editor-defaults.service.ts) separately exposes default tax, formatting and next-number display values for the authorized commercial kind and firm. It returns neither saved templates nor configurable sequence counters. [studio-custom-fields.service.ts](../../server/src/services/studio-custom-fields.service.ts) enforces commercial source-kind permission; the editor projection returns document/item field definitions, not firm values or full template configuration.

The customer-finance aggregate exception is unchanged. [customer-finance.service.ts](../../server/src/services/customer-finance.service.ts) still combines balances across firms in PKR, while its bill-detail endpoint separately requires Transactions View and readable firms. No finance grant is treated as permission to read arbitrary documents or audit snapshots.

## 5. Opening-balance fixes

[saveOpening()](../../server/src/services/customer-finance.service.ts#L14) locks the existing opening before resolving omitted fields. A date-only update preserves the amount; an amount-only update preserves the date. Existing entries require the current opening version. New openings still require a valid date, and signed two-decimal amount validation remains unchanged.

Directory registration now distinguishes explicit directory operations from transaction-assisted master registration. Reusing an existing directory record checks Edit before any mutation; a Create-only customer POST cannot modify an existing opening. All opening changes still require Finance Edit, and customer/master changes plus financial audit commit or roll back together. Existing commercial master registration remains available through authorized bill creation.

## 6. Audit fixes

| Mutation | Recorded state |
|---|---|
| Master firm association | Complete previous and resulting master data, target firm, module/entity and actor. |
| Newly established firm-specific product price | Separate `master.price_added` event with previous/resulting master prices. Existing prices are not silently overwritten. |
| Settings/numbering | Previous settings plus persisted numbering rows; resulting settings plus resulting numbering rows. Existing special reset events remain. |
| User create/role changes | Actual effective module grants after persistence, rather than omitted request defaults or the previous role's effective grants; prior grants retained on update. |
| Studio upgrade, draft-from-version, copy | New draft state, or old/new draft state for replacement; immutable source/version IDs retained. Copied assets have their own creation audit. |
| Studio staging/publication | Immutable resulting version, canonical template content, dependency identities and prior publication state where applicable. Publication does not automatically change assignments. |
| Studio assets/assignments | Created/copied asset metadata and existing delete/assignment before/after state; referenced immutable assets remain protected. |
| Explicit baseline/reapplication | Old/new print-head state and immutable snapshot references, in both plan confirmation and backend foundation paths. No original PDF is rewritten. |
| Retained PO review | Prior and resulting reviewed fields, atomically with the synchronized PO projection. |
| Permanent operational purge | Prior canonical state/lines when applicable, purged record data and version snapshots, followed by the set of purged IDs. Retained print-history and customer-financial-history purge restrictions remain. |
| Advance deletion | The actual persisted post-update row, including its real deletion timestamp and new version, rather than an old row with a contradictory null tombstone. |

The writes use the enclosing Knex transaction. The new tests inject a Studio audit insert failure and verify draft rollback; existing finance tests inject a financial audit failure and verify no advance/account effect survives. Existing recursive secret redaction remains in [workflow-policy.service.ts](../../server/src/services/workflow-policy.service.ts#L60). Historical before/after data was not fabricated or backfilled. No ordinary audit mutation endpoint was added.

## 7. Canonical concurrency improvements

[createTransaction()](../../server/src/services/transaction.service.ts#L55) rejects canonical saves without a valid request ID. The existing actor-bound unique request identity, payload hash, locked request row and completed result now protect every successful canonical creation. A conflicting replay returns 409. A replay after document deletion cannot create another financial effect.

[updateTransaction()](../../server/src/services/transaction.service.ts#L115) requires an integer matching the locked canonical version; omission and stale updates return 409. Linked documents update in deterministic ID order. Canonical deletion/restoration takes the firm lock before the canonical row and ordered linked-document updates, matching the existing save serialization boundary.

Quotation and PO conversion routes allow genuine same-request retries to reach the shared request mechanism while preserving unique source/PO constraints. Conversion requires a fresh explicit request ID rather than inheriting a quotation's creation key. A different conversion request cannot create a second canonical transaction.

The new concurrency test at [phase1-corrections.test.ts:168](../../server/tests/phase1-corrections.test.ts#L168) verifies missing-ID rejection, simultaneous retry convergence, one canonical row, changed-payload conflicts, mandatory update versions, one-success/one-conflict concurrent edits, synchronized document versions and quotation-conversion replay behavior. Existing fixture callers now provide request IDs and versions; production enforcement is not relaxed for tests.

## 8. Test commands and actual results

All integration commands ran locally in copied projects with generated test databases/private directories. Installed dependencies were reused; no dependencies were installed. Commands below run from the project root except the server test command, which runs from `server`.

| Command/check | Actual result |
|---|---|
| `npm run typecheck` | PASS, client and server; final exit 0. |
| `npm run build` | PASS, client and server; final exit 0. Existing Rollup/Zod annotation and large-chunk warnings remain. |
| `node --import tsx --test tests/phase1-corrections.test.ts` | Initial focused run: 22/22 including its parent. Expanded final adversarial/audit/concurrency suite: 23/23 including its parent, within the completed full run. |
| `node --import tsx --test --test-concurrency=1 tests/*.test.ts` | **PASS: 176/176, 0 failed, 0 skipped/cancelled; exit 0; 1,393.2 seconds.** This includes all 21 repository server test files. |
| Finance integration | PASS in the latest full run: signed openings, advances, separate balances, canonical integration, precision/backdating, retry/version races, permission boundaries, rollback and redaction. |
| Billing and authorization | PASS in the latest full run. |
| Studio schema/example S3 | PASS in the latest full run. The test selects a complete `schemaVersion: 1` JSON example rather than treating the first stationery fragment as a template. No valid schema or renderer changed. |
| Print preservation | PASS in the latest full run, including publication, exactly-three capture, saved-document retries, immutable originals, lock races and recovery. |
| `node --import tsx tests/phase1-restricted-ui.mts` | PASS, exit 0; restricted creation and attached-bill editing. |
| `npm run test:ui` | PASS, complete real-API browser command; exit 0. Finance, commercial, OCR, Studio/history/reapplication, responsive layouts, restricted reader and recovery flows completed. |
| `git diff --check` | PASS on the corrective working tree. |

Earlier iterations exposed fixture callers that omitted newly required request IDs, an outdated summary assertion expecting unauthorized metrics, and an overly strict quotation assertion that rejected the quotation itself. These were corrected to test the intended behavior while retaining negative authorization assertions. The initial broad browser attempt reached finance/commercial workflows but failed loading the PDF.js worker through the temporary dependency junction. Its test Vite server now explicitly allows the project and resolved dependency directory; production authorization and rendering were not weakened. A subsequent browser run exposed an existing Studio state issue: workspace refresh reset the locally selected firm to the header firm. The targeted fix in `src/pages/DocumentStudio.tsx` preserves local selection across refreshes and still follows deliberate header-firm changes; the browser test now asserts that selection before opening print history.

An earlier overlapping all-files iteration completed with **173 tests: 161 passed, 12 failed including the parent**. Its first print-preservation failure was the existing bounded PDF-render time budget; subsequent dependent print assertions lacked their expected publication/original fixture. The latest complete print-preservation suite passed. Rendering time/resource limits were not increased or bypassed. The completed final all-files result in the table, rather than that earlier iteration, determines closure.

Final evidence is retained outside the repository under `C:\Users\hp\AppData\Local\Temp\uts-phase1-final-_r121fav`: `typecheck-complete.log`, `build-complete.log`, `full-server-final.log`, `restricted-browser-final.log` and `browser-full-complete.log`. Earlier iteration logs remain under `C:\Users\hp\AppData\Local\Temp\uts-phase1-corrections-amjzf2me`. Expected 403s and synthetic failure probes can appear on stderr; command exit status and assertions determine the outcome.

## 9. Browser verification results

[phase1-restricted-ui.mts](../../tests/phase1-restricted-ui.mts) uses the actual React UI, Express API and a temporary MariaDB database, with no mocked business API responses:

- An employee with Transactions View/Create, Customer/Product View and firm read/create/print—but no Settings, Studio, PO, Dashboard or Finance permission—selects a customer/product, enters quantity 2 and 10% tax, and saves a bill for PKR 220.00, including PKR 20.00 tax. The test checks one canonical row and three document links for that creation.
- The editor makes no protected Settings request. Direct Settings access and another firm's editor defaults return 403.
- A second employee with Transactions Edit and firm edit/print, without PO or Settings View, edits a prepared bill with a retained PO. The update succeeds, the source link is unchanged, and the browser does not fetch denied OCR content.
- No browser JavaScript errors are accepted.

The complete `npm run test:ui` command also passed. It covers opening changes, advance create/edit/delete, combined balances, permission controls, bill taxes/totals, transaction-page display boundaries, manual/hybrid editors, OCR conflicts and failure fallback, linked lifecycle, quotation conversion, previews/downloads, responsive layouts, Studio editing/import/publication/conflict recovery/history/reapplication/baseline, restricted reader access and password recovery. The Studio selection regression is asserted in `tests/studio-ui-acceptance.mts`.

## 10. Remaining defects or limitations

**No unresolved D1?D11 defect or failed final check remains.** The final full server suite, complete browser command, restricted browser checks, typecheck and build passed. The checks establish the requested local scope, not production hosting or unlimited-resource guarantees.

Existing scope limits remain explicit:

- Receipts, allocations, deductions, dishonour and settlement reconciliation belong to Phase 2 and were not implemented.
- Audit protection is enforced by the application. Trusted host/database administrators can still alter storage; no external immutable archive is claimed.
- Historical events without reliable firm scope remain administrator-only. Missing historical snapshots were not invented.
- Shared-master mutations require all affected firm actions; this deliberately prevents one firm's editor from altering another firm's shared data.
- Existing host-admin Backup/Restore CLI boundaries are unchanged; reserved application grants do not authenticate OS shell access. No scheduler or cloud/email configuration was introduced.
- Existing build-size warnings remain; no dependency or unrelated bundling rewrite was undertaken.

## 11. Phase 1 closure recommendation

**PASS ? close Phase 1 for the requested local implementation scope.** All D1?D11 findings have implemented corrections and test evidence. The complete server command passed 176 tests with zero failures, the full real-API browser command passed, restricted users successfully created and edited bills without protected Settings/PO access, and typecheck/build passed. No implementation blocker remains from this corrective request.

The earlier reports remain unchanged as historical assessments. This report records the corrected current implementation and completed verification.

## 12. Phase 2 readiness

The corrected Phase 1 foundation is ready for Phase 2 design and implementation under a separate request. Reuse canonical transaction IDs, DECIMAL amounts, required request IDs/versions, ordered locks and atomic before/after audits. Customer account and bill outstanding calculations remain separate.

Phase 2 must introduce actual settlement/receipt/allocation records, update both aggregate and per-bill projections, and preserve the confirmed selected-bill-only/oldest-selected-first rules, partial and zero-cash deductions-only settlements, no deduction carry-forward, backdated receipts including receipts before bills, complete cash-and-deduction dishonour reversal, bill reconciliation and released actual cash remaining unallocated. None of these future behaviors is claimed as implemented or tested here.

Corrective implementation and verification are complete. Work stops with this report. No Phase 2 implementation is included.
