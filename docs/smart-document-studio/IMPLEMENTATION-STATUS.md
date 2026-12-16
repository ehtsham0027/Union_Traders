# Smart Document Studio - Implementation status

## Current reconciled status - 2026-12-14

| Phase | Status |
| --- | --- |
| Phase 5A | **COMPLETE** |
| Phase 5B | **IMPLEMENTED AND VERIFIED LOCALLY** |
| Phase 6 | **NOT STARTED** |

The local implementation and retained test evidence cover schema v3 backgrounds/stationery. Production deployment and physical-printer/shared-host certification are not implied. See [Phase 6 readiness](PHASE6-READINESS.md) and [Phase 5B delivery](PHASE5B-DELIVERY.md). This reconciliation changed documentation only; it did not run migrations, deploy, reset or modify business data, or start Phase 6.

### Common contract and preservation rules

- Schema: `union-traders.document-template`, explicit `schemaVersion: 3`, required v2 `design` plus strict `stationery`; field registry, print-contract and canonical serialization versions remain 1. Separate strict v1/v2 contracts and their immutable published JSON remain supported. Upgrades create explicit new drafts and immutable versions.
- Renderer: v3 pins `studio-pdfkit-v3`; PDFKit renders dynamic content and `@cantoo/pdf-lib` 2.11.1 / `cantoo-pdf-lib-2.11.1-v1` composes passive vector artwork. Retain `studio-pdfkit-v1`, `studio-pdfkit-v2` and historical `legacy-pdfkit-v1`; new corrected built-in Letterhead captures use `legacy-pdfkit-v2`.
- Assets: private immutable firm-owned `background-pdf` or `background-image` identities, exact SHA-256, inspected bytes/page metadata and retained references. Cross-firm copying creates independently owned copies and remaps every mapping. Referenced assets cannot be deleted; missing dependencies require exact restoration, not replacement or fallback.
- Print contexts pin mode, offsets, source hashes and all page mappings. Ordinary edits inherit them. Existing documents change only through explicit reviewed reapplication that appends a print revision. No automatic reassignment, print-time mode override, rewritten published v1/v2 JSON or regeneration of ready historical PDF bytes. Financial bindings and Delivery Challan visibility policy are unchanged.
- Migration policy is additive and authorization-controlled. Current installed-application startup code excludes both 004 and 005; both down migrations throw. This source policy does **not** prove an installation is unapplied. Inspect the intended installation before any separately authorized migration; do not rerun already recorded migrations, reset, use destructive down, or automatically migrate existing data.

### Actual configured-installation state

Read-only inspection at **2026-12-13 16:47:57 UTC / 2026-12-14 02:47:57 Australia/Brisbane** found **both migrations already applied** on the existing workspace server configured installation:

| Migration | Ledger batch | Recorded migration_time (database SYSTEM / Asia/Karachi) | Schema evidence |
| --- | --- | --- | --- |
| `202612130004_document_studio_v2.cjs` | 8 | `2026-12-13 13:57:23` | nullable `metadata_json` longtext present |
| `202612140005_document_studio_v3.cjs` | 9 | `2026-12-13 14:51:39` | nullable `background_schema_version` int present |

[Read-only evidence](samples/phase5b/reconciliation/active-installation-migrations.json) records the target fingerprint and method without credentials or business rows. The check used a direct connection, a read-only transaction, SELECTs of the migration ledger/information_schema and rollback; application startup and migration services were not invoked. No migration was run by this reconciliation. Ledger/schema evidence cannot establish who or what applied the migrations or the authorization for a past action. External production installations were not inspected. Earlier blanket claims that the active installation was unmigrated are withdrawn, not used as current operational evidence.

## Phase 5B implementation record

Implemented strict schema v3 and explicit independent v2-to-v3 draft upgrades. Private immutable PDF/image stationery supports first/continuation/final/specific-page mapping, bounded crop/fit/scale/right-angle rotation/alignment/opacity/layering, full/preprinted modes and pinned alignment offsets. PDFKit still renders all dynamic fields, tables, totals, conditions, stamps, signatures and page numbers. A pinned pure-JS adapter composes vector artwork without rasterizing the document. Existing v1/v2 renderers, JSON, snapshots and ready PDF bytes remain supported and immutable.

The browser now renders actual server PDF pages through lazily loaded PDF.js, with page/zoom controls, a local worker/standard-font assets, native viewer and exact-byte downloads. Browser canvas buffers are bounded to 8 MP and 4096 pixels per side. Main application entry reduced from roughly 682 to 486 kB; the deferred viewer library remains roughly 501 kB and carries the Vite vendor-size advisory. Canonical dirty comparisons prevent false unsaved-state warnings after saving stationery.

The Letterhead cursor defect is fixed for new captures under legacy-pdfkit-v2; legacy-pdfkit-v1 remains retained. Independent inspection reproduces 137 out-of-page glyphs in the legacy comparison and zero in the corrected sample. Passive PDF inspection rejects active/form/external content, compressed object streams, encrypted/malformed files, unsupported filters, executable calculator/PostScript resources and unembedded nonstandard fonts. Background metadata/hashes/references participate in publication, copying, imports, history, reapplication and encrypted backup verification. Restore tests compare every ready PDF byte-for-byte, including v1/v2 history.

Migration 005 is additive and excluded from active-installation startup alongside 004; both are already applied on the configured installation and down deliberately throws. This reconciliation performed no migration, reset or deployment. Both migration records already exist on the configured installation; their historical initiator is not established. Phase 6 has not started. Exact final commands/results, screenshots, sample PDFs, limitations and remaining host/printer gates are in the linked delivery report.

### Phase 5B decisions

- AD-18: Explicit v3 new drafts and immutable versions; separate strict v1/v2 branches, no rewriting.
- AD-19: Mode, offsets, source hashes and mappings are immutable print presentation. Ordinary edits inherit them; existing documents change only through reviewed reapplication.
- AD-20: One artwork per output page. Specific override wins, then final, then first/continuation. Final wins on a one-page document. Above artwork is a bounded watermark.
- AD-21: Preserve the legacy engine identity; fix future Letterhead captures with a new identity.
- AD-22: Fail on unsupported artwork rather than flattening, remote conversion, unsafe evaluation or silent fallback. Independent readers and actual browser pixels complement server validation.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A delivery record ? 2026-12-14

Phase 5A implementation covers fixed positions, drag/resize/keyboard geometry,
A4/A5/Letter/custom formats and both orientations, first/continuation/final page
participation, typed static/firm/document/item custom fields, passive conditions,
private immutable embedded TrueType fonts, Arabic/Urdu and mixed-direction shaping,
logical extraction, custom stamp/signature images and authoritative server PDFs.
V1 rendering, published versions, financial bindings, DC policy and print preservation
remain in place. Phase 5B and Phase 6 remain unimplemented. No deployment or active
installation migration/reset was performed; no destructive down migration was run.

Implementation seams: shared versioned schema/upgrade in `fixed-design.ts` and
`template-schema.ts`; authoring in `FixedTemplateEditor.tsx`; business value input in
`CustomDocumentFields.tsx`; capture/definition resolution in
`studio-custom-fields.service.ts`; worker font inspection in `studio-font.service.ts`;
fixed pagination in the retained renderer; shaping in `studio-typography.service.ts`.
Library/copy/import/publication/context/ref/backup paths understand font identities
and renderer/schema version 2. Runtime PDFKit 0.21.0, Fontkit 3.0.0 and bidi-js 1.0.3
are pinned. The single additive migration only adds nullable font metadata.

#### Exact final validation

| Exact command (repository root, PowerShell) | Final result |
| --- | --- |
| `npm test --workspace server` | PASS: 103 tests, 0 failures; includes all Phase 1?4 suites and v2 integration/rendering; 259080.8308 ms |
| `node --import tsx --test server/tests/studio-v2.test.ts` | PASS: 5 tests, 0 failures; 32 multilingual format PDFs plus multipage/tall/image/negative cases; 148052.0292 ms |
| `node --import tsx --test tests/studio-editor-model.test.ts` | PASS: 1 test, 0 failures |
| `$env:STUDIO_REGRESSION_OUTPUT='docs/smart-document-studio/samples/phase5a/phase4-regression'; npm run test:ui` | PASS: full commercial and existing Studio browser acceptance |
| `$env:STUDIO_V2_UI_ONLY='true'; npm run test:ui` | PASS: fixed designer upgrade, typed conditions, embedded font/Urdu, drag/resize, undo/redo, first/continuation, server preview, 390/768/1440px |
| `npm run test:ocr` | PASS: 1 native OCR integration test, 0 failures; 29002.2454 ms |
| `npm run typecheck` | PASS: frontend and backend |
| `npm run build` | PASS: frontend production and backend build; existing Vite >500 kB chunk advisory remains (681.92 kB JS before gzip) |
| `.tmp/pdf-review/Scripts/python.exe server/tests/inspect-studio-v2-pdfs.py docs/smart-document-studio/samples/phase5a` | PASS: 36 PDFs, 16,508 actual glyph boundaries; declared element/page bounds, MuPDF logical RTL extraction, ActualText, embedded fonts and PDFium raster review |
| `git diff --check` | PASS; only existing working-tree CRLF notices |

The final focused browser run waits for the responsive layout to settle before
checking document width. The first immediate check at 390px raced layout transition;
no overflow remained once settled. Assertions still require document width within
one pixel of the viewport. Exact output is in `samples/phase5a/logs` (or `logs` from
this sample directory). Negative-test sanitized API error lines are expected.

Full server and browser tests use isolated generated DBs; no active installation
migration/reset, deployment or destructive down migration occurred. Runtime font
packages are pure JavaScript. There is no production Python dependency. No Phase 5B
or Phase 6 work was implemented.


#### Review artifacts

[samples/phase5a/README.md](samples/phase5a/README.md) indexes working desktop/mobile
screenshots, 32 format/kind/orientation PDFs, multipage/tall-row/UI/image PDFs,
independent rasterizations, glyph/extraction reports and exact command logs.
`independent-contact-sheet.png` was directly reviewed alongside the working UI
screenshots. Artifacts contain synthetic records only. Font fixture attribution and
SIL Open Font License are retained under `server/tests/fixtures/fonts`.

#### Migration and recovery

The application startup excludes `202612130004_document_studio_v2.cjs` on installed
systems. V2 writes/font upload return a clear pending-migration error without changing
the active schema. Separate authorization must precede the named additive migration
on an active installation. The upgrader creates new drafts only. Publication creates
new immutable versions; assignment and saved-document reapplication remain explicit.
Ready original/latest PDFs retain their verified bytes. Retain compatible readers,
renderers and private dependencies when disabling authoring; restore exact missing
asset identities from verified backups. See MIGRATION-AND-ROLLBACK for procedure.

#### Outstanding limits

- Static embeddable single-face TTF only; no WOFF/collections/variable/color/SVG fonts.
  Four identities and 6 MiB total referenced fonts, 2 MiB each; existing PDF/image,
  worker, page and character budgets remain enforced.
- Changing paper/orientation preserves coordinates and reports geometry problems.
  Dense v1 upgrades flatten row leaves and need author review/repositioning; they
  are not pixel-equivalence conversions. Semantic-invalid upgrade drafts cannot
  publish but remain recoverable and included in backups.
- Overlapping boxes are rejected conservatively, including conditionally exclusive
  elements. Authoring canvas wrapping is not authoritative; server PDFs are.
- MuPDF logical RTL extraction and standard ActualText are verified. PDFium raw
  text extraction returns visual order and some third-party bidi heuristics differ;
  universal reader behavior is not claimed. Arabic/Urdu/Latin corpus is covered;
  additional scripts require an explicitly covering font and corpus review.
- No deployment, production hosting/printer test or independent human linguistic
  signoff was performed. Physical production performance remains a release check.

All earlier phase reports below are historical records, not contradictory claims
about current Phase 5A capability.

---

### Smart Document Studio implementation status


Operational deviation discovered during final verification: a pre-existing `npm run
dev` / `tsx watch` process was already running. Its existing startup code calls
`migrateInstalledApplication()` and hot reload automatically applied the new
additive Phase4 migration. The agent did not start/restart that process or issue an
active-installation migration command, but cannot claim that installation remained
unmigrated. A read-only check found the migration recorded, all expected columns
(including context_sha256) present and zero confirmation plans. No active business
rows were reset, captured, backfilled or deliberately modified by this work. Do not
reverse/drop these tables automatically. Tests themselves used separate generated
synthetic databases. This unintended migration is a reported deployment-boundary
exception, not deployment approval or a successful host rehearsal.

Phase 1 completion date: 2026-12-13 (Asia/Karachi).
The approved Phase 0 architecture/policies remain authoritative. Phase 1 implements
the shared canonical foundation. Phase 2 library persistence is now implemented;
its completion record is retained below. Phase 3 operational rendering and
preservation are implemented; verification and limitations are recorded below.

#### Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Repository audit, reviewed specification corrections, authorized UI-harness fix and baseline verification | COMPLETE. Default UI acceptance blocker resolved by actual successful rerun. |
| 1 | Shared strict versioned schema/field/print/API/prompt contracts, validation, serialization/hash, schema export and synthetic tests | IMPLEMENTED AND VERIFIED. Foundation now integrated by Phase 3; historical results below. |
| 2 | Versioned library, additive storage, protected import/assets/assignments | IMPLEMENTED AND VERIFIED. Its original publication gate is now satisfied by Phase 3; historical results below. |
| 3 | First-save contexts/artifacts, inherited revisions, built-in/custom dispatcher, publication, passive composition and recovery | IMPLEMENTED AND VERIFIED for Phase 3 scope; report below. Active installation was untouched during Phase3. |
| 4 | Initial flow editor/library/assignment, original/latest/history UI, explicit reapply/baseline, credential-free AI prompt/repair/import | IMPLEMENTED AND VERIFIED for Phase4 scope; operational auto-migration exception above. |
| 5A | Schema v2 advanced editor: fixed positioning, all sizes/orientations, page variants, typed custom fields, safe conditions, fonts/stamps/signature assets | NOT STARTED. Mandatory final scope, not optional. |
| 5B | Schema v3 PDF/image backgrounds and preprinted stationery, fully editable UI and safe asset adapters | NOT STARTED. Mandatory final scope. |
| 6 | Full core release hardening, HIST tests, recovery/host rehearsal and end-to-end acceptance | NOT STARTED. Cannot claim completion after flow-only delivery. |
| E1 | Direct LLM-provider API integration | OPTIONAL separate future enhancement; no dependency for core Phases 1–6. |

#### Phase 4 implementation report - 2026-12-13

The authorized flow editor/library/history/AI exchange and durable guarded plans are
implemented and verified. Executed results:93 backend tests PASS; full existing-plus-
Studio browser acceptance PASS; focused Studio image-import/comparison reruns PASS;
strict TypeScript checks PASS; production build PASS, including final rebuild after image-import completion;
native OCR integration PASS; editor model PASS; independent3-PDF bounds/100-row
inspection PASS. See TEST-MATRIX.md for exact commands, failures and corrections. No active deployment/start/migration command, reset or backfill was issued; see
the automatic-migration exception above.
All test databases, previews, screenshots and examples are synthetic. Phases5A,
5B and6 remain mandatory and not started; E1 remains optional.

Before implementation, inspected current working tree, all eight specifications,
Phase1/2 contracts/library/private storage and Phase3 renderer, print-context,
dispatcher/artifact/confirmation foundations and test results. Reviewed App,
Sidebar, auth/session restoration, firm capabilities, navigation guards, modal/
search selector, commercial preview and CSS. Preserved selected visual reference.
Implementation approach: reuse v1 and current services, explicit revision-aware
save with retry-stable idempotency, authoritative server PDF, separate publication/assignment, durable candidate
plans and exact historical snapshot selectors. Validation includes model tests,
isolated real-API/DB integration, browser interaction/screenshots and full regression.

| Files created / modified | Phase 4 responsibility |
| --- | --- |
| `src/pages/DocumentStudio.tsx` (new) | Dedicated authorized library, firm/type filters/paging, create/edit/rename, copy/duplicate, import/export/archive, immutable version restoration, real publication review and separate confirmed assignment. |
| `src/studio/TemplateEditor.tsx`, `editor-model.ts` (new) | Three-region editor, nested v1 blocks, registry, properties, table/row width/order, image upload, bands, undo/redo/clipboard/shortcuts, dirty guard, revision conflict recovery and authoritative preview. |
| `src/studio/api.ts`, `PdfViewer.tsx`, `studio.css` (new) | Typed private API client and safe failures/downloads; server-PDF page/zoom controls; existing navy/gold visual language and responsive panels. |
| `src/studio/PromptImport.tsx` (new) | Credential-free official prompt/repair exchange, strict JSON validation, synthetic example and independent imports with manifest hash matching and local upload/remapping for AI image placeholders. |
| `src/studio/PrintHistory.tsx`, `PlanWorkflow.tsx` (new) | Original/latest/exact revision output, hashes/states/retry; current/proposed comparisons, warnings, per-document confirmation, durable optional batches and resume IDs. |
| `src/App.tsx`, `components/Sidebar.tsx`, `types.ts` | Super Admin Studio navigation and guarded direct route. |
| `src/components/DocumentPreview.tsx` | Existing preview gains permitted original/latest/history controls without replacing the commercial editor or PDF renderer. |
| `server/src/shared/document-studio/studio-contract.ts`, `index.ts`, `library-contract.ts`, `api-contract.ts` | Shared workflow DTOs/capabilities, modification timestamps and nullable history page counts; canonical layout/print schema unchanged. |
| `server/src/routes/document-studio.routes.ts` | Authorized authoring context/preview, prompt/validate/repair and durable plan endpoints; existing library/history/output paths preserved. |
| `server/src/services/document-studio-library.service.ts` | Reuses current owner/policy/image/renderer helpers for authoritative draft preview; private image metadata; protects plan dependencies; safe timestamps. |
| `server/src/services/studio-plan.service.ts` (new) | Actor-owned expiring source/context/preview-bound plans; actual preview evidence outside locks; current-source/permission/integrity recheck; per-item atomic capture/audit and idempotent resume. |
| `server/src/services/print-revision-foundation.service.ts` | Exports existing locked document/reapplication candidate adapters for the plan service; no duplicate calculation or preservation system. |
| `server/src/services/document-print.service.ts` | Adds ready artifact page counts to safe history metadata. |
| `server/src/services/backup.service.ts` | Verifies additive plan history/dependencies/preview hashes; preserves completed progress but expires all restored confirmations with audit. Existing v4/v3/v2 compatibility retained. |
| `server/migrations/202612130003_document_studio_plans.cjs` (new) | Three additive plan/item/dependency tables, unique keys and restrictive FKs; non-destructive down refusal. |
| `server/tests/studio-authoring.test.ts` (new) | Four-kind actual preview, draft conflicts, prompt/repair safety, publication, guarded plans, batch baseline/reapply resume, retry/expiry/stale source/firm/employee checks, backup tamper and restored-plan expiry. |
| `tests/studio-editor-model.test.ts`, `studio-ui-acceptance.mts` (new), `tests/ui-acceptance.mts` | Pure editor interaction model and real API browser interactions/screenshots; original acceptance assertions/timeouts retained. Optional Studio-only iteration uses the same generated-database harness; final default suite still runs all prior tests plus Studio. |
| `server/tests/inspect-studio-ui-pdfs.py` (new) | Independent test-only PDFium glyph/page/raster/100-row inspection of saved browser PDFs, using the existing OCR test environment. |
| All eight Studio docs and `samples/phase4/` | Current contracts, walkthrough, recovery, actual verification and synthetic evidence. |

The original financial calculations, numbering, transaction/quotation lifecycle,
PDFKit built-in renderer, Phase3 immutable context/artifact materialization and
selected visual reference remain unchanged. No new framework, paid API, background
worker, direct provider integration, v2/v3 schema, fixed positioning, background or
font engine is added.

Boundary/limitations: explicit saves rather than autosave; single-block selection;
clipboard is validated in-memory blocks; actual PDF viewer is the browser's native
viewer, with server page counts. Design canvas is an aid, authoritative pagination
comes from server PDFs. Library search filters the displayed page; paging is explicit.
Plans retain private preview/context data and dependency refs; no implicit cleanup.
Expiry/stale sources require new plans, with already confirmed items retained. Every
batch member requires a distinct review/confirmation. Production build warns about the644.19kB main JS chunk; code splitting is a future performance improvement, not a raised warning threshold. Storage/host quota, full crash/
disaster/upgrade tests and complete final HIST release acceptance remain Phase6.
Existing letterhead right-edge clipping is preserved and reported, not silently fixed.

Evidence: [working Studio screenshots/PDFs/examples](samples/phase4/README.md),
[exact tests](TEST-MATRIX.md), [API integrations](API-CONTRACT.md),
[migration/recovery](MIGRATION-AND-ROLLBACK.md) and [user walkthrough](USER-GUIDE.md).
All eight specifications are updated. Full release/host HIST acceptance remains
partial until mandatory Phases5A/5B/6; no final release certification is implied.

Final diff review against `.git/phase4-baseline.patch` found tracked changes only
in backup integration, App/Sidebar/types, document preview and browser harness.
Unrelated tracked changes and financial/commercial routes/renderer match the Phase3
baseline. New authoring/plan files and shared DTO/docs additions are listed above.
`git diff --check` passed. No original migration or selected UI reference was edited.

Phase4 stop condition reached after verification/report. Phase5A is not started.
No deployment/start/migration command was issued; the existing dev watcher's automatic
additive migration is explicitly reported above and is not represented as authorized
deployment. No destructive rollback, reset or automatic baseline capture was run.

#### Phase 3 implementation and verification — 2026-12-13

Current status: implemented and verified for the authorized Phase 3 scope. Final results:86 backend tests PASS; native OCR integration PASS; forced-cold and default browser acceptance PASS; strict TypeScript checks and production build PASS; emitted JS worker smoke PASS. Independent14-PDF inspection passes8 custom clipping/completeness checks and3 built-in preservation pairs, with an existing letterhead clipping defect reported separately. See TEST-MATRIX.md for failed attempts/corrections and remaining release gates.
No active installation was started, migrated, reset or backfilled. All data used
for tests/samples is synthetic; the owner's installation remains testing-only.
AD-01..17 and full later editor/AI/fonts/background/history scope are preserved.

##### Source verification, design and affected workflows

Reviewed actual Phase 1 schemas/registry/print DTOs, guarded validators, canonical
hashing and browser re-exports; Phase 2 library/migration/idempotency/private storage/
backup/tests; all eight specifications; current working tree and application routes.
Traced transaction create/update, PO and quotation conversion, standalone quotation
create/update/retry, presentation edits, soft-delete/restore/purge, unsaved preview,
saved/combined output, firm/settings/master writes and existing browser tests.

The existing master-registration mutex was a material lock-order dependency beyond
the Phase 2 actor/firm order. Studio/commercial writes now acquire that existing
mutex before firm rows; PO/quotation conversion take it before source rows. Current
locking reads after the mutex prevent stale repeatable-read state for capture and
idempotent quote retries. The typed firm assignment-set mutex remains intact.
Rendering/validation is outside commercial locks. No financial formula changed.

Implementation/test approach: one measured PDFKit display list, unchanged built-in
fallback, authoritative context adapter, atomic heads/snapshots/pending rows,
request-scoped bounded workers and fenced immutable storage. Validate using actual
PDF parsing/text/page streams, geometry bounds, independent PDFium raster checks,
synthetic migration/permission/concurrency/fault/recovery tests and full regressions.
Cold-browser startup synchronization is a separate narrow harness correction.

##### Files created and changed in Phase 3

| File | Implemented responsibility |
| --- | --- |
| `server/migrations/202612130002_document_print_preservation.cjs` (new) | Four additive snapshot/ref/head/artifact tables; unique revisions and artifact-per-snapshot; owner/version and document-bound pointer FKs; restrictive retention; destructive down refused. |
| `server/src/services/studio-flow-renderer.service.ts` (new) | All v1 blocks, measured fonts/word wrapping, relative columns, flow/tall-row pagination, repeated headers, two-pass page counts, block-specific overflow and glyph errors, image reuse and resource limits. |
| `server/src/services/studio-render-runner.service.ts`, `studio-render-worker.ts` (new) | Request-scoped worker, bounded admission/deadline/heap, actual PDF parse/verification and passive page copying. |
| `server/src/services/print-context.service.ts` (new) | Current mutex, immutable canonical adapter/capture, exact saved decimal validation and equality checks, real built-in/font identities, first-save versus inherited edit, transient preview logos and retained asset refs. |
| `server/src/services/print-dispatcher.service.ts` (new) | Exact pinned layout/hash/owner/image/font/engine checks; unchanged built-in or custom v1 dispatch, no layout substitution. |
| `server/src/services/pdf-artifact.service.ts` (new) | Durable claims/attempts/leases/fencing, private exclusive promotion, stored-byte verification, ready integrity and explicit failed retry. |
| `server/src/services/document-print.service.ts` (new) | Current authorization, original/latest/exact revision resolution, inherited edit preview, explicit unpreserved-record compatibility and safe history metadata. |
| `server/src/services/print-revision-foundation.service.ts` (new) | Internal guarded baseline/reapplication foundations: reason, SA, exact source/revision/hash, actual preview/confirmation and immutable append; no premature HTTP/batch UI. |
| `server/src/services/document-studio-library.service.ts` | Real short/multipage/tall publication proof outside locks; input fingerprint recheck; new immutable operational version; explicit owner/kind/policy/dependency activation; historical asset deletion guard; master-lock ordering. Pending candidates unchanged. |
| `server/src/routes/document-studio.routes.ts` | Operational publish, current capabilities; history/revision/materialization/saved PDF endpoints delegating to the common services. |
| `server/src/routes/business.routes.ts`, `transaction-workspace.routes.ts` | Atomic save hooks/lock boundaries, quote retry current read, inherited preview and preserved/combined output, explicit retained-history purge protection. Existing source-PDF path remains separate. |
| `server/src/services/transaction.service.ts` | Snapshot hook; source audit identity; canonical lines inserted before capture comparison; create/update lock order; no print revision on delete/restore; retain first original and exactly-three documents. |
| `server/src/services/master-registration.service.ts` | Export the existing mutex for consistent ordering; identity/financial registration behavior unchanged. |
| `server/src/services/backup.service.ts` | Encrypted v4 ready PDF/context/history recovery; v2/v3 readers retained; reference/hash/owner/head validation and restored lease clearing. |
| `server/src/shared/document-studio/api-contract.ts`, `library-contract.ts` | Shared materialization input/history metadata types and truthful rendering/publication capabilities; canonical v1 layout/print schemas unchanged. |
| `src/pages/DocumentEditor.tsx` | Send saved document ID for inherited unsaved-edit preview. |
| `src/components/DocumentPreview.tsx`, `src/business.ts` | Ready PDF blob handling, bounded pending polling/retry, refuse202/non-PDF downloads; existing modal/design retained. |
| `server/tests/studio-renderer.test.ts`, `print-preservation.test.ts` (new) | Renderer/publication/lifecycle/recovery/security/concurrency tests using synthetic inputs/isolated DBs. |
| `server/tests/inspect-studio-pdfs.py` (new) | Independent test-only PDFium text/glyph/page/raster checks using the existing OCR test runtime; no production Python PDF renderer. |
| `server/tests/document-studio-library.test.ts`, `business.test.ts` | Preserve earlier gates, add populated Phase 2 migration rehearsal, update intentional publication/employee metadata/purge/inheritance expectations and old backup compatibility. Assertions not weakened for passing. |
| `tests/ui-acceptance.mts` | Wait for Vite entry/static graph/dependency optimizer readiness before browser navigation; optional forced-cold rehearsal; unchanged15s timeout and assertions. |
| `server/package.json`, `package-lock.json` | Add only `@cantoo/pdf-lib`2.11.1 and its pure-JS dependency tree for passive composition/parsing. No framework/native worker/provider service. |
| All eight Studio docs and `samples/phase3/` | Current specification/status, exact tests/limits/recovery and synthetic PDFs/raster evidence. |

The original `pdf.service.ts`, old migrations, selected visual reference, financial
calculation functions, number allocator, authentication routes, OCR service behavior
and commercial editor design are preserved. Pre-existing unrelated working-tree
changes are retained; tracked baseline patch recorded locally in
`.git/phase3-baseline.patch` for review.

Final tracked diff review against that baseline found changes only in the listed
Phase 3 routes/services/tests/dependencies and preview/editor adapters. Unrelated
tracked changes match the baseline. `git diff --check` passed. Old tracked migrations
and `pdf.service.ts` have no diff; the latter's SHA-256 remains
`45ab926ae89539daf4aaf109b3d78433332cb1fdb727d0b9678a06c1c5024395`.

##### Operational rendering and publication

One font-measured display list drives layout/drawing, with actual page counts
resolved before bands. All v1 blocks work for all four kinds. Rows/totals/signatures/
images are atomic; impossible placement gives a block-specific error. Text and tall
item rows split on measured lines, repeating table headers. Actual PDF parsing and
independent text/raster verification exercise short/long/multipage and1000-row data.
No HTML interpreter, remote fetch, executable expression or template calculation.

Existing Standard/Compact/Letterhead run through the unchanged renderer with pinned
captured settings/branding/format/dependencies. Their real layout hashes include the
original source SHA-256 and installed PDFKit version; font hashes use installed font
resources. Representative original/preserved PDFs are independently raster-compared.

Publish validates the exact draft, destination policy and verified images, renders
short/100-row/tall synthetic fixtures and parses PDFs outside SQL locks. It then
relocks and rechecks revision/layout hash, current firm/settings/policy and dependency
identities. Any changed validated input conflicts. It inserts a fresh immutable
render-validated version with a unique ordinal; Phase 2 pending candidates remain
private/immutable. Publication does not assign. Custom assignment requires explicit
reason/revision and exact firm/kind/operational version with current policy/integrity.
Concurrent same-key publication returns one identity; changed key payload conflicts.

##### Capture, history and artifact recovery

First-save contexts/pending artifacts are inserted atomically with existing Bill/
Invoice/DC/quotation saves. Saved decimal strings are checked against canonical
stored values without recalculation; inconsistencies abort rather than repair.
Original is write-once at first successful save, independently of materialization;
latest advances on authorized edits. Ordinary edits inherit all appearance pins.
Quotation conversion preserves its quote head. Commercial idempotent retries reuse
the same business/context/artifact identities. Capture/pending fault injection rolls
back document records, number reservations and the whole capture graph together.

After commit, a request claims a65s fenced lease and durable attempt. Two workers
run; four requests may queue20s; each render has20s/192MiB old+32MiB young heap,
100 pages/20MiB PDF/1M measured characters/1000 items. Unique image inputs total
<=8MiB encoded/8MP decoded, with2MiB/4MP per-image limits; recurring images reuse
PDFKit resources rather than decode/allocate per placement. Schema depth/node/text
limits still apply. Heap limits do not alone cap native Buffers; byte/pixel budgets
also bound them. Real shared-host quotas/filesystem support require rehearsal.

Worker output is parsed, exclusively staged/flushed/promoted and verified from disk
before a fenced ready+audit commit. Ready bytes are returned unchanged and never
regenerated on current template/master/engine changes. Missing/corrupt ready bytes
retain provenance and fail409 pending exact restoration. Expired/stale attempts
cannot replace the winner. Failed work requires explicit retry of the same artifact;
no business resave, number allocation or revision occurs. A crash before ready can
leave an unreferenced private attempt; resume retries the pinned context and stopped-
write reconciliation must quarantine only proven unreferenced files, never history.

Current permission checks apply to history/output/materialization, including revoked
roles/firm access and independent print/export grants. Exact snapshot IDs must belong
to the selected document; an exact selector cannot override “original” with latest
or baseline. Combined output copies verified member pages in order, including exact
per-member selections, rather than drawing ready members again. Existing testing
records without heads use a labeled built-in compatibility path; no automatic
baseline or invented original is created. Purge checks the whole linked set and FKs
restrict deletion of retained dependencies. No automatic historical cleanup exists.

Encrypted v4 backup/empty-target restore preserves all layouts/assets/contexts/
heads/revisions/ready bytes/hashes and pending/failed metadata. It verifies ownership,
dependency sets, original/latest/parent identities and stored file hashes, clears
non-ready restored process leases and retains attempts/failures. v2/v3 compatibility
is explicitly exercised. Restored historical output is checked after assignment
changes with the restored private storage root. No active backup/restore was run.

##### Scope, deviations and readiness

No advanced schema, visual Studio, new issuance semantics, paid AI/provider workflow,
bulk baseline, destructive history purge or active deployment is implemented.
Minimal preview/download changes are required for inherited preview and truthful
pending/failed output, not a UI redesign. Internal baseline/reapplication foundations
are tested; durable expiring confirmation plans/batches and full UX remain Phase 4.
Latin built-in fonts are supported; unsupported glyphs fail clearly. Embedded fonts,
RTL, fixed placement, custom fields and backgrounds remain Phases5A/5B.

Local Windows/MySQL tests do not establish actual shared-host resource/filesystem,
power-loss recovery or full renderer-upgrade deployment acceptance. Complete
HIST-01..17 release acceptance remains partial until required later UI/host gates;
see TEST-MATRIX.md. The added global master-lock boundary is a justified lock-order
correction found by concurrency testing, not a change to master/financial semantics.
The bounded in-process request queue addresses normal preview bursts, without a
permanent worker or external queue. Operational rollback must retain preservation-
aware readers and immutable data; never roll back to code that ignores captured pins.

Independent inspection found an existing letterhead layout defect: totals/notes extend beyond the right page edge. Original and preserved built-in PDFs have identical pixels and clipping coordinates. This is reported, not fixed or certified clean; the original renderer remains unchanged. All eight custom sample PDFs pass strict glyph bounds and row-completeness checks. See [sample index](samples/phase3/README.md) and its machine-readable visual report.

Stop after Phase 3 verification/documentation. Phase 4 requires separate authorization.

#### Phase 2 completion report — historical record, 2026-12-13

The owner confirms the whole installation remains in testing with only test data.
No production document history is assumed. The internal `legacy` assignment value
names the existing PDFKit renderer. Approved AD-01..17 and the full later editor
scope remain preserved; no historical backfill, reset or active installation
migration was performed. Tests created only random synthetic databases/private
storage, including populated migration and empty-target restore rehearsals.

##### Phase 1 source verification

Reviewed the actual shared primitives, registry, recursive strict template schema,
semantic/resource/policy validator, canonical serializer, server SHA-256 service,
API/print contracts, generated JSON Schema, prompt/repair utilities, fixtures,
browser re-export and20 existing tests, against all eight specification documents.
No duplicate layout model or financial calculation is introduced. A key boundary
is that shared content hashing permits all DC fields for deterministic identity;
the service separately validates actual destination firm visibility before saving
or staging. Recursive Zod parsing is preceded by the Phase 1 plain-JSON preflight.
Pure metadata/schema APIs do not disclose firm documents. Versioned print schemas
remain unused by commercial persistence until Phase 3.

##### Implemented files and responsibility

| Created / modified in Phase 2 | Responsibility |
| --- | --- |
| `server/migrations/202612130001_document_studio_library.cjs` (new) | Seven additive tables, uniqueness/indexes/owner FKs, non-destructive rollback refusal. |
| `server/src/shared/document-studio/library-contract.ts` (new) | Shared library DTOs, safe metadata types and explicit gated capabilities. |
| `server/src/shared/document-studio/api-contract.ts`, `index.ts` | Add optional strict manifest/remap to the existing import DTO; export library contracts; create uses that exact same schema. |
| `server/src/services/document-studio-library.service.ts` (new) | Protected draft/list/save/validate/import/export/copy/archive/from-version, immutable candidate storage, assignment-set locking, revisions/idempotency/audits and dependency authorization. |
| `server/src/services/document-studio-storage.service.ts` (new) | Bounded real PNG/JPEG decoding, exclusive private immutable storage, hash/integrity checks. |
| `server/src/routes/document-studio.routes.ts` (new) | Applicable protected Phase 2 API surface, raw bounded image route, sanitized validation, explicit publish503. |
| `server/src/routes/business.routes.ts` | Mount Studio after existing session gate; clear409 firm-purge ownership guard. Prior OCR/auth edits preserved. |
| `server/src/services/backup.service.ts` | Encrypted v3 assets/manifests/reference integrity and old v2 read/restore compatibility. |
| `server/tests/document-studio-library.test.ts` (new) |15 tests including isolated populated migration, L1/L2/L3, concurrency, recovery and business row preservation. |
| `server/tests/business.test.ts` | Keep baseline down/up assertions in a separate empty disposable DB, compatible with new ownership FKs. Prior synthetic OCR configuration preserved. |
| `server/package.json`, `package-lock.json` | Pure-JS `pngjs`7.0.0, `jpeg-js`0.4.4, dev `@types/pngjs`6.0.5. Needed for actual bounded image decoding, no native dependency/framework/worker. Install audit reported0 vulnerabilities. |
| All eight `docs/smart-document-studio/*.md` files | Current contracts, implementation, limits, execution results, recovery and future scope. |

No frontend screen, selected visual reference, existing PDF service, commercial
save/print path, financial formula, document number allocator, old migration,
transaction/quotation/revision service or OCR behavior was changed by Phase 2.
Pre-existing uncommitted changes were preserved and reviewed separately; the
baseline tracked diff is recorded locally in `.git/phase2-baseline.patch`.

##### Persistence, security and concurrency outcome

Drafts use optimistic revisions; archive uses metadata revisions; assignments use
revision0 defaults and monotonic explicit revisions. Every write reloads active
actor/SA permission in its transaction, locks actor then sorted firm registry/typed
rows, and locks template/assets as needed. Exact owner+kind composite FKs reinforce
application checks. Assignment changes share the typed firm assignment-set mutex
required for future atomic first-save capture, and never update commercial data.
Idempotency stores only hashed keys/payload and safe result metadata; retries
reauthorize and reject changed payload. Publication never changes assignment.

Employees see only readable-firm render-validated published metadata/assets, never
drafts, pending candidates, draft names or foreign firms. In Phase 2 none can become
render-validated, so employee library lists are empty. DC visibility comes only
from current authorized firm settings, including revalidation during destination
copy/import. JSON and image budgets, private generated keys, hashes and no remote
fetching/executable evaluation are enforced. Failed upload/copy cleanup is covered.
Draft/immutable refs and asset locks prevent deletion races; archived libraries and
soft-deleted/restored firms retain ownership/dependencies.

Operational publishing and custom activation deliberately return503 pending a real
Phase 3 PDF gate. Internal `stageVersion` tests the atomic canonical version/hash,
ordinal, idempotency and dependency persistence machinery with immutable **pending**
candidates. There is no HTTP bypass, fake renderer, production-ready flag or custom
PDF integration. Pending versions remain private/immutable; Phase 3 must validate
and insert new operational identities rather than mutate candidate content/state.
This implements the authorization's explicit gating requirement, not a claim of
end-to-end custom publishing. API details are in API-CONTRACT.md.

Concurrent draft updates produced200/409; candidate staging distinct requests got
unique ordinals and keyed retries returned the same identity; changed payloads409;
assignment writes200/409; archive/custom activation cannot both activate an
archived candidate; referenced asset deletion409; deletion versus reference insert
always retained valid refs or rejected insertion without partial drafts.
An explicit test-only SQL assignment fixture checks archive protection; no
production gate is bypassed or candidate falsely marked render-validated.

Encrypted v3 backup/empty-target restore preserved library rows, identities,
hashes, ownership, assignment revisions, assets/bytes and draft/version refs.
Restored asset hashes match disk bytes; v2 compatibility restores synthetic table
and uploaded PDF; nonempty restore refused and sessions revoked as before.
Full historical/artifact recovery is not claimed. See MIGRATION-AND-ROLLBACK.md.

##### Exact verification and failed attempts

Final `npm test --workspace server`: **PASS58 tests,0 failures** (15 Studio).
`npm run typecheck`: **PASS**. `npm run build`: **PASS**, Vite and backend.
Explicit strict check of the new integration test: **PASS**.
`npm run test:ocr`: **PASS1 native integration test**.
`npm run test:ui`: first independent attempt **FAIL** on unchanged15s initial
navigation at line35 while Vite re-optimized dependencies; unchanged independent
retry **PASS** full existing acceptance. No timeout/assertion relaxation.

Earlier implementation typecheck failures (wrong schema export/row typing; then
test PNG fixture typing) were fixed. First full backend attempt **FAIL42 pass/2
fail**: cwd-relative migration path and baseline rollback colliding with new firm
FKs. Corrected harnesses; next run **PASS57**, final expanded run **PASS58**.
These were integration issues introduced during this phase, not suppressed or
misclassified as pre-existing failures. Full commands/results are recorded in
TEST-MATRIX.md. Diff reviewed against the pre-Phase-2 working tree; prior OCR/auth
work and unrelated files remain intact.

##### Limitations, deviations and Phase 3 readiness

No critical Phase 2 persistence gate remains failing. Publication/activation
gating is intentional and required. L1/L2/L3 pass within that boundary; applicable
HIST-03/06/07/16 persistence portions are PARTIAL only. Complete historical/UI/PDF
acceptance remains NOT RUN and cannot be called passed. No new UI exists in this
phase. Custom renderer, print heads/contexts/artifacts, background/fonts, advanced
fields, visual editor and full AI workflow are deferred as approved. Existing
PDFKit output remains authoritative for all commercial operations.

The image decoders are the only added runtime dependencies and are pure JS.
Windows local filesystem/MySQL rehearsals passed; actual shared-host hard-link,
fsync, resource limits, large-library performance and interrupted-process orphan
reconciliation are NOT RUN deployment checks. Cleanup never deletes a referenced
asset; a crash may leave private unreferenced staging/promoted files for a stopped-
write reconciliation. No background worker or automatic historical cleanup exists.
Backup v3 requires this compatible reader; retain any older v2 archive/key before
deployment. A destructive down is deliberately unsupported. No scope deviation
changes AD-01..17; pending candidates explicitly distinguish persistence from
operational publication.

Ready for separately authorized Phase 3 implementation/review using the shared
schema, firm mutex, immutable identities and verified backup foundation. **Stopped
after Phase 2. Phase 3 has not started.**

The complete Studio workflow is not implemented. At Phase 1 completion, changes added shared library
files, one isolated server hash service, a browser re-export and pure-contract tests,
and updates these eight documents. No database migrations, existing commercial
logic, PDF renderer, authentication/OCR/UI workflow, dependency or package scripts
were changed. The Phase 0 synthetic OCR-harness correction is preserved unchanged.

#### Approved decisions (final policy, not unresolved assumptions)

| ID | Approved decision |
| --- | --- |
| AD-01 | First successful document save is the mandatory appearance-freeze boundary; no new Issued state machine. |
| AD-02 | Transaction save captures independent Bill/Invoice/DC contexts and durable pending-artifact rows atomically with the existing business transaction. Standalone quotation saves one; conversion preserves the quote and captures the three new documents. |
| AD-03 | Preservation has three independent immutable layers: published layout/version/hash, complete canonical print context and verified stored PDF bytes. Legacy built-ins have explicit real layout identity/hash, not fabricated custom version history. |
| AD-04 | Unsaved new-document previews use current assignments. Ordinary saved-document edits append print revisions inheriting previously pinned layout, branding, formatting, legacy settings, financial policy and dependencies; only explicitly edited values change. |
| AD-05 | Current assignment is never used to rebind preserved saved revisions. Assignment changes affect future new-document first saves only; printing/downloading never rebind. |
| AD-06 | Administrator-only reapplication requires explicit version selection, preview, mandatory reason, warning and confirmation; append a revision with audit, preserve ID/number/original/history. |
| AD-07 | Artifact generation happens after commit via recoverable/idempotent durable pending/ready/failed state. Ready is reported only after safe storage and verification; retry never creates business records or numbers. No mandatory background worker is assumed. |
| AD-08 | Ready artifacts are preferred historical output and returned byte-for-byte on repeated print/download, even after renderer upgrades. Missing/corrupt bytes or pinned dependencies fail explicitly; no silent regeneration/layout substitution. |
| AD-09 | Editing published content creates a separate draft; publishing creates a new immutable version without moving assignments. Copy/import creates independent editable layouts. Archive retains historical printing. Replacement logos/stamps/signatures/fonts/backgrounds get new immutable asset identities. |
| AD-10 | Original/latest/history/download actions identify exact preserved revisions and show pinned template name/version/state. Original means first captured first-save revision, never first-ready/latest/baseline substitution. |
| AD-11 | Optional SA-approved pre-Studio baseline captures currently available legacy appearance, actual capture time and unknown original appearance; resumable/idempotent batches preserve ID/number/stored money and never overwrite a captured original/baseline. No production capture during development. |
| AD-12 | Normal deletion/archive never destroys historical artifacts/versions/referenced assets. Referenced versions/assets cannot be deleted. Permanent history purge is a separately authorized, explicitly confirmed destructive operation; no automatic historical deletion. |
| AD-13 | Full editor scope includes flow/fixed, drag/resize/reposition, A4/A5/Letter/custom, portrait/landscape, header/body/footer, first/continuation pages, configurable columns, four custom-field scopes, safe conditions, logos/images/stamps/signatures, PDF/image backgrounds, preprinted stationery, page numbering and multipage pagination. Every supported layout is editable without app source changes. |
| AD-14 | Primary AI creation is credential-free design → self-contained prompt → external LLM chosen by user → paste/upload JSON → validate/PDF preview → edit/save/publish/assign. Include schema, registry, rules/example and repair-prompt generator; no provider keys/jobs/API/paid service dependency. E1 direct integration is optional. |
| AD-15 | Encrypted backup/restore must preserve drafts/versions/assignments, all immutable assets/dependencies, contexts/history/pointers, original/revised PDFs/hashes and materialization states; restored history is independent of current assignments. Retain supported old formats/private paths. |
| AD-16 | HIST-01 through HIST-17 are release blocking. Keep existing money, numbering/idempotency, exactly-three document relationships, authentication, permissions/audit and firm isolation unchanged. |
| AD-17 | Narrow UI test correction explicitly selects its synthetic external OCR mode; production local OCR defaults/behavior and unrelated changes remain unchanged. |

#### Deliverables and mandatory-review coverage

| Review requirement / output | Updated specification |
| --- | --- |
| Current map/lifecycles, revised architecture, renderer/editor roadmap | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Final preservation policy, immutable layout/context/artifact layers | ARCHITECTURE section 6; [MIGRATION-AND-ROLLBACK.md](MIGRATION-AND-ROLLBACK.md) |
| Exact field sources, pinned complete contexts and inherited revisions | [FIELD-REGISTRY.md](FIELD-REGISTRY.md) |
| Initial schema and complete mandatory extension roadmap | [TEMPLATE-SCHEMA.md](TEMPLATE-SCHEMA.md) |
| Original/latest/history, reapply preview/confirm, artifact retry, baseline batch and no-key AI exchange APIs | [API-CONTRACT.md](API-CONTRACT.md) |
| Database/artifact state/lease/crash lifecycle, retention/purge and backup/restore | [MIGRATION-AND-ROLLBACK.md](MIGRATION-AND-ROLLBACK.md) |
| All HIST-01–HIST-17 and baseline results | [TEST-MATRIX.md](TEST-MATRIX.md) |
| Nontechnical historical-print/reapply/baseline and prompt/repair/import guidance | [USER-GUIDE.md](USER-GUIDE.md) |
| Approved decisions, readiness, remaining risks and phase status | This document |

#### Phase 0 revised baseline (historical results)

Windows/PowerShell, Node v24.13.0, npm 11.6.2; installed headless Chrome for UI.
Tests use randomly named isolated databases, synthetic users/documents, temporary
private storage and intended test OCR fixture servers. Native OCR uses the existing
bundled sample/runtime. No production database, baseline operation, history purge
or active-installation backup/restore CLI was used.

| Command | Actual result on 2026-12-13 |
| --- | --- |
| `npm test --workspace server` | PASS: 23 tests, 0 failures, including auth/authorization, money/PDF/editor/business and encrypted backup/empty-target restore checks. |
| `npm run typecheck` | PASS: frontend and backend. |
| `npm run build` | PASS: frontend production build and backend emitted build. |
| `npm run test:ui` | PASS: default command, no shell OCR override; full real-API/synthetic-OCR acceptance. |
| `npm run test:ocr` | PASS: 1 native OCR integration test; worker/token/sample extraction/shutdown, separate from the UI synthetic-mode fix. |
| Documentation content/diff review | Eight documents updated; schema example/link/coverage checks and unrelated-change preservation reviewed before completion. |

Original Phase 0 default UI failure is retained in TEST-MATRIX as a pre-correction
result. It omitted OCR_MODE while configuring external mock URL/token; app-only
imports did not start a local worker. The authorized correction adds exactly
`OCR_MODE: "external"` in the harness before imports. The rerun of the default
command passed. Production OCR settings and implementation were not changed.
Sanitized error-log lines from deliberate negative tests do not indicate failed
tests. Physical printer/public HTTPS/cPanel checks are NOT RUN in this local review.
These rows record Phase 0, not Phase 1 test results. HIST-01–HIST-17 still require
operational preservation functionality and remain NOT RUN.

#### Phase 1 implementation and final report

##### Implementation summary and architectural decisions

One browser-safe Zod foundation supplies schema v1, field registry v1, print contract
v1, shared API DTOs, validation codes/paths/block IDs, prompt/repair contracts and
synthetic fixtures. Zod 4.6.7's native draft-2020-12 export is verified without a new
dependency. Domain-separated canonical serialization v1 preserves array order/exact
decimal strings and sorts object keys; UTF-8 SHA-256 runs only in the server hash
service. No schema v2/v3 capability is implemented prematurely.

Pure validators preflight untrusted JSON before recursive parsing and distinguish
shape/semantic validation from database ownership/authorization. First-save,
ordinary edit, reapply, draft and legacy-baseline provenance are represented and
checked. Exact comparison with supplied authoritative values never calculates or
repairs financial records. Pairwise inheritance guards keep pinned presentation
for edits and preserve ID/number/values on reapplication. Actual save enforcement,
snapshot persistence and artifacts are deferred to their approved phases.

##### Files created

| File | Purpose |
| --- | --- |
| `server/src/shared/document-studio/primitives.ts` | Versions, types, bounds, decimal-string validation, structured safe issues and passive JSON preflight. |
| `server/src/shared/document-studio/field-registry.ts` | Read-only field kinds/types/formats/scopes/classification and visibility checks. |
| `server/src/shared/document-studio/template-schema.ts` | Strict discriminated v1 block/page/theme schema and whole-layout semantic validator. |
| `server/src/shared/document-studio/print-contract.ts` | Canonical legacy/custom/draft/history contexts, authority comparison and inherited revision checks. |
| `server/src/shared/document-studio/api-contract.ts` | Pure request/identity/hash/artifact-state DTOs; no routes. |
| `server/src/shared/document-studio/canonical.ts` | Deterministic validated domain serialization with no Node-only imports. |
| `server/src/shared/document-studio/json-schema.ts` | Native generated external schema and explicit nonrepresentable semantic rules. |
| `server/src/shared/document-studio/prompts.ts` | Credential-free self-contained design and sanitized repair prompts. |
| `server/src/shared/document-studio/fixtures.ts` | Valid/invalid four-kind synthetic layouts, legacy/custom and long contexts. |
| `server/src/shared/document-studio/index.ts` | Shared public library exports. |
| `server/src/services/document-studio-hash.service.ts` | Server-only SHA-256; no production caller added. |
| `src/document-studio.ts` | Frontend re-export of the authoritative shared definitions. |
| `server/tests/document-studio.test.ts` | 20 pure-contract S1/S2/S3, prompt/API/security tests; no DB or network. |

Files modified in Phase 1: all eight `docs/smart-document-studio/*.md` documents.
All pre-existing tracked production/test/package changes remain unchanged; no
existing tests were modified to conceal regressions. No production migration added.

##### Validation/security and acceptance evidence

- Strict unknown-property/version/kind/font/color/format/binding rejection;
  one items table, required content, unique IDs, node/depth/string/JSON budgets.
- Finite page/region/image/column bounds and passive literal restrictions.
- Prototype/accessor/function/cycle/sparse-array rejection before parsing;
  no evaluation, external URL resolution, expression engine or network request.
- DC policy checks cover field blocks, tables, totals and bands. A caller policy is
  not proof of permission; later server code must obtain it from authorized context.
- Decimal string precision/maximums preserved; authoritative comparisons reject
  supplied mismatches without repairing or summing. Shape alone cannot prove truth.
- Context origin/parent/original, dependency/hash links and inheritance tested.
- Canonical serialization/hash determinism, key-order equivalence, array/decimal
  sensitivity and official JSON Schema export consistency exercised.
- Browser/backend share actual types and schema instances; server hash is excluded
  from browser exports. A separate strict TypeScript test-file compilation checks
  the cross-boundary type assignments, in addition to normal app/server checks.
- Prompt builders include official schema/registry/rules/synthetic examples and
  never query records. Repair output omits caller messages, values/raw JSON and IDs;
  unknown paths collapse to `$`. Human design text remains explicitly user-supplied:
  it cannot be guaranteed free of PII, so the UI must warn users in Phase 4.

Phase 1 tests are recorded in TEST-MATRIX.md. Existing baseline suites still run
with isolated generated databases/private storage. The first concurrent UI run hit
a 15-second initial-page navigation timeout; it was rerun alone, without changing
the harness/timeouts, and both outcomes are reported. No failed run is concealed.

##### Limitations, deviations and readiness

No functional scope deviation: filenames consolidate prompt contracts in
`api-contract.ts` and pure prompt utilities in `prompts.ts` rather than adding an
unused network-facing service. Additional provenance fields `printSnapshotId`,
`originalPrintSnapshotId`, draft captureKind and nullable reason make the approved
original/history policy explicit. Built-in dependency/renderer tags are contract
identifiers, not a claim that a new renderer/font-byte pinning implementation exists.

Generated JSON Schema cannot enforce all semantic/runtime policy rules. The test
suite independently checks its emitted keyword subset on representative fixtures;
this is not certification with every external LLM/JSON Schema implementation.
Actual ownership, permissions, binary hashes/media decoding, font measurement,
publication/persistence, PDF materialization, editor/import screens and authenticated
prompt endpoints remain unimplemented. Contract/data tests do not pass HIST tests.

At Phase 1 completion, its recorded checks were complete and Phase 2 had not yet
started. Phase 2 was required to reuse guarded validators, perform real
ownership/authorization and preserve these immutable contract boundaries.

#### Remaining implementation risks and decisions

| Item | Remaining work / when it matters |
| --- | --- |
| Artifact storage and hosting | Profile finite CPU/memory/page/time/size budgets; verify exclusive immutable writes, file flushing, lease fencing and crash reconciliation on actual hosting before Phase 3 release. No promise of unattended progress without requests. |
| PDF composition and backgrounds | Select/test a passive bounded library/adapter; PDFKit alone does not establish existing-page import. Composition of ready historical members is a Phase 3 gate, PDF backgrounds a Phase 5B gate. Do not replace the authoritative PDFKit layout engine. |
| Fonts, licensing and language coverage | Select safe immutable font formats and test shaping/embedding/metrics. RTL and multilingual typography are mandatory Phase5A scope; select and verify the language corpus, including Urdu/Arabic shaping. Mandatory page sizes/orientations remain settled. |
| Existing pre-Studio data | Original appearance is inherently unknown. Explicit baseline captures must be labeled honestly; define UX for unpreserved records without automatically rebinding them to custom templates. |
| Destructive history purge details | Existing permanent deletion must protect history. A future separately approved purge needs an exact dependency plan/confirmation/recovery procedure; no automatic deletion or default expiry is permitted meanwhile. |
| Existing legacy precision behavior | Characterize Number formatting/fallback without changing financial formulas. Any independently verified financial defect needs a separately approved correction. |
| Optional E1 endpoint policy | Defer provider URL allowlist/SSRF/secret/job details until E1 is requested; cannot block the primary AI prompt workflow or Phase 1. |
| Mandatory Phase 5A language acceptance | RTL and multilingual typography, mixed-language layouts and immutable font embedding remain required by Phase4 authorization. Define/test Urdu/Arabic shaping in the language corpus; none is certified by v1/Phase1. |
| Proposed later administrator enhancement | Storage-usage reporting for immutable assets/artifacts and pending/failed materialization backlog; separate later scope, never an automatic history-deletion policy. |

These are implementation/release risks for the relevant later phase, not unresolved
freeze-boundary, AI-credential or final-editor-scope questions. The reviewed
foundation was ready for Phase 2 review at that point. The current Phase 2 report
is above; passing baseline checks is not a claim that the
unimplemented Studio or HIST acceptance suite already passes.
