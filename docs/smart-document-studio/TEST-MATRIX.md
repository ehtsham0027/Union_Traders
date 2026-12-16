# Smart Document Studio - Test matrix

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

## Phase 5B — verification additions

New suites: `studio-v3.test.ts` (strict upgrade, passive security, 64-case kind/format/orientation/mode matrix, deterministic bytes, multipage/final/specific-page selection, transformed image backgrounds, missing dependencies and offset overflow); `studio-v3-overlay.test.ts` (conditions, dynamic totals, stamp/signature assets in both modes and Letterhead comparison); `studio-v3-library.test.ts` (isolated owned upload/copy/import/publication, immutable v1/v2 history, mode inheritance, explicit reapplication and encrypted empty-target restore).

`inspect-studio-v3-pdfs.py` uses independent PDFium raster/character boxes, MuPDF logical RTL extraction, embedded font inspection, notdef-glyph checks and pypdf traversal of nested form XObjects for standard ActualText. Parser warnings fail inspection. It checks all 64 matrix PDFs and multipage/rotated-image samples; first/continuation/final labels and page-2 suppression are inspected independently. Sample outputs include raster pages and a contact sheet. Letterhead is separately inspected for page-edge glyph clipping.

`STUDIO_V3_UI_ONLY=true npm run test:ui` exercises Chrome rendering of real server PDF bytes and canvas ink, source page selection, zoom/navigation, v2-to-v3 upgrade, rejected/accepted upload, drag/undo/redo, numeric geometry, mapping, full/preprinted PDF review, publication, assignment, original history and confirmed reapplication. Existing Phase 5A and Phase 1–4 browser assertions are also rerun. Accepted Phase 5A samples are preserved: regression outputs now go to `.tmp` unless an explicit output path is selected.

See [Phase 5B delivery](PHASE5B-DELIVERY.md) for exact final commands, results and artifact links. Expected rejected requests appear as API error log lines in negative tests; they are not test failures. Generated databases/private directories are isolated and removed by their test harnesses.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A verification ? 2026-12-14

The implementation adds `studio-v2.test.ts`, `studio-v2-library.test.ts`,
`studio-v2-fixtures.ts`, `studio-v2-ui-acceptance.mts` and
`inspect-studio-v2-pdfs.py`. The existing Phase 1?4 suites remain enabled. The v1
export comparison now explicitly names `v1TemplateStructureSchema`, because the
canonical runtime template schema discriminates both versions; its independent
structural evaluator and all existing rejection assertions remain intact.

| Requirement | Evidence |
| --- | --- |
| v1 compatibility and history | Full existing server/Studio suites; independent v1 upgrade source/hash/version/ready-PDF checks; explicit v1?v2 reapplication |
| Deterministic upgrade | Four kinds, repeated byte-identical output, independent draft identity, idempotent retry, stale revision |
| Fixed geometry | UI mouse drag, corner resize, numeric edit, keyboard arrows, undo/redo; negative/out-of-page/overlapping geometry rejection |
| Formats | 4 kinds ? A4/A5/Letter/custom ? portrait/landscape = 32 real multilingual PDFs |
| Page layouts | First/continuation canvas screenshots, repeated table headers, known page counts, last-only totals |
| Custom fields | Static/firm/document/item typing, defaults, required values, date validity, choices, snapshots and item columns |
| Declarative conditions | Present/eq/neq, any/all structure, wrong type/unknown reference/executable AST rejection, output hidden/shown |
| Fonts | Metadata, byte limits, SFNT signature/truncation/embedding restriction, ownership, parser worker, immutable copy/import/backup |
| RTL | Arabic GSUB contextual joins; Urdu and mixed Latin/digit runs; logical MuPDF extraction plus standard ActualText |
| Images | Stamp and signature dependencies, missing-byte rejection, upload/reference authorization and retention |
| Pagination | 100-row output, tall row split, no missing Long/word tokens; bounded failure on overflow/missing glyph |
| Independent PDF review | PDFium rasters and glyph boxes; MuPDF glyph IDs/extraction; pypdf font/ActualText object inspection; contact sheet reviewed |
| Business constraints | Read-only DECIMAL bindings and unchanged calculations, default DC suppression; retained Phase 1?4 regressions |

Final exact commands/results are recorded in the Phase 5A delivery record in
[IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md) and
[samples/phase5a/README.md](samples/phase5a/README.md). Logs are copied into the
sample bundle. UI tests use real API sessions with synthetic users and a disposable
DB. Native OCR is exercised separately. No production installation or down migration
is used by these tests.

The first regression run passed 91/93 tests: two generated-schema test failures
identified the need to keep the v1 export comparison explicit. A v2 long-row test
initially used a fixture that fit one page, then incorrectly counted phrases spanning
PDF stream line boundaries; the corrected A5 fixture verifies both independent word
counts and multipage output. The final focused browser check waits for responsive layout settling before measuring document width; an initial immediate assertion raced the viewport transition. The initial v2 ownership harness logged in a reader
with the admin cookie, invalidating that session; it now explicitly signs the admin
back in before continuing. These failures were investigated and are not concealed.

PDFium's raw extractor returns visual RTL order; pypdf's default bidi heuristics
also vary for positioned text. Logical extraction acceptance uses independent MuPDF
plus the PDF's standard ActualText and ToUnicode. This is a reader-compatibility
limit, not a claim that every third-party extraction algorithm is certified.

No public HTTPS, production cPanel, physical printer or third-party human linguistic
certification was performed. Phase 5B and Phase 6 have no implementation or acceptance
claim in this delivery. Earlier phase matrices follow.

---

### Test matrix and release gates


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

#### Phase 4 verification - 2026-12-13

All DB/browser runs use generated synthetic databases/private directories. Tests use no active installation/data; the separate existing dev watcher auto-migration
is reported above. Navigation/action timeout stays15s; previous
assertions remain. Initial development attempts and corrections are recorded here,
not silently represented as passes. Final suite results will be recorded below.

| Command / attempt | Actual result |
| --- | --- |
| Initial backend typecheck | FAIL: Row projection typing, optional encryption-key typing and inferred item array; corrected explicit types/asset fields. |
| Initial frontend typecheck | FAIL: TemplateMetadata imported from client module without re-export; corrected the shared type export. Subsequent full typecheck PASS at that revision. |
| Initial `npm test --workspace server` after integration, before new authoring file | PASS:86 original Phase3 regression tests,0 failures. |
| `node --import tsx --test tests/studio-editor-model.test.ts` | PASS:1 test covers all four kinds, roundtrip, insertion/deletion, fresh clone IDs, bounded undo/redo/branching and unsupported schema rejection. |
| First `studio-authoring.test.ts` | FAIL:2 pass/3 fail including parent. New test used a nonexistent transaction path; changed to actual records/bills route. Expiry test exposed MySQL zero-date parsing: changed expiry validation to fail closed for invalid dates. |
| Second authoring test | FAIL:3 pass/2 fail including parent. Role-change invalidates existing auth session401; corrected expected behavior from403, preserving the denial. |
| Third authoring test | PASS:5 tests at that revision. |
| Expanded authoring test with reapply batch/backup restore | PASS:7 tests,0 failures;49057ms. |
| First default browser run with Studio | FAIL in new duplicate-text assertion: block label is part of text content. Use the actual block locator, preserving expected duplicate count2. Existing acceptance reached Studio. |
| Studio-only second run | FAIL in immediate viewport assertion during existing shell/modal transition; wait for the same no-overflow condition within unchanged15s timeout before asserting. |
| Studio-only third run | FAIL at AI document-kind exact accessible label; add explicit accessible label and use it. Editor/responsive/conflict/publication/assignment/prompt/repair checks had passed. |
| Studio-only fourth run | FAIL on save action after source HMR during the test; stable source and toolbar scroll clearance/sticky positioning applied before rerun. No timeout/assertion relaxation. |
| Studio-only fifth run | FAIL: test-created record was inserted through a Node API client, so the browser workspace had no change event. Test now sends the same business-records-changed event as application saves. |
| Studio-only sixth run | PASS: full Studio editor/library/AI/preview/conflict/history/reapply/baseline interactions, responsive viewports and unsaved navigation denial. |
| First expanded default browser run (copy/archive/export/version restore added) | FAIL: restore request could update/reopen the versions dialog after a user closed it. Dialog is now non-dismissible while the operation is busy; existing assertions and15s timeout unchanged. |
| Second expanded default browser run | FAIL in original tax fallback assertion: implicit first-firm selection did not select FirmA, whose16% settings the assertion requires. Fixture now explicitly selects FirmA; expected8.12/1.12 and financial code remain unchanged. |
| Third expanded default `npm run test:ui` | PASS: full existing browser regression plus Studio; editor/library/AI/image/preview/conflict/unsaved navigation/responsive/publication/assignment/copy/archive/export/version restore/history/baseline/reapply. Exit0; intentional API failure/conflict scenarios log safe errors. |
| Final strict test-file check, first attempt | FAIL: frontend editor model's extensionless import is valid for Vite but not NodeNext test compilation. Added explicit `.js` extension to the same browser-safe contract; no behavior change. |
| Broader strict check including original browser harness | Initial FAIL: seven existing untyped callbacks were exposed by checking this older file explicitly; added DOM/Error/URL annotations only, with behavior/assertions unchanged. Final broader check PASS with the original browser harness included. |
| Final strict test-file check | PASS: `node node_modules/typescript/bin/tsc --noEmit --strict --module nodenext --target ES2022 --esModuleInterop --skipLibCheck server/tests/studio-authoring.test.ts tests/ui-acceptance.mts tests/studio-ui-acceptance.mts tests/studio-editor-model.test.ts --allowImportingTsExtensions`. |
| Final `npm run typecheck` / `npm run build` | PASS: frontend/backend typecheck and production builds. Final rebuild after image-import completion also PASS; Vite warns about644.19kB main chunk and removes dependency annotation comments; build exit0. No warning limit or assertion changed. |
| Independent PDFium inspection of saved browser PDFs | PASS:3 PDFs; actual glyph/page bounds, nonblank first/middle/last rasters and all100 numbered multipage preview rows. `samples/phase4/pdf-inspection.json`:4-page editor preview,1-page proposed reapplication and1-page baseline. |
| Final `npm test --workspace server` | PASS:93 tests,0 failures/skips/cancellations;194176ms, including all86 Phase3 tests plus7 authoring/plan tests. |
| Final `npm run test:ocr` | PASS:1 native integration test,20769ms; private startup/authentication/extraction/review/shutdown. |
| Focused Studio rerun with comparison readiness assertions | PASS: exact current/proposed PDF comparison and per-document confirmation enabled only after required current bytes are available. |
| Final focused Studio rerun with AI image placeholder upload/remap | PASS: real local upload/ownership/remapping into an independent imported draft; all Studio flow checks repeated successfully. Exit0. |

| Phase4 acceptance group | Executed evidence / boundary |
| --- | --- |
| Editor | All four kinds in model/real server preview; insertion/deletion, nested fresh IDs, schema rejection, bounded undo/redo, duplicate, keyboard copy/paste/save, table/row controls, field search and image upload; browser desktop390/768/1440 overflow checks and screenshots. |
| Draft safety | Real revision conflict409; local text retained, explicit reload and independent recovery action; unsaved navigation cancellation tested. Revision-aware explicit saves replace autosave. |
| Library | Actual create/edit/rename/copy/archive/export/immutable-version restore, page/search/kind/firm controls; publication PDF review and distinct assignment. Cross-firm copying/dependency ownership remains covered by Phase2/3 integration tests. |
| AI exchange | Official self-contained prompt; malformed JSON errors and sanitized repair prompt; independent import and local image-placeholder upload/remap. No provider/network call/credentials/private records. Synthetic prompt/repair/import/export files saved. |
| History | Actual original/latest/exact metadata and selected ready PDF; permissions, integrity/no-regeneration and missing-original denial retained in Phase3 regressions. Browser original remains disabled for baseline-only record. |
| Baseline/reapply | Real proposed PDF and current comparison, required reason/warning, per-document review/token confirmation, immutable append and null baseline original. Two-document baseline/reapply progress/resume, concurrent retries, wrong token, expiry, changed source and foreign firm tested through actual APIs/DB. |
| Authorization | Current active actor/role, own plan, firm/document/version/image checks; employees denied authoring/plans/preview, allowed only permitted history/output. Role change invalidates current session401. |
| Recovery | Preview/context corruption rejected; backup/empty restore preserves confirmed progress and expires unconfirmed plans with audit. Existing artifact leases/fencing/historical ready-byte recovery remain covered. |
| Future release gates | Actual shared-host worker/filesystem/quota, process/power interruption, complete disaster/upgrade rehearsal and final HIST release acceptance NOT RUN here; remain Phase6. RTL/fonts/fixed positions/custom fields/backgrounds remain mandatory5A/5B. |

The new browser script saves working editor desktop/mobile, library, PDF preview,
revision conflict, publication review, AI repair, print-history and confirmation
screenshots plus synthetic prompt/repair/import examples under `samples/phase4/`.
Only actual successful steps generate evidence; unfinished paths are not certified.
Focused STUDIO_UI_ONLY iterations skip old commercial assertions; only the default
command certifies the full regression. The harness now labels focused-only output
explicitly, rather than reusing the old full-suite success text.
Plans are tested through real authenticated APIs/MySQL and actual rendered previews;
no fake PDF/UI success or mocked preservation path is used.

#### Phase 3 verification (2026-12-13)

Windows/PowerShell, Node24.13.0/npm11.6.2. All database tests create random synthetic
databases/private directories and separate empty restore targets. Active installation
was not started, migrated, reset, captured or backed up. All samples are synthetic.
Browser runs are independent of other resource-intensive checks, with the original
15s navigation timeout/assertions. The original PDF service and old migrations remain.

| Command / attempt | Actual result / correction |
| --- | --- |
| Pure `runPdfWorker` synthetic smoke | PASS: actual1-page parsed PDF. |
| Focused `node --import tsx --test server/tests/document-studio-library.test.ts server/tests/business.test.ts`, first attempt | FAIL:13 pass/3 fail including parents. PDFKit package metadata subpath was not exported; changed application metadata lookup to the installed package path. |
| Same focused command, next attempt | FAIL:13 pass/3 fail. New pre-lock firm resolution lost original validation fields; restored schema validation first. Employee404 expectation became outdated after real publication; changed to assert metadata-only access and subsequent revocation. |
| `node --import tsx --test server/tests/studio-renderer.test.ts`, initial sample run | FAIL:6 pass/2 fail including parent. Composition test assumed every page Contents was an array; actual valid PDF has a stream or array. Corrected verification to compare both forms. Rendered samples themselves passed. |
| `node --import tsx --test server/tests/print-preservation.test.ts`, first attempt | FAIL:14 pass/2 fail including parent. Concurrent directory change/create revealed master/firm lock inversion; reconciled ordering and current reads. |
| `npm test --workspace server`, first full attempt | FAIL:81 pass/1 fail of82. Concurrent quotation retry saw an old repeatable-read view after waiting; current locking read fixed the saved-quote lookup. |
| `npm test --workspace server`, expanded run | FAIL:84 pass/2 fail of86 including renderer parent. Page limit correctly rejected100+ pages, but Node's assert.rejects predicate returned the error string instead of boolean true. Tightened assertion to exact status/message equality. |
| `npm test --workspace server`, subsequent full runs | PASS:86 tests/0 failures, twice, before final selector/engine/resource additions. Final current-source result recorded below. |
| Final current-source `npm test --workspace server` | PASS:86 tests,0 failures/skips/cancellations;154877ms. |
| Explicit strict test-file check | PASS on final TypeScript source. Command: `node node_modules/typescript/bin/tsc --noEmit --strict --module nodenext --target ES2022 --esModuleInterop --skipLibCheck server/tests/studio-renderer.test.ts server/tests/print-preservation.test.ts server/tests/document-studio-library.test.ts`. |
| `npm run typecheck` / `npm run build` | PASS on final source: frontend/backend type checks, Vite production build and emitted backend. |
| `npm run test:ocr` | PASS:1 native private startup/authentication/extraction/review/shutdown integration test. |
| `$env:UI_TEST_COLD_START='true'; npm run test:ui`, first run | FAIL later at line79 with503 from two overlapping render jobs; initial navigation succeeded after readiness fix. Added bounded4-slot admission queue, retaining2 active workers and finite deadlines. |
| Same forced-cold command, rerun | PASS: full real-API browser acceptance with forced dependency re-optimization and unchanged timeout/assertions. |
| Default `npm run test:ui` on final source | PASS: full real-API browser acceptance; exit0. Logged API failure belongs to the intentional failure/recovery scenario; all assertions passed. |
| `BuildTrack_OCR_V2_4_FINAL\.venv\Scripts\python.exe server/tests/inspect-studio-pdfs.py docs/smart-document-studio/samples/phase3` | First complete14-PDF inspection FAIL: existing letterhead clips at right edge. Final inspection PASS for8 custom PDFs (strict glyph bounds,100-row completeness, page/raster checks) and3 original/preserved built-in pairs (identical pixels/clipping issues).14 PDFs total. Existing letterhead defect remains explicitly recorded in visual-validation.json; built-in cleanliness is not claimed. |

The cold-start diagnosis distinguishes listening from ready: Vite's socket can
listen before dependency scanning/optimization and the React static graph finish.
The harness now awaits scan processing, entry warm-up, static-request idle and
optimized/discovered processing promises before creating/navigating the browser.
No fixed delay, timeout increase, assertion suppression or production startup change.

Compiled production worker smoke also PASS: emitted JS rendered/parsed a1-page1848-byte synthetic PDF without application/database startup. Visual review opened the short bill, middle/last pages of its64-page stress fixture and original letterhead raster. Custom content is visible; existing letterhead right-edge clipping is confirmed. All custom layouts retain strict no-clipping checks; built-ins require exact pixel and clipping-coordinate parity. No original renderer change was made to pass this phase.

| Applicable Phase 3 gate | Executed backend evidence |
| --- | --- |
| H1 | Three contexts/pending rows atomically; one standalone quote; conversion retains quote head; source/commercial identity and numbering unchanged; idempotent retries reuse originals; snapshot/pending triggers roll back full graph; delete/restore preserves all heads. |
| H2 | Publish/assign V2 after V1 save; old pending/ready versions remain pinned; new saves use V2. Firm/name/logo/settings/currency/customer/catalogue changes cannot refresh saved output; ordinary edits inherit pins. |
| H3 | Real internal reapplication PDF preview/hash/reason/confirmation and immutable append; original retained; archive preserves pending/ready output; unsupported pending engine fails clearly. Full Phase 4 token/batch/history UI is not claimed. |
| P1 | All4 kinds, all v1 blocks,3 fonts, short/100-row/multipage/tall/1000-row cases, word wrapping, relative widths, actual page counts/repeated headers, bounds non-overlap, independent PDFium glyph/text/raster checks,100-page error and aggregate image budgets. Unsupported glyph/atomic geometry/band/column failures are structured. |
| P2 | Default DC hides financial text; policy-gated fields rejected; current policy required during import/publish/activation. Policy changed during actual publication validation conflicts. Captured hidden policy survives later firm changes. |
| Publication/concurrency | Actual PDFs parsed before operational insert; pending candidates untouched; no automatic assignment; concurrent keyed publication one identity; draft/policy-change recheck conflicts; assignment/no-row/firm/settings races yield one consistent capture set; quote retry current-read regression preserved. |
| Durable recovery | Concurrent materialization one attempt; expired lease reclaimed; stale ready commit0; exclusive overwrite rejected; interrupted promoted attempt retained separately; real storage obstruction and missing asset become durable failures; explicit retry retains business/print IDs; ready missing/corrupt files409 without regeneration. |
| Composition | Verified source page content streams copied unchanged/in order; ready byte hashes unchanged; mixed pinned versions and exact per-member selections; no draw/rerender of ready members. |
| Security/retention | Current session/role/firm/print/export checks; foreign snapshot/document IDs rejected; original cannot be overridden by baseline/latest; full linked purge guard and restrictive FKs; captured assets retained. |
| Migration/recovery | Populated earlier business and Phase 2 library rows preserved by additive migration; no auto history capture. Encrypted v4 empty-target restore preserves contexts/heads/refs/ready bytes/hashes and pending/failed metadata, clears process leases, and printing survives changed current assignments; v2/v3 compatibility fixtures. |

##### HIST release coverage (backend evidence, not full-release sign-off)

| HIST | Phase 3 evidence / remaining gate |
| --- | --- |
|01/02 | Backend PASS: V1 preserved, V2 new-save pin; release/UX hardening remains later. |
|03 | Backend immutable version/draft-from-version PASS; visual editor unavailable until4. |
|04/05 | Backend brand/master changes and byte retention PASS; broader language/visual corpus remains later. |
|06/07 | Backend archive/history and referenced dependency restriction PASS; full history UI later. |
|08 | Backend ordinary/presentation edit inheritance/original access PASS; original/latest/history controls later. |
|09 | Internal SA/reason/hash/actual preview/confirmation append foundations PASS; expiring server plans and complete explicit reapply UX remain4. |
|10 | Ready bytes bypass engine metadata changes PASS; actual release/host renderer-upgrade rehearsal remains6. |
|11 | Backend v4 backup/empty restore/byte hashes/current-assignment independence PASS; operational disaster/host rehearsal remains6. |
|12 | Backend injected failures/leases/retries/no duplicate business saves PASS; full recovery UI remains4. |
|13 | Built-in setting/format pins and original/preserved visual parity PASS; full host visual corpus remains6. |
|14 | Backend passive composition/page preservation/mixed pins PASS; full history-selection UI remains4. |
|15 | Backend assignment/default/firm/settings lock races PASS; larger multi-process host load remains6. |
|16 | Current cross-firm direct history/snapshot/materialization/output authorization PASS; baseline batch API/UI not present. |
|17 | Explicit single-document baseline foundation/source conflict/no original substitution PASS; resumable batch plans/cursors/confirmation/UX deferred4. |

Complete HIST-01..17 release acceptance is **PARTIAL**, not marked complete while
required later UI/host work is missing. Shared-host worker/heap/native-buffer limits,
hard-link/fsync behavior, true process/power interruption and full deployment
upgrade/recovery are **NOT RUN** here. Local tests simulate claim/storage interruption
states without claiming a real power-loss experiment. All older results below are
historical snapshots of earlier phases, not current capability/test counts.

#### Phase 2 execution (historical, 2026-12-13)

Windows/PowerShell, Node24.13.0/npm11.6.2. New tests use generated
`uts_studio_test_<random>` databases, separate empty restore targets and temporary
private directories. No active application start/migration, production database,
real customer data or operational history capture was used. All installation data
is testing data per the owner. Browser acceptance ran independently of other
resource-intensive commands; no assertions or timeouts were weakened.

| Command / acceptance | Actual result |
| --- | --- |
| `node --import tsx --test server/tests/document-studio-library.test.ts` (initial focused run) | PASS:14 tests at that revision. |
| `npm test --workspace server` (first Phase 2 full attempt) | FAIL:42 pass/2 fail. New harness used cwd-relative `server/server/migrations`; old business rehearsal dropped baseline firm tables despite new protecting FKs. Fixed test paths and moved baseline down/up to its own empty DB with assertions retained. |
| `npm test --workspace server` (next full run) | PASS:57 tests. |
| `npm test --workspace server` (final, after further security/recovery cases) | PASS:58 tests,0 fail, including15 Studio tests. |
| `npm run typecheck --workspace server` (first implementation attempt) | FAIL: wrong generated-schema export name, implicit version-row type, asset-row type mismatch. Corrected before regression verification. |
| Explicit strict test-file check (first attempt) | FAIL: pngjs test fixture passed a plain object where installed types require PNG. Replaced with a real PNG fixture instance. |
| `node node_modules/typescript/bin/tsc --noEmit --strict --module nodenext --target ES2022 --esModuleInterop --skipLibCheck server/tests/document-studio-library.test.ts` (final) | PASS. |
| `npm run typecheck` | PASS: frontend/backend, including final rerun. |
| `npm run build` | PASS: Vite production build and emitted backend, including final rerun. |
| `npm run test:ui` (first independent Phase 2 attempt) | FAIL: unchanged15s `page.goto` initial load timeout at line35 while Vite reported dependency re-optimization after lockfile changes. |
| `npm run test:ui` (independent unchanged retry) | PASS: full existing real-API browser acceptance. No Studio UI is claimed. |
| `npm run test:ocr` | PASS:1 native bundled private OCR authentication/extraction/review/shutdown integration test. |

| Phase 2 gate | Executed evidence / scope |
| --- | --- |
| L1 | PASS for persistence: four kinds/multi-firm create/list, strict import/export/manifest roundtrip, draft concurrency409, idempotent concurrent retries and changed-payload conflicts, immutable staged canonical versions/hashes/dependencies, unique concurrent ordinals, draft-from-version, same/cross-firm copied image bytes/IDs, archive restrictions and audited assignment revisions. Operational publish/custom assignment correctly503, not an end-to-end custom PDF pass. |
| L2 | PASS for current surface: session, employee author/publish/import/copy/archive/save/assign/export/upload denials; scoped counts before pagination; no draft/pending metadata or private assets; foreign firm/version/kind ownership rejected; revoked actor/firm retry denied. No jobs/providers exist. |
| L3 | PASS: actual PNG/JPEG decode, wrong MIME/signatures/truncation/CRC/decoded dimensions, interlaced decompression bomb, >2MiB upload, SVG rejection, generated-path traversal rejection, byte hashes/private storage, referenced draft/published asset deletion protection, delete/reference races, failed-copy file/row cleanup on destination policy denial. No remote fetching/fonts/PDF backgrounds. |
| Populated synthetic migration | PASS: prior five migrations + existing calculated transaction/three documents/number reservations/version rows populated first, then new migration; exact existing rows unchanged. |
| Backup/restore | PASS: encrypted v3 full library/assets/ref/request restore into empty target, disk-byte hashes and row equality; nonempty target refusal; genuine encrypted v2 fixture restores a table and OCR-style PDF file. |
| Existing-layout regression | PASS: current preview/saved/combined PDF, financial/number/link/quotation/auth/OCR browser/backend tests. `legacy` is the existing renderer's internal identity, not production history. |

Applicable HIST-03 (archived versions/assets retained), HIST-06 (firm isolation and
assignment scope), HIST-07 (immutable layout/dependency identities), HIST-16
(library/asset recovery) are **PARTIAL, persistence portions only**. All complete
HIST-01..17 acceptance remains **NOT RUN / later-phase incomplete**; no preserved
print contexts, original/latest artifacts, PDF gate or history/editor UI exists.
Actual deployment filesystem and host resource-budget rehearsals are NOT RUN.
The older Phase 0/1 results below are historical, not current-suite test counts.

Phase 1 • Executed checks dated 2026-12-13. S1/S2/S3 and applicable pure-contract/
prompt tests are implemented; operational preservation HIST tests remain NOT RUN.

#### Safe baseline execution

Before running, inspect test harnesses: they override private data/configuration,
create random synthetic databases, and never point at the installed application's
database. Do not run operational backup/preflight/restore CLI against the active
installation as a substitute for isolated tests. Keep secrets out of test logs.

| Test / command | Result | Evidence / limits |
| --- | --- | --- |
| Server suite: `npm test --workspace server` | PASS — 23 tests | auth.test, authorization.test, business.test, editor-model.test, workflow-policy.test; 0 failures. Includes generated database and backup/restore assertions. |
| `npm run typecheck` | PASS | Frontend `tsc -b` and backend `tsc --noEmit`. |
| `npm run build` | PASS | Frontend production build and backend emitted build. |
| `npm run test:ocr` | PASS — 1 test | Existing bundled sample processed by native Python/Tesseract; private worker and token rejection verified. |
| Original Phase 0 `npm run test:ui` | FAIL — historical pre-correction result | Harness configured mock external URL but omitted OCR_MODE; default local mode had no worker. This result remains recorded, not erased. |
| Original Phase 0 explicit-mode diagnostic | PASS | `$env:OCR_MODE='external'; npm run test:ui` used the intended mock. |
| Revised Phase 0 default `npm run test:ui` | PASS | Authorized one-property harness correction explicitly sets OCR_MODE=external before app imports. Default command rerun passed the complete suite without a shell mode override. Production OCR defaults/code unchanged. |
| Physical printer / public HTTPS / cPanel deployment | NOT RUN | No production deployment or printer used in Phase 0. |
| Studio-specific tests below | NOT RUN | Future implementation only. |

The previously open default-command blocker is resolved by the narrowly authorized
test-harness correction and the actual successful default-command rerun. Other
existing working-tree changes are preserved. No Studio test result is implied by
this Phase 0 baseline pass; Phase 1 foundation results are separately recorded below.

#### Phase 1 executed checks

| Command / coverage | Result / boundary |
| --- | --- |
| `node --import tsx --test server/tests/document-studio.test.ts` | PASS: 20 new tests, S1/S2/S3, guarded validation, policy, provenance/inheritance, serialization/hash, generated schema, shared exports, prompt/repair and DTOs. No DB/network. |
| `node node_modules/typescript/bin/tsc --noEmit --strict --module nodenext --target ES2022 --esModuleInterop --skipLibCheck server/tests/document-studio.test.ts` | PASS: explicit frontend/backend shared-type fixture compatibility. |
| `npm test --workspace server` | PASS: 43 tests total (23 existing + 20 new), 0 failures; generated synthetic DBs/private temporary storage only. |
| `npm run typecheck` | PASS: existing frontend/server checks plus new shared library and frontend re-export. |
| `npm run build` | PASS: production frontend/backend compilation; no live schema changes. |
| `npm run test:ocr` | PASS: 1 native OCR integration test. Production OCR behavior unchanged. |
| First `npm run test:ui` while checks ran concurrently | FAIL: initial page.goto at ui-acceptance.mts:35 exceeded 15 seconds waiting for load. No application assertion was reached. |
| Isolated retry of `npm run test:ui` | PASS: complete real-API browser acceptance; harness, production logic and timeouts were not changed. |

S1 validates all block vocabulary and four document kinds, hostile/malformed
fixtures and stable errors. S2 compares authoritative values without calculations
and verifies history invariants as **data contracts only**. S3 verifies direct Zod
4.6.7 export and representative independent structural checks over the generated
keyword subset, plus hash/type compatibility. No new operational Studio service,
renderer, database table, asset ownership mechanism or historical PDF is implied.

#### Existing coverage to preserve

| Area | Current tests / characterization |
| --- | --- |
| Authentication | First admin key, login, cookie flags, profile/password changes, logout, expired/reset tokens, concurrent single-use reset and session revocation. |
| Authorization | Session boundary, role escalation rejection, firm IDs/lists/history/source/files, read-only action denial, print/export independence, revoked assignment retry, inactive users, rate limits, last-admin protection. |
| Commercial lifecycle | Canonical transaction + exactly three documents; manual/PO/quotation paths; idempotency, concurrency, number override/reservations, duplicate PO identity, independent quotation conversion, deletion/restore/purge. |
| Money | Decimal totals and precision validation, rounding/tax override rules, no adjustments; do not change expected results for Studio. |
| PDF | Literal HTML-shaped text, DC hidden financials, long descriptions/multipage repeated table headers, combined PDFs and generated file signatures. Text assertions do not establish all visual overflow cases. |
| Storage/recovery | Fresh migrations/cleanup upgrades on synthetic data; encrypted backup + restore to new empty database, upload bytes and revoked sessions, rejection of nonempty restore target. |
| Browser | Real API/synthetic records, manual/hybrid editor, default tax and OCR corrections/reruns/failures, preview/download, linkage, navigation, responsive sizes, permissions and recovery. |

#### Phase acceptance matrix

S1, S2 and S3 are implemented and PASS in Phase 1's pure-contract suite above.
All other rows below remain NOT RUN for their future implementation phases;
pure provenance schemas do not satisfy operational H/HIST preservation tests.

| ID / phase | Test scenarios | Acceptance |
| --- | --- | --- |
| S1 / 1 | Schema-valid examples, unknown versions/keys, malformed primitives, finite bounds, duplicate IDs, excessive depth/nodes, prototype keys and incompatible formats | One shared validator rejects unsafe input identically for editor/import/AI/render. |
| S2 / 1 | Decimal strings at supported boundaries, null optional fields, missing required saved financials, projection/typed mismatch | No silent financial repair or client authority; same stored values in every print mode. |
| S3 / 1 | Exported JSON Schema round trip and generated frontend contract | No divergent schema copies. |
| L1 / 2 | Create/edit/publish/archive/copy/import; concurrent draft save/publish; changed idempotent payload | Conflict-safe revisions and immutable published content; no duplicate versions. |
| L2 / 2 | Cross-firm template/version/asset/job IDs; forged assignment firm/kind; employee author/publish attempts | Denied server-side with no foreign content leak. |
| L3 / 2 | PNG/JPEG signature, decompression dimensions/bytes, path traversal, remote URL/SVG, referenced asset deletion | Bounded private storage; immutable referenced assets; no network asset fetch. |
| H1 / 3 | Save each document kind, quote conversion, shared edit, presentation-only edit, restore; inject snapshot/pending-row error | Same IDs/numbers/relationships/totals; first save captures context+pending atomically; ordinary edits inherit prior layout/configuration. |
| H2 / 3 | Change firm name/logo/settings/currency; publish/reassign template after save | Old revision remains unchanged. New documents' first saves pin new assignment; edits inherit existing pins. |
| H3 / 3 | Explicit reapply and historical reprint after template archive; unsupported pinned engine | New print revision only; old content retained; unsupported engine gives explicit error. |
| P1 / 3 | 1,000 lines, empty/long text, Unicode edge cases, tall rows, headers/footers, totals page break, signatures, invalid assets | No truncation, overlap or infinite pagination; clear bounded failures; approved fonts only. |
| P2 / 3 | Hidden DC financials in every block/table/band/export/preview path, including imported/AI templates | Policy cannot be bypassed by layout. |
| P3 / 3 | Mixed custom/legacy combined PDF, 1–4 IDs, invalid/missing member, cross-firm mixed authorization | Preserve order/member versions, authorize every ID, reject whole failed batch; no silent layout substitution. |
| P4 / 3 | Repeat same saved revision after engine/library update | Retrieve archived bytes/hash exactly; pinned engine strategy for uncached snapshot; no claim raw PDF bytes match across fresh renders with metadata changes. |
| B1 / 3 | v2 and new backup formats, templates + assets + artifacts + snapshots, interrupted/nonempty restore, tampered hashes | Fresh-target recovery preserves all references and private bytes; active database untouched. |
| U1 / 4–5 | Keyboard/pointer drag/resize/reposition, undo/redo, dirty guard, revision conflicts, responsive properties | Full flow/fixed/page/custom-field/background/stationery scope and authoritative PDF parity; no code changes per supported layout. |
| U2 / 4 | Import/edit/publish/assign/print without code changes; source errors and invalid custom assignment | Real saved results, no placeholder actions; recoverable errors and retained edits. |
| A1 / 1,4 | Design instruction → self-contained prompt → synthetic external LLM JSON pasted/uploaded → validate/PDF/edit/save/publish/assign, with no keys/config/jobs | Complete primary AI workflow without app-to-LLM API or paid service; schema/registry/rules/example included; validated independent draft only. |
| A2 / 4 | Malformed/unsafe JSON and repair prompt, cross-firm validation-report IDs, private data/asset bytes in prompt paths | Actionable safe repair guidance with official schema, no private lookup/content leak; corrected JSON re-enters the same validator. |
| A3 / E1 optional | Direct-provider SSRF/redirect/DNS, timeout/429, secret redaction, hostile response | Optional enhancement only; its absence/failure never blocks A1/A2 or core release. |
| R1 / 6 | Upgrade old/populated synthetic database, additive rollback before/after references, legacy regression | No money/number/relationship rewrites; compatible rendering during rollback. |
| R2 / 6 | Actual hosting memory/time/quota/concurrency, production cookies/HTTPS/proxy, restore rehearsal | Document measured limits and reject unsupported release. |

#### Mandatory historical regression suite — release blocking

All HIST tests below are **NOT RUN**: Studio functionality does not exist yet.
These are mandatory acceptance criteria, not illustrative optional tests. Implement
them during the indicated phases and rerun before core release; preserve exact
artifact hashes/bytes and assert no duplicate record/number side effects.

| ID | Required scenario and acceptance | Planned phase |
| --- | --- | --- |
| HIST-01 | Save Bill A with Template V1, publish/assign V2; Bill A still uses V1 and its preserved PDF bytes. | 3 |
| HIST-02 | Save Bill B after V2 assignment; Bill B captures V2, while Bill A is unchanged. | 3 |
| HIST-03 | Edit V1 through the editor; a separate draft is created and original published V1 JSON/hash remains immutable. | 2,4 |
| HIST-04 | Change firm name/address/logo; every saved PDF/context remains unchanged; replacement logo receives a new asset identity. | 3 |
| HIST-05 | Change catalogue prices/customer master values; old document values and artifact hashes remain identical. | 3 |
| HIST-06 | Archive Bill A's template; historical rendering/artifact download still works. | 2,3 |
| HIST-07 | Attempt to delete a referenced published version or asset; reject deletion and preserve bytes/reference graph. | 2,3 |
| HIST-08 | Edit existing bill remarks; append print revision inheriting pinned layout/configuration, preserve original PDF access. | 3,4 |
| HIST-09 | SA selects another template, previews, supplies mandatory reason and confirms warning; new print revision, unchanged ID/number and older revisions. Employee/missing-reason/stale-preview attempts rejected. | 3,4 |
| HIST-10 | Upgrade renderer; preserved historical ready artifacts returned byte-for-byte unchanged, no regeneration invoked. | 3,6 |
| HIST-11 | Encrypted backup/restore into isolated empty target; preserve all artifact hashes/template refs/context/history/materialization states; reassign current templates and verify history is independent. | 3,6 |
| HIST-12 | PDF generation fails after successful save; durable failed state and safe retry yield ready only after stored-byte verification, without duplicate transaction/documents/numbers. | 3 |
| HIST-13 | Change legacy Standard/Compact/Letterhead settings after snapshot save; old context/PDF remains unchanged, including fonts/branding/visibility. | 3 |
| HIST-14 | Combined output with different historical template versions; each member uses its own preserved revision/artifact and order, never current assignment or rerender of ready bytes. | 3 |
| HIST-15 | Concurrent assignment and transaction save; all three captures use a consistent assignment-set state, no mixed old/new race; test default/no-row assignment too. | 3 |
| HIST-16 | Cross-firm IDs for historical PDFs/assets/print revisions/baseline batches; reject unauthorized access, including after role/assignment revocation. | 2,3,4 |
| HIST-17 | Pre-Studio baseline records actual capture time and unknown original appearance; resumable/idempotent batch preserves IDs/numbers/stored money, skips existing originals/baselines and never labels baseline as original. | 3,4 |

Additional materialization tests: crash before file write, after promotion but before
ready commit, lease expiry, two materializers, stale fenced lease commit, missing/
corrupt ready bytes, missing pinned renderer/font/asset, storage-full and interrupted
restore. Assert ready is never reported before verification, no current-template
fallback occurs, repeated prints return the preserved bytes, and retry never calls
business creation/number allocation. Test original selection when revision 1 is
pending/failed and later revisions are ready: it must not substitute the later PDF.

Retention tests: soft delete/restore, template archive, dependency replacement and
existing permanent-delete route cannot cascade-delete preserved history; any future
destructive history purge requires separate explicit confirmation and retains other
documents' referenced versions/assets. No automatic artifact-expiry/cleanup path.

Advanced editor tests (Phase 5A/v2, 5B/v3): A4/A5/Letter/custom portrait/landscape,
fixed plus flow overlap validation, first/continuation page regions, typed static/
firm/document/item custom fields, bounded visibility AST and financial-policy
bypass attempts, immutable font/stamp/signature/background refs, passive PDF parser
limits, image/PDF backgrounds and preprinted stationery alignment. Verify import,
prompt/repair schema, editor, renderer, capture and backup all support each released
capability; no flattening into uneditable layouts or source-code edits required.

For each phase record exact command, environment, result and artifact; mark
unavailable checks NOT RUN with reason. New phase gates require relevant tests,
typecheck, production build, applicable UI checks and diff review. Do not accept
rewriting legacy golden outputs to hide regressions. Synthetic visual PDF fixtures
and raster/geometry comparisons should supplement current PDF text extraction.
