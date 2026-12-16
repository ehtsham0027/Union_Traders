# Smart Document Studio - API contract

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

## Phase 5B — v3 stationery API

`GET /schema?version=3` generates the strict v3 contract from the shared Zod model. Prompt and repair requests accept explicit schema version 3. V1 and v2 structural contracts still reject `stationery`.

`POST /templates/:id/upgrade-v3` takes `{expectedRevision}` and the existing optional idempotency key. It accepts only a v2 draft and creates an independent v3 draft with empty full-stationery settings. The source, published versions and assignments are unchanged. A v1 draft must explicitly create a v2 draft first. V3 authoring returns 409 until the separately authorized migration 005 is installed.

`POST /assets` additionally accepts `application/pdf` with `X-Asset-Role: background-pdf`, or PNG/JPEG with `background-image`. Super Admin and current firm authorization run before decoding; authorization runs again under the existing write locks. Body limit 8 MiB; images/fonts retain their 2 MiB limits. Metadata records inspected page dimensions, page count through the pages array, rotation and the pinned adapter identity. Files retain immutable, exclusive private storage keys; replacements are new identities. Retrieval verifies stored length/hash. Every upload failure remains explicit; no URL-fetch or conversion endpoint exists.

Create/save/import/preview/publication/copy/export use the same v3 contract and dependency traversal. Published v3 uses `studio-pdfkit-v3`; original v1/v2 identities stay valid. Import manifests accept PDF MIME and up to 8 MiB per entry; server ownership/hash/source-page validation remains mandatory. Cross-firm copy creates independent owned byte files and remaps every background mapping, including final and specific pages. Deletion is denied for draft, version, print snapshot or confirmation-plan references.

No document-output API accepts a print-mode or offset override. Stationery is part of the immutable print context. Ordinary edits inherit it; changing it for an existing document requires the existing reviewed, reasoned reapplication plan. New built-in Letterhead captures use `legacy-pdfkit-v2`; `legacy-pdfkit-v1` remains supported for historical contexts.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A API additions

All endpoints remain under `/api/v1/business/document-studio`. Existing session,
firm, Super Admin write, optimistic-revision, immutable-version and print-history
contracts continue to apply. A v2 draft save uses the same strict canonical validator
as import and publication; there is no second client-only layout language.

| Endpoint | Behavior |
| --- | --- |
| `GET /schema?version=1|2` | Generated strict versioned JSON Schema; default is v1 |
| `POST /templates/:id/upgrade-v2` | `{expectedRevision}` plus Idempotency-Key; creates independent v2 draft, never updates source or assignment |
| `POST /templates`, `/imports` | Accept validated explicit v1 or v2 layouts and dependency remapping/manifests |
| `PUT /templates/:id/draft` | Existing expectedRevision conflict gate accepts either version |
| `POST /preview` | Existing profiles; actual server PDF with actual requested format/orientation |
| `POST /templates/:id/publish` | Existing real short/multipage/tall PDF validation and fingerprint recheck, then immutable version with correct schema/renderer identity |
| `POST /assets` | Adds `font/ttf` + `X-Asset-Role: font`; PNG/JPEG stamp/signature roles retained |
| `GET /assets/:id` | Current authorization and immutable hash/byte check; private font/image bytes |
| `PUT /templates/:id/firm-fields` | Super Admin typed firm custom scalar values for saved draft definitions |
| `GET /custom-fields?firmId&documentKind&documentId?` | Read-authorized field definitions, using pinned versions when documentId is supplied |
| `POST /prompts`, `/repair-prompts` | Explicit schemaVersion 1 or 2; credential-free, synthetic-only specification exchange |

The upgrade checks the source revision and validates the v1 source, creates new IDs
for the library draft only, retains block IDs and references, and records an audit
event. Dense migrated geometry can be invalid and requires editing; it never changes
the source to make the conversion fit. Repeat requests with the same idempotency key
return the same new draft. Stale revisions return 409.

Font manifests use role `font`, mediaType `font/ttf`, zero image width/height, exact
SHA-256 and byteLength. Font metadata lives in the owned server asset envelope, not
import authority. Imported font IDs must be owned/remapped just like images. There
is no URL download endpoint. Asset removal is blocked by draft, version, snapshot
or confirmation-plan refs. Copy creates independently owned immutable font bytes.

Saved transaction/quotation requests additionally accept `customFields` and item
`customFields` maps with declared scalar types. Financial and context ownership
remain server-owned. Custom values are validated against the exact selected layout
when capturing its immutable print revision.

V2 versions pin `rendererVersion: studio-pdfkit-v2` and template schema version 2.
V1 continues to pin `studio-pdfkit-v1`. Legacy remains `legacy-pdfkit-v1`. Schema,
registry, renderer, draft revision and immutable version identity remain distinct.
Unavailable dependencies fail explicitly. Ready historical PDFs are returned from
verified preserved storage, never silently regenerated through a newer engine.

An installed database without the separately authorized v2 additive migration gets
409 for v2 authoring/font upload. V1 remains available. Startup never applies that
migration automatically. No migration/reset/deployment endpoint was introduced.

Earlier Phase 1?4 endpoint and history contracts follow.

---

### Phase 4 implemented API additions

All paths remain under `/api/v1/business/document-studio` and the existing session
boundary. Authoring and plan operations recheck current active Super Admin and firm
ownership on the server. Employees retain only authorized published metadata and
commercial output/history. No provider or public asset endpoint is introduced.

| Method / path | Exact implemented contract |
| --- | --- |
| GET `/authoring-context?firmId=&documentKind=` | Owner-firm policy and private image metadata; Super Admin only. |
| POST `/preview` | `{firmId,layout,profile:'short'|'multipage'|'long-description'}`; authoritative real PDF plus `X-PDF-Pages`. Synthetic commercial data and owner branding only; no saved document/number/revision. |
| POST `/prompts` | Existing shared `{firmId,documentKind,schemaVersion:1,instructions}`; self-contained official prompt, no external call. |
| POST `/imports/validate` | `{firmId,documentKind,candidateJson}`; bounded plain JSON, shared validation issues or canonical layout; export envelopes can provide `layout`. |
| POST `/repair-prompts` | `{firmId,request:{documentKind,schemaVersion:1,errors}}`; shared sanitized repair prompt; no raw rejected values/records. |
| POST `/plans` | Shared `{firmId,operation:'baseline'|'reapply',reason,documents:[{documentId,publishedVersionId?}]}` with mandatory `Idempotency-Key`; actual previews and durable candidate items. Baseline forbids a supplied version; reapply requires one per member. |
| GET `/plans/:planId` | Actor-owned plan metadata, expiry, per-document progress, preview hash, exact item confirmation token and safe errors; no private context or file paths. |
| POST `/plans/:planId/resume` | Resume the same durable progress metadata without implicitly confirming any item. Caller reviews/confirms each pending item separately. |
| GET `/plans/:planId/items/:itemId/preview` | Integrity-checked actual proposed PDF; marks that item reviewed. Expired plans fail409. |
| POST `/plans/:planId/confirm` | `{itemId,confirmationToken,confirmed:true}`; current authorization, valid unexpired plan, review and unchanged source required. Atomically append through existing preservation service; same-token confirmed retry returns same snapshot. |

Plan limits:20 distinct same-firm documents;30 minutes;8MiB each/32MiB combined
previews. Source/preview/context mismatches or expiry require another plan and
review, never a silent refresh. Original remains null for explicit baselines.
Plan IDs/tokens are not substitutes for current session/role/ownership checks.
Existing `PrintHistoryResponse` adds nullable `pages` for ready revision navigation.
Capabilities now truthfully advertise visualEditor/historyUi/confirmationPlans/
promptExchange. All existing library/save/publish/assign/export and preservation
routes below remain authoritative. Later speculative endpoint names below are
historical design alternatives, not additional unimplemented production routes.

### Smart Document Studio API design

Phase 0 revised contract • Approved product policies, proposed endpoint shapes.
Phase 3 extends the Phase 2 library routes listed below with operational publication,
activation and preserved output. Phase 1 shared DTO schemas,
prompt/repair utilities and validation contracts remain authoritative; direct
provider routes are E1 only. Later-phase routes below remain specifications.

#### Implemented library HTTP surface (Phases 2–3)

All paths below are relative to `/api/v1/business/document-studio`, behind the
existing session boundary. There is no anonymous asset or template access.

| Method / path | Contract and access |
| --- | --- |
| GET `/capabilities` | Authenticated. Library/assets/publication/custom activation/rendering/preservedArtifacts true; historyUi false. |
| GET `/fields`, `/schema` | Authenticated shared registry and generated JSON Schema. No firm/private data. |
| GET `/templates?firmId=&documentKind=&page=&pageSize=` | Required authorized active firm, optional kind; page defaults 1, size 25/max100. Counts filtered before pagination. Employees see render-validated published metadata only, therefore none in Phase 2. |
| POST `/templates`, `/imports` | SA. `{firmId,layout,assetMap?,assets?}`; independent draft, revision1. Both use the exact shared `importRequestSchema` (library create is an alias). |
| GET `/templates/:id` | SA sees draft/revisions and version metadata. Employees get only authorized published metadata, never draft JSON/name/revision or pending versions. |
| PUT `/templates/:id/draft` | SA. `{expectedRevision,layout}`; kind immutable, draft revision increments. |
| POST `/templates/:id/validate` | SA. `{expectedRevision}`. Validates schema, current firm visibility and image integrity; response explicitly `renderValidated:false`. |
| POST `/templates/:id/publish` | SA. `{expectedRevision,reason}`; real short/multipage/tall PDF validation outside SQL locks, then fingerprint/revision/policy/dependency recheck and201 immutable operational version. Never moves assignment. Pending Phase 2 candidates remain untouched. |
| POST `/templates/:id/draft-from-version` | SA. `{publishedVersionId,expectedRevision}`; copies immutable content to a newer editable draft. Internal pending candidates can be recovered by SA; this does not activate them. |
| POST `/templates/:id/copy` | SA. `{destinationFirmId,name}`. Both firms authorized/rechecked, dependencies copied to new IDs/bytes even within one firm. |
| POST `/templates/:id/archive` | SA. `{expectedMetadataRevision,reason}`; refuses an assigned template. Retains draft/versions/references. |
| GET `/templates/:id/export`, `/templates/:id/versions/:versionId/export` | SA. Canonically serialized `{layout,assets}` JSON. Manifest contains asset ID/role/MIME/hash/length/dimensions, no bytes, ownership fields, storage keys or business records. |
| GET `/assignments?firmId=` | Firm read permission. Four effective kind assignments; absent rows report existing-layout (`legacy`) mode and revision0. |
| PUT `/assignments/:firmId/:kind` | SA. Shared assignment DTO/revision/reason. Custom requires exact owner/kind, unarchived operational render-validated version and current policy/dependency integrity. Pending candidates rejected422; no historical rebind. |
| POST `/assets` | SA. Raw `image/png` or `image/jpeg`, headers `X-Firm-Id`, `X-Asset-Role` (logo/image/stamp/signature); max2MiB. Returns safe ID/hash/media/dimension metadata. |
| GET `/assets/:id` | SA owner access or authorized firm employee with a render-validated published reference. Private no-store/nosniff bytes; no file path. |
| DELETE `/assets/:id` | SA, only if no draft, immutable version or preserved print snapshot references exist. |

Optional `Idempotency-Key` (16–80 opaque alphanumeric/underscore/hyphen characters)
is supported on create/import, save, publish, copy, draft-from-version, archive and assignment.
Retries reauthorize current active role/firm before returning stored results;
changed payload returns409. Asset upload always creates a new identity. Idempotent
responses preserve the original revision/identity, not a new write.

Imports accept plain bounded JSON only (256KiB inspection budget, depth32 and
shared node budgets). `assetMap` maps source IDs used by the layout to existing
destination-owned uploaded IDs. Missing/foreign dependencies fail; unused mappings
fail. An optional exported `assets` manifest must exactly match the layout and
resolved bytes/role/MIME/size/dimensions. JSON does not embed image bytes. Upload
dependencies first, then import the exported object with destination firm/remaps.
The server derives DC visibility from firm settings; no client policy is accepted.

Failures use the existing `{error:{code,message,fields,request_id}}` envelope.
Validation/ownership errors422, forbidden403, absent404, stale/reference conflicts409,
oversized images413, unsupported MIME415, unavailable dependencies/admission503.
The Phase 3 preserved-output routes are below. No AI job/editor/baseline/reapplication
HTTP workflow is exposed prematurely.

#### Phase 3 implemented preserved output

| Method / path | Actual behavior |
| --- | --- |
| Existing business POST `/editor/preview?kind=&documentId?` | Current authorized assignment for new drafts; saved edit uses pinned related kind's context when documentId is supplied. Uses existing server totals only for unsaved input. No saved records/numbers/assets or snapshots are created. |
| Existing business GET `/documents/pdf?ids=&inline=true&selection=latest|original&snapshotId?&snapshotIds?` |1–4 unique documents. Per-member print vs export checks; single exact snapshot uses `snapshotId`; combined exact selections use CSV `snapshotIds` matching member order/count. `original` cannot be overridden with another snapshot. Resolves preserved artifact, generates only pending work, serves same ready bytes. Combined output copies member pages, never rerenders ready members. |
| Studio GET `/documents/:documentId/print-history` or `/print-revisions` | Current firm read permission. Write-once original, latest, optional baseline pointers; exact IDs, print revisions, capture provenance/time, pinned layout name/version/hash/renderer, unknown-appearance flag and artifact states/attempts/hash. No paths or customer/context JSON. Shared `PrintHistoryResponse`. |
| Studio GET `/documents/:documentId/pdf?selection=original|latest&inline=true&snapshotId?` | Single-document original/latest/exact artifact output. Baseline is accessible by exact snapshot ID and never substituted for original. |
| Studio GET `/documents/:documentId/print-revisions/:revision/pdf?inline=true` | Exact positive print ordinal, scoped to that document. Same renderer/artifact service and permissions. |
| Studio POST `/documents/:documentId/materialize` | Shared `materializeRequestSchema`: `{selection?:'original'|'latest',snapshotId?,purpose?:'print'|'export',retry?:boolean}`; defaults latest/print/false. Current matching permission is rechecked in the service. `retry:true` explicitly retries a failed artifact; no new document/number/revision. |

Pending leased work returns202 state/IDs and `Retry-After:2`, never PDF bytes or a
false completed download. The current preview fetches ready PDF blobs with bounded
polling and offers a retry action; download rejects202/non-PDF content. Failed
output returns a structured error and requires explicit materialization retry.
Ready integrity failure409 retains ready provenance and requires exact restoration.
Missing compatible pinned renderer/dependency is a clear422/503, never fallback.

Unpreserved testing records return `X-Print-Preservation:
compatibility-appearance-unknown` on the explicit built-in compatibility path.
No original selection exists (409), no automatic backfill/baseline occurs and no
custom assignment is retroactively applied. Preserved output sets `preserved`.
All output retains request IDs/no-store/current authorization. Full history controls,
expiring confirmation plans and resumable baseline batches remain Phase 4. Internal
guarded baseline/reapplication foundations are not exposed as completed workflows.

#### Integration and shared contracts

Mount proposed routes at `/api/v1/business/document-studio` **inside** the existing
business router's session gate. Use the existing request-ID and sanitized error
envelope: `{error:{code,message,fields,request_id}}`. `fields` uses canonical schema
paths/block IDs. Generate frontend types from the shared Zod API/template/print
contracts. All JSON examples are synthetic. Never return raw model responses,
credentials, file paths or stack traces.

Existing current PDF routes remain authoritative:

- `POST /api/v1/business/editor/preview?kind=...`: unsaved document preview, firm
  `read` + `print`, server totals, no numbering/database mutations.
- `GET /api/v1/business/documents/pdf?ids=...&inline=true`: saved/combined print;
  `read` + `print` per document. Without inline, requires `export` instead.
- `GET /api/v1/business/purchase-orders/:id/file`: original PDF, never custom rendered.
- `PATCH /api/v1/business/records/:id/presentation`: existing document-specific
  remarks/number path, preserving permission and uniqueness rules.

Future saved rendering resolves pinned snapshots before calling the dispatcher.
No endpoint lets a client replace a saved document's financial values at print time.
First save atomically captures the immutable context and pending artifact record.
Later ordinary edits retain pinned layout/configuration; current assignments are
never consulted for a saved document with a preserved snapshot. Ready artifacts
are the preferred historical source and are returned with identical bytes after
hash verification, including after renderer upgrades. No expensive render/network
work occurs inside a commercial transaction.

#### Proposed endpoints

All paths below are relative to `/api/v1/business/document-studio`.
SA = Super Admin. Employee reads are restricted to readable owner firms and the
published versions/assets needed by their authorized document/assignment views;
drafts, prompt/repair tools, baseline batches and reapplication are SA-only initially.
No provider configuration, key, job or paid service is required for primary AI use.

Implemented shared shapes in `api-contract.ts`: separate version identities,
draft-save/import requests, explicit legacy/custom assignment, prompt/repair requests,
reapply confirmation, hash identity and pending/failed/ready artifact DTOs. These
DTOs are not authenticated endpoints or storage operations. `prompts.ts` creates
self-contained prompt strings synchronously from the official generated schema,
registry, semantic rules and synthetic layouts. Repair strings replace caller
messages with stable safe descriptions, allowlist paths, and omit IDs/raw values.
No provider/credential/network dependency exists. Human-supplied design instructions
are included as JSON-quoted text; callers must not supply sensitive information.

| Method / path | Input / result | Authorization |
| --- | --- | --- |
| GET `/capabilities?firmId=...` | Supported schema/engine versions, enabled operations including prompt exchange, limits; no secrets/provider requirement. | Session + firm read. |
| GET `/fields?documentKind=...` | Versioned registry labels/types/formats/visibility; no business records. | Session. |
| GET `/schema?version=1` | Canonical generated JSON Schema. | Session. |
| GET `/templates?firmId=...&documentKind=...&page=1&pageSize=25` | Scoped summaries, draft revision/published versions; count after scope. | SA, or scoped published metadata. |
| POST `/templates` | `{firmId,layout}` → template + draft revision 1. | SA; active owner firm. |
| GET `/templates/:id` | Metadata + authorized version summaries. | Ownership/read check; drafts SA. |
| PUT `/templates/:id/draft` | `{expectedRevision,layout}` → incremented draft revision. | SA; optimistic conflict check. |
| POST `/templates/:id/validate` | `{expectedRevision}` → syntax/semantic/layout report for stored draft. | SA. |
| POST `/templates/:id/preview` | `{expectedRevision,fixtureProfile}` → authoritative application/pdf using stored draft and synthetic fixture. | SA. |
| POST `/templates/:id/publish` | `{expectedRevision,reason}` → immutable published version ID/ordinal/hash. | SA; validation and rendering gates. |
| POST `/templates/:id/draft-from-version` | `{publishedVersionId,expectedRevision}` → new editable draft, preserve published JSON. | SA; same template/firm. |
| POST `/templates/:id/archive` | `{expectedMetadataRevision,reason}` → prevents future assignment, keeps historical versions. | SA; active assignment must be explicitly replaced first, else 409. Historical printing remains valid. |
| POST `/templates/:id/copy` | `{destinationFirmId,name}` → independent draft with safe asset copies/remaps. | SA; both firms active and explicit. |
| GET `/templates/:id/versions/:versionId/export` | Canonical JSON layout export, no customer data/credentials; asset manifest only. | SA. |
| POST `/imports` | `{firmId,layout,assetMap}` → validated new draft. No executable/archive import. | SA; bounded JSON and destination asset ownership. |
| POST `/prompts` | `{firmId,documentKind,schemaVersion,instructions}` → self-contained copyable prompt with official schema, registry, rules and synthetic example. No external call. | SA; no business record lookups, keys or jobs. |
| POST `/imports/validate` | `{firmId,candidateJson}` → parse/schema/semantic errors and safe validation-report ID or canonical layout. | SA; bounded plain JSON, unknown/unsafe content rejected. |
| POST `/imports/preview` | `{firmId,layout,fixtureProfile}` → validated authoritative PDF preview before saving independent draft. | SA; synthetic values, no business documents/numbers created. |
| POST `/repair-prompts` | `{firmId,schemaVersion,validationReportId}` → copyable repair prompt with official specification and safe errors; no offending private values/full raw input. | SA; report owner/firm checks; no external call or credential. |
| GET `/assignments?firmId=...` | Four kinds with explicit legacy/custom mode and assignment revision. | Firm read. |
| PUT `/assignments/:firmId/:kind` | `{expectedRevision,mode,publishedVersionId?,reason}` → new assignment revision; no historical rebind. | SA; exact firm/kind/version match. |
| POST `/assets` | Bounded passive asset bytes with owner/role; verified → new immutable asset ID/hash. PNG/JPEG v1; fonts v2 and passive PDF backgrounds v3 only after adapter gates. Replacement never overwrites an ID. | SA. |
| GET `/assets/:id` | Private image bytes, no public static URL. | SA or owner-firm read with permitted published reference. |
| DELETE `/assets/:id` | Delete only unreferenced draft asset; referenced published/historical assets protected. | SA. |
| GET `/documents/:documentId/print-revisions` | First-save original pointer, latest pointer, baseline pointer (if any), revision provenance, pinned name/version/hash, capture kind/time and artifact pending/ready/failed states. No paths. | Owner-firm read. |
| GET `/documents/:documentId/pdf?selection=original&inline=true` | First captured first-save revision's preserved bytes; latest and explicit revision selections also supported. Baseline is a separate selector. | Owner-firm print or export; original-unavailable error for pre-Studio baseline-only records. |
| GET `/documents/:documentId/print-revisions/:revision/pdf?inline=true` | Exact historical PDF; ready returns verified stored bytes, pending/failed returns explicit state/error. | Owner-firm print or export. |
| POST `/artifacts/:id/materialize` | `{expectedAttempt,purpose}` → post-commit idempotent materialization/retry; same snapshot, no business save. | Current owner-firm print/export for requested purpose; no new records/numbers. |
| POST `/documents/:documentId/reapply-template/preview` | `{expectedPrintRevision,publishedVersionId,reason}` → candidate PDF + expiring context/version-bound confirmation token; no revision mutation. | SA; explicit selection, current owner/kind and previewed dependency validation. |
| POST `/documents/:documentId/reapply-template` | `{expectedPrintRevision,publishedVersionId,reason,confirmationToken,confirmed:true}` → new immutable revision + pending artifact; ID/number/older PDFs unchanged. | SA; revalidate reason, token, preview hashes, conflicts and warning acknowledgment. |
| POST `/legacy-baselines/plan` | `{firmId,documentIds}` → authorized eligible set, existing snapshot exclusions, preview summary and actual capture policy. | SA; bounded batch, no automatic backfill. |
| POST `/legacy-baselines` | `{planId,idempotencyKey,reason,confirmed:true}` → durable resumable batch; preserves IDs/numbers/stored money, records unknown original appearance. | SA; explicit approval, no overwrite of original/baseline. |
| GET `/legacy-baselines/:batchId` | Per-document capture/materialization state, actual capture timestamps and safe errors. | SA + owner-firm scope. |
| POST `/legacy-baselines/:batchId/resume` | Bounded next eligible items/retries with durable cursor; never rewrites captured history. | SA; idempotent claim and permission recheck. |

The primary AI journey is design instruction → generated prompt → user copies to
an external LLM → user pastes/uploads JSON → validate → server PDF preview → edit/
save independent draft → publish → assign. Prompt/repair endpoints are local
specification generators, not provider calls. They never include real customer/PO
data, private images/fonts/background bytes or secrets; warn users about freeform
instructions. The user—not the app—chooses the external LLM. Invalid output remains
invalid with repair guidance, never a fake successful template.

Optional E1 may later add SA-only `/generations` and `/provider` routes with scoped
status, private secret rotation, allowlists/SSRF protection and bounded external
requests. They are not part of the initial API dependency chain. Their absence
must not disable prompt generation, repair, import, preview, publish or assignment.

Phase 5A adds scoped custom-field definition/value endpoints (firm, document, item)
with typed contracts. Business value updates use existing authorized save/revision
transactions; template routes cannot alter financial data. Phase 5B adds background/
stationery asset handling and pinned print-mode configuration through the shared
schema. Capability discovery must accurately list the versions actually supported.

#### Request examples and concurrency

```json
{
  "expectedRevision": 3,
  "mode": "custom",
  "publishedVersionId": "server-generated-version-id",
  "reason": "Use approved letterhead for future invoices"
}
```

Assignment mode is explicitly `legacy` or `custom`; custom requires a published
version and legacy forbids one. Validate version kind against URL kind and owner
firm against URL firm. Assignment moves atomically under a row lock / optimistic
revision; 409 returns current revision metadata for reload. Changing assignments
never issues a document or creates another number.

Assignments affect new documents' first saves only, never ordinary edit revisions.
The save path atomically captures a consistent firm/kind assignment set for all
three generated documents. Reapplication uses an explicit version selection, not
the latest assignment implicitly; server confirmation is bound to the exact source
revision/context, proposed layout/dependencies and mandatory reason. Expired/stale
previews require another preview and explicit confirmation.

Draft/publish/import/baseline/reapply create operations accept an application idempotency
key bound to actor, owner firm, operation and request hash. Identical retry returns
the result only **after** rechecking current role/firm access. Changed payload is
409. Publish ordinal is allocated under a template lock and unique constraint.
No validate/preview endpoint increments versions or reserves business numbers.
Assignment/published version hashes are returned for provenance, not authorization.

Saved revision PDFs accept only authorized document/revision IDs, never client
layout JSON or alternate financial data. Studio fixture profiles are fixed server
test profiles (short, long-description, multipage, DC-hidden); real-record preview
requires a separately explicit, scoped request and stays inside the server. It is
never used as LLM context. Cached previews/artifacts must include owner firm,
template hash, context hash, policy and renderer version in the cache identity.

#### Errors and recovery

| HTTP / proposed code | Meaning | User recovery |
| --- | --- | --- |
| 400 `TEMPLATE_INVALID` | Unknown fields, binding/type mismatch, unsafe block or malformed layout. | Focus offending block and correct/import a compatible layout. |
| 401 / 403 | Existing session or permission failure. | Sign in / ask administrator; no metadata from unauthorized objects. |
| 404 | Authorized object not available. | Reload selection; avoid exposing foreign firm's object metadata. |
| 409 `DRAFT_REVISION_CONFLICT` / `ASSIGNMENT_CONFLICT` | Concurrent save/move. | Preserve local changes; reload or copy draft. |
| 409 `TEMPLATE_IN_USE` | Attempted destructive removal of referenced version/asset. | Archive or remove only unused draft data. |
| 413 `TEMPLATE_LIMIT_EXCEEDED` | JSON/image/node/render budget exceeded. | Simplify content; show exact supported limit. |
| 422 `PRINT_CONTEXT_INVALID` | Saved required field missing or inconsistent. | Authorized business-data review; no silent total repair. |
| 422 `TEMPLATE_RENDER_FAILED` | Cannot place content, missing pinned asset, invalid custom layout. | Keep current document; repair draft/publish and explicitly reapply new version if permitted. |
| 422 `TEMPLATE_VERSION_UNSUPPORTED` | Pending/failed materialization lacks compatible pinned schema/registry/renderer. | Restore compatible support; explicit new draft/reapplication is a separate action. Ready artifacts never need engine regeneration. |
| 202 `ARTIFACT_PENDING` (state response) | Pending work or another valid materialization lease; not a ready PDF. | Show pending and offer bounded materialize/poll requests with Retry-After; do not repeat business save. |
| 422 `ARTIFACT_FAILED` | Durable failure for this pinned context. | Explicit retry from same compatible dependencies; preserve document/number. |
| 409 `ARTIFACT_INTEGRITY_FAILURE` | Ready bytes missing or hash mismatch. | Restore exact bytes from verified backup; do not regenerate silently. |
| 409 `ORIGINAL_UNAVAILABLE` | Pre-Studio record has no captured first-save revision. | Show unknown historical appearance; offer explicit administrator legacy baseline, labeled as baseline. |
| 429 | Generation/render capacity limit. | Retry later; retain editor state. |
| Optional E1 only: 503 / 504 `AI_UNAVAILABLE` / `AI_TIMEOUT` | Direct provider unavailable. | Primary prompt/repair/JSON-import workflow remains usable without any provider. |

Include a request ID and safe reference to the offending block/document; omit
server paths/provider headers and full content. For PDF fetch failures the frontend
reads JSON before assigning iframe/blob URLs, displays an actionable message and
keeps editor state. Combined output checks all members first and returns no partial
PDF when any member fails. Fallback to a different layout is never an error recovery
performed automatically for a custom-assigned document.

Saved preview offers Print Original, Print Latest Revision, View Print History,
Download Original PDF and selected historical revision download. `selection=original`
never resolves to latest/first-ready/baseline. The immutable original pointer is set
at the first successful save capture, regardless of pending artifact status. A
ready artifact is streamed only from private storage after current authorization
and integrity verification. No public static artifact/asset URLs exist. Combined
requests explicitly resolve per-member selected revisions (latest by default),
compose verified preserved pages and expose a safe ordered revision/hash manifest.

Normal delete/archive APIs retain snapshots/artifacts/referenced versions/assets.
Do not extend existing permanent record deletion with implicit history cascades.
Any future history-purge API is a separately authorized destructive capability with
plan/preview, explicit confirmation, reason and audit; no automatic deletion job
or default Studio retention expiry is specified or implemented.
