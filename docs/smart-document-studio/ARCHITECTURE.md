# Smart Document Studio - Architecture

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

## Phase 5B — bounded vector stationery composition

PDFKit remains the authoritative dynamic-content renderer. V3 uses the v2 fixed placement, pagination, glyph shaping, logical ActualText, conditions, custom fields and read-only financial bindings, then applies the pinned dynamic offset before checking final page bounds. Page sizes and pagination are not derived from artwork. A nonzero offset that moves measured content outside its page fails before output.

The pure JavaScript composition adapter is pinned to `@cantoo/pdf-lib` 2.11.1, identity `cantoo-pdf-lib-2.11.1-v1`. It imports passive source-page content/resources as reusable PDF form XObjects, then embeds the dynamic PDF page as a form, with optional watermark artwork above it. It never rasterizes the document. Font data, glyph positioning, ToUnicode and ActualText survive composition. Image sources are flushed into their source PDF context before copying references. A background cache deduplicates each source identity/page/crop. Geometry is expressed in top-left PDF points; the adapter converts to bottom-left coordinates and clips only artwork to its declared rectangle. Dynamic content is never clipped to artwork.

A page selects one background: an explicit numbered override (including null suppression), optional final artwork, then first/continuation. Final takes precedence on a one-page document. Behind layers permit opacity 0–1; above layers are watermarks capped at 0.3. Crop uses normalized top-left fractions; fit supports contain/cover/stretch, alignment, scale 0.1–4 and rotations 0/90/180/270. Inherent source-page rotation must be normalized before upload. Mode B omits artwork drawing only. All dependencies are still validated, even in Mode B, so missing bytes never produce an apparently successful historical regeneration.

Inspection and composition use the existing short-lived worker admission queue: two workers per application process, four queued requests, 20-second execution/admission budgets, 192 MiB old generation and 32 MiB young generation per worker, output at most 100 pages / 20 MiB. PDF backgrounds are at most 8 MiB each, 20 pages each, 16 MiB aggregate per render, 10,000 indirect objects, 16 MiB per inflated stream, 32 MiB total inflated stream bytes and 8 MP declared embedded images per asset. Image backgrounds retain the stricter 2 MiB / 4 MP image decoder limits. Existing dynamic image/font budgets remain separate and unchanged. Heap limits do not constitute a total OS RSS cap: encoded buffers, Node and native runtime overhead require host headroom. Queue admission and worker failure return explicit errors.

The PDF parser rejects encrypted/malformed envelopes, object streams before parsing, active actions, annotations (empty arrays are permitted), forms, embedded files, external-file streams, unsupported filters, Type3/PostScript resources, Type4 calculator functions, unembedded nonstandard fonts and unsupported page geometry. JPEG image-stream dimensions are checked against the bounded JPEG decoder. Object streams are deliberately rejected instead of inflating unbounded third-party object-stream data. No browser, Ghostscript, native PDF executable, network resource fetch or persistent production worker is added.

PDF.js 6.5.438 is a build-time browser dependency, loaded only on PDF review with a same-origin local worker and standard fonts. Its optional Node canvas package is not used by the application or included in production server runtime requirements. Scripting/annotation/form layers are absent; WASM is disabled to retain the existing production CSP. A native-viewer toggle and byte-identical download remain available. Browser tests verify actual canvas ink and page navigation. Document Studio is lazy-loaded; the main entry shrinks from approximately 681.92 to 485.78 kB. The deferred PDF.js vendor chunk remains about 501.34 kB and still produces Vite's vendor-size advisory.

New Letterhead captures use a separate legacy renderer identity that resets the post-table text cursor to the left margin. Old legacy contexts continue to dispatch to the old cursor behavior and hash. V1/v2 JSON and ready artifacts are not rewritten. Deterministic v3 creation/modification metadata derives from the captured timestamp, with repeat-render byte equality tested for identical pinned inputs.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A implementation ? 2026-12-14

Phase 5A adds a fixed designer alongside the retained v1 flow editor. Phase 5B
(backgrounds/advanced composition) and Phase 6 remain unimplemented. No deployment
or active-installation migration was performed.

The shared `template-schema.ts` discriminates v1 and v2. V1 has its original strict
page/root contract. V2 retains the read-only registry and block vocabulary and adds
`fixed-design.ts`: point rectangles, first/continuation geometry, typed custom fields,
passive DNF conditions and explicit immutable font identities. The exported default
JSON Schema stays v1; `generateTemplateJsonSchema(2)` exports v2 from the same Zod
source. Import, save, prompt, publication, preview and saved rendering use these
shared validators. Canonical serialization/hashing rules remain version 1.

`FixedTemplateEditor.tsx` supplies page format/orientation, drag/resize, keyboard
positioning, numeric geometry, first/continuation canvas, undo/redo, custom fields,
conditions, table columns and private font/stamp/signature uploads. `TemplateEditor`
continues to edit v1. Its explicit upgrade creates a different library draft.

The bounded PDFKit worker retains the v1 flow branch and selects the fixed branch
for v2. Fixed table rectangles paginate measured rows and split tall rows between
complete lines; first and continuation widths may differ. Final-only elements are
placed on the actual last page. Declared rectangles are checked for page/margin
bounds and pairwise overlap before rendering. Actual text height and shaped ink
widths are measured; overflow or a missing glyph is an error with a block identity.
No automatic layout/font fallback or clipped successful PDF is produced.

`studio-typography.service.ts` shapes logical runs with Fontkit and orders them with
bidi-js/UAX #9. A versioned PDFKit adapter positions shaped glyphs visually while
emitting logical glyph order, ToUnicode and per-line ActualText. PDFKit, Fontkit and
bidi-js runtime versions are pinned in package.json/package-lock. Embedded regular
and bold faces are explicit identities; synthetic embedded bold is rejected.

Custom firm/document/item values are captured in an optional immutable print-context
section. Static values belong to the template definition. Ordinary edits retain
pinned firm values and refresh document/item values against the pinned definitions.
Reapplication remains a previewed explicit plan; existing original/latest pointers,
versions and ready artifact bytes retain their earlier rules.

Font uploads use the same private, exclusive immutable asset storage and owner/ref
constraints as images. Authorization precedes parsing and is rechecked for writes.
Font inspection and rendering run in bounded worker threads. The additive metadata
column does not change any existing layout, assignment or saved context. Startup
explicitly skips the Phase 5A migration on installed systems. See the migration
notes for the separately authorized operational step and retention-only recovery.

Evidence and limitations: [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md),
[TEST-MATRIX.md](TEST-MATRIX.md), [samples/phase5a/README.md](samples/phase5a/README.md).
Earlier phase records follow as historical specifications.

---

### Phase 4 current architecture - 2026-12-13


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

The dedicated Super Admin Document Studio now composes the existing v1 schema,
Phase 2 library and Phase 3 renderer/preservation services. It does not introduce
another PDF engine, financial calculation system or template format. Prior-phase
sections retained below describe their implementation-time state; this section
supersedes their references to an unavailable Studio/history/confirmation UI.

`src/pages/DocumentStudio.tsx` manages firm/type library views and explicit library
operations. `src/studio/TemplateEditor.tsx` provides component library, A4 flow design
canvas and contextual inspector. The browser-safe editor model supports immutable
changes, bounded undo/redo and fresh IDs for copied nested blocks. Explicit saves
carry draft revisions and idempotency keys; conflicts retain local changes with
reload or independent recovery-draft actions. The navigation guard and beforeunload
protect unsaved content. All editor properties belong to the existing v1 schema.
The canvas is a design aid; `PdfViewer` displays only real server PDF bytes.

`PromptImport` uses official shared validation and local prompt/repair generators
through authenticated endpoints. No provider/credentials/external call is added.
`PrintHistory` exposes original/latest/exact snapshots with current print/export
permissions, verified retrieval, explicit retry and no ready-PDF regeneration.
`PlanWorkflow` supplies actual current/proposed comparisons and per-document warning
confirmation for baseline and reapplication; no automatic capture or bulk backfill.

```mermaid
flowchart LR
  SA[Signed-in Super Admin] --> Library[Studio library / v1 editor]
  Library --> Draft[Revision-aware draft save]
  Library --> Preview[Existing bounded PDF worker]
  Draft --> Publish[Existing real publication validation]
  Publish --> Assign[Explicit future-first-save assignment]
  SA --> Plan[Durable baseline / reapplication plan]
  Plan --> Evidence[Stored actual preview / immutable candidate]
  Evidence --> Review[Review each PDF and explicit confirmation]
  Review --> Recheck[Current authorization, expiry, source and dependency checks]
  Recheck --> Preserve[Existing immutable snapshot / pending artifact capture]
```

Plans have up to20 selected same-firm documents,30-minute expiry,8MiB per-preview
and32MiB aggregate PDF budgets. SQL stores private preview bytes/base64, canonical
context/hash, source identity, actor, reason, exact version, token hash and each
item's result. Tokens use application-key HMAC and are compared in constant time.
Preview retrieval marks that item reviewed; confirmation requires its exact token.
Rechecks occur after rendering and at confirmation. Each item commits independently
with its print revision/artifact/audit; confirmed retries return the same snapshot.
Resume reads durable per-item state; the administrator chooses and confirms every
remaining item. Expired/stale items require a newly reviewed plan. The original
pointer remains null for baseline-only testing records. Plans and asset references
are retained; there is no implicit cleanup or history purge.

Backup v4 includes the additive plan tables automatically, verifies context/preview
hashes and owner/dependency/result references, and expires all restored plans while
retaining progress. Restored unconfirmed items require new review/plans. This does
not invalidate any preserved ready PDFs. No deployment command was run; see the automatic-migration exception above. Phases5A/5B/6 remain mandatory; E1 provider integration remains optional.

### Smart Document Studio — architecture audit and specification

Phase 3 • 2026-12-13 • Shared v1 contracts and the Phase 2 library now support
operational publication/assignment, measured PDFKit rendering, atomic first-save
contexts and immutable PDF artifacts. No Studio/editor/history redesign or advanced
v2/v3 schema was implemented. The original audit below is retained as historical
evidence; this current integration supersedes its current-settings rendering paths.

#### Phase 3 current architecture

```mermaid
flowchart TD
  R[Authenticated request] --> L[Actor, existing master mutex, firm mutex]
  L --> B[Existing business save and stored DECIMAL values]
  B --> C[Immutable context, print head and pending artifact]
  C --> Commit[Commit business transaction]
  Commit --> Claim[Durable artifact lease]
  Claim --> D{Pinned dispatcher}
  D --> Builtin[Unchanged Standard / Compact / Letterhead]
  D --> Custom[Measured v1 PDFKit display list and page-count pass]
  Builtin --> W[Bounded request worker and PDF parser]
  Custom --> W
  W --> Store[Exclusive private promotion and stored-byte verification]
  Store --> Ready[Fenced ready commit and audit]
  Ready --> Output[Identical verified bytes for saved output]
  Output --> Combined[Passive copy of preserved member pages]
```

`snapshot()` adds print capture for creates, ordinary updates and presentation edits
inside the existing transaction. New transactions capture three contexts/artifacts;
quotations capture one; conversion preserves the quote and captures three new
documents. Deletes/restores retain print heads/artifacts without new print revisions.
Ordinary edits inherit their prior layout, brand, format, policy and dependencies.

Existing directory writes take the master-registration mutex before firm scans.
Concurrency testing exposed the inversion from taking firm rows first in capture.
Studio/commercial writes now take actor → existing master mutex → sorted firm
registry/typed rows → source/transaction/document/head → assets/artifact rows.
PO/quotation conversion acquires the same boundary before source locks. Settings
remain firm → numbering, without waiting on the master mutex. The typed firm row
remains the assignment-set mutex shared with first-save capture. Current locking
reads avoid a stale MySQL repeatable-read view after waiting. No PDF work/external
calls run inside these commercial locks. Financial formulas are unchanged.

`studio-flow-renderer.service.ts` measures actual selected font metrics, builds one
display list, paginates, resolves page-count bands and draws exact measured lines.
Relative rows/totals/signatures/images are atomic and fail with block IDs if too
tall; text and tall table rows split on measured lines, repeating table headers.
All v1 blocks are supported. Built-in Latin-font glyph limitations fail explicitly;
embedded fonts and RTL remain Phase 5A. No arbitrary template code is executed.

`print-dispatcher.service.ts` verifies pinned context/layout/image/font identities.
Built-in layout hashes include the original renderer source SHA-256, PDFKit version
and layout name; font hashes cover installed standard-font resources. The original
PDF service is unchanged and has original/preserved visual-parity fixtures.
The [maintained pure-JavaScript fork](https://github.com/cantoo-scribe/pdf-lib)
`@cantoo/pdf-lib`2.11.1 only parses generated PDFs and copies verified member pages;
its SVG/HTML/forms/scripts features are unused. Original PO files remain separate.

Request-scoped workers have20s CPU-wall deadlines,192MiB old/32MiB young heap,
two active slots and four queued requests with20s admission deadlines. Documents
have100-page/20MiB/1M-measured-character limits plus existing schema/image/item
budgets. No permanent worker, Redis, native dependency or unbounded queue exists.
Development's fixed application-owned tsx bootstrap evaluates no template code;
production workers import emitted local JS. Hosting resource/worker/fsync/hard-link
rehearsal remains necessary before deployment; limits apply per Node process.

Ready bytes bypass regeneration after renderer/template/master changes. Missing or
corrupt ready bytes preserve provenance and require exact restoration. Unpreserved
testing records retain an explicit built-in compatibility output, never a recovered
original. Internal baseline/reapplication foundations await Phase 4's full guarded
confirmation/batch UI; no automatic capture, backfill or purge is exposed.

The owner confirms this is a testing installation containing only test data.
References below to `legacy` mean the existing PDFKit layout identity, not a claim
that production historical documents exist. No active installation was migrated.

#### Scope and evidence

At Phase 2 completion this map gained `document-studio.routes.ts` behind the existing
business session middleware, `DocumentStudioLibrary` for transactional library
operations, and `document-studio-storage.service.ts` for bounded private image
decoding/storage/integrity. Shared API/JSON contracts are re-exported to React as
before. The new additive library migration has no commercial document references
or side effects. Backup v3 captures the seven library tables and image bytes.
The only existing business-route addition beyond mounting Studio is an explicit
firm-purge guard for retained ownership. No transaction, quotation, numbering,
OCR, settings, financial, document revision, PDF or navigation implementation is
replaced. The existing default PDFKit layout remains authoritative for every
commercial preview/print/download/combined PDF throughout Phase 2.

This audit covers the application source, all five migrations, server and browser
test harnesses, package/build configuration, existing documentation and bundled
OCR integration. The existing working tree already contains OCR/authentication
changes from earlier work; those are the baseline, not Phase 0 changes. ZIP
distributions, installed dependencies, compiled outputs, private uploads and secret
configuration are not authoritative application source and were not extracted or
copied into this specification. No live business database was used for testing.

Source is authoritative where older documents describe planned functionality.
In particular, Tailwind/shadcn, React Hook Form and TanStack Table are not installed;
the implementation uses custom CSS, React state and reusable custom components.
There was no template-library database at the original Phase 0 audit; Phase 2 added it.

Read alongside [schema](TEMPLATE-SCHEMA.md), [fields and canonical print contract](FIELD-REGISTRY.md),
[API](API-CONTRACT.md), [migration/recovery](MIGRATION-AND-ROLLBACK.md),
[tests](TEST-MATRIX.md), [status and decisions](IMPLEMENTATION-STATUS.md) and
[user guide](USER-GUIDE.md).

#### 1. Original Phase 0 architecture map

```mermaid
flowchart TD
  A[React App: session gate and hash navigation] --> B[Transactions tabs]
  A --> C[Settings and firm directory]
  B --> D[DocumentEditor: transaction or quotation]
  B --> E[TransactionDetails and DocumentPreview]
  D --> F[POST editor/calculate and editor/preview]
  D --> G[records create/update and quotation conversion]
  E --> H[GET documents/pdf: one to four IDs]
  E --> I[GET purchase-orders/id/file]
  F --> J[totals: Decimal.js]
  F --> K[renderPdf: PDFKit]
  H --> K
  G --> L[transaction service: canonical transaction and three documents]
  G --> M[standalone quotation path]
  L --> N[numbering, master registration, versions, audit]
  M --> N
  N --> O[Knex / MySQL or MariaDB]
  H --> O
  C --> O
  I --> P[Authenticated private PDF storage]
  Q[Node-owned private Python OCR] --> D
  R[CLI encrypted backup and empty-target restore] --> O
  R --> P
```

| Layer / source | Current responsibility and integration boundary |
| --- | --- |
| `src/App.tsx`, `src/types.ts`, `src/navigation.ts` | Session restoration via `/auth/me`; login gate; hash routes; single unsaved-navigation guard. |
| `src/pages/Transactions.tsx` | Transactions, Quotations, Purchase Orders tabs; editor query routes. |
| `src/pages/DocumentEditor.tsx`, `src/editor-model.ts` | Controlled form state, source review, Decimal UI helpers, server calculation/preview, confirm-save modal; no separate issuance action. |
| `src/components/DocumentPreview.tsx`, `TransactionDetails.tsx` | Authoritative PDF iframe, print/download, selected combined PDFs and revision display. |
| `src/pages/Settings.tsx`, `MasterData.tsx`, `UserManagement.tsx` | Firm preferences, four legacy layout options objects, numbering and identities; user/firm permissions. |
| `server/src/app.ts`, `routes/business.routes.ts` | `/api/v1/business` session boundary; records, quotation lifecycle, OCR sources, export. |
| `routes/transaction-workspace.routes.ts` | Unsaved preview, saved/combined PDF, canonical transaction details, presentation edits. |
| `services/transaction.service.ts` | Atomic canonical creation/update, exactly three linked documents, versions and deletion/restore. |
| `services/workflow-policy.service.ts` | Zod input validation, Decimal totals, `permit`, `admin`, `audit`. |
| `services/numbering.service.ts`, `record-id.service.ts` | Separate immutable record ID sequences and firm/kind display-number reservations. |
| `services/pdf.service.ts` | One PDFKit renderer for generated draft, saved, single and combined PDFs. |
| `services/relational-master.service.ts`, `master-registration.service.ts` | Typed projections, firm associations and transactional master registration. |
| `services/record-query.service.ts`, `summary.service.ts` | Authorized grids/relationships/derived conversion status and metrics. |
| `services/ocr-intake.service.ts`, `editor-metadata.service.ts` | Private upload identity, review state, source ownership and consumption checks. |
| `services/backup.service.ts`, `cli/operations.ts` | Encrypted full-table backup, upload allowlist, empty-target restore and operational preflight. |
| `server/migrations/` | Actual storage contract; additive Studio migrations must not edit these files. |

#### 2. Original lifecycle audit (Phase 3 capture integration described above)

```mermaid
flowchart TD
  M[Manual editor] --> P[Unsaved calculate / PDF preview]
  U[Upload original PO PDF] --> O[OCR and review / manual correction]
  O --> P
  Q[Quotation editor] --> P
  P --> S[User clicks Confirm save]
  S --> T{Save kind}
  T -->|Transaction| CT[createTransaction in SQL transaction]
  CT --> V[Validate permission, source, PO identity and idempotency]
  V --> N[Allocate three IDs and firm/kind numbers]
  N --> TR[Canonical transaction + Bill + Invoice + DC; status Draft]
  T -->|Quotation| QR[One quotation + its number + typed rows; status Draft]
  QR --> QC[Explicit quotation conversion]
  QC --> CT
  TR --> ED[Shared edit: update canonical data and all three documents]
  TR --> PE[Presentation edit: only one document number/remarks]
  QR --> QE[Independent quotation edit / presentation edit]
  ED --> RV[New data snapshots and audit]
  PE --> RV
  QE --> RV
  TR --> PDF[Preview / print / download: current data + current firm/settings]
  QR --> PDF
  TR --> DEL[Delete or restore any generated document: whole generated set]
  QR --> QD[Delete or restore quote independently]
  DEL --> PUR[Super Admin purge: dependency checks and uniqueness tombstones]
```

##### Saving, confirmation and issuance

- Both **Save as Draft** and **Save Transaction/Quotation** open the same confirm
  modal and invoke the same save handler. Successful saves explicitly say draft.
- `createTransaction` sets `status: "Draft"`, creates one canonical row and exactly
  one Bill, Invoice and Delivery Challan, then allocates all three numbers in the
  same SQL transaction. Direct Invoice/DC creation is rejected.
- Standalone quotation creation allocates just its own number. `snapshot()` also
  synchronizes `uts_quotations` and `uts_quotation_lines`. Its firm cannot change.
- Conversion checks the quote, firm and optional source, then invokes
  `createTransaction`; the original quotation JSON is not rewritten. Lists derive
  `Converted` from the relationship. A saved quotation PDF still uses its stored
  status, typically `Draft`.
- **There is no implemented transition to Issued**, no `issued_at`, issue endpoint,
  issuance ledger, approval state machine or frozen PDF. `Issued` in a TypeScript
  status union/record input enum does not implement one. Printing does not issue.
- Record IDs (for example `BIL-000001`) and display numbers may look alike initially,
  but are independently allocated and must never be conflated by Studio.
- PO identity is normalized PO number plus original PO date across the workspace;
  database unique keys also protect consumed PO/quote links. Source OCR does not
  auto-save financial records. The current API does not require a `reviewed=true`
  field despite that assertion in older `docs/API.md`; the UI confirm-save action
  is the operative human submission boundary. Phase 0 changes neither behavior.

##### Revisions and authorized presentation editing

`updateTransaction` locks the canonical transaction, optionally compares submitted
version, recalculates using existing totals, retains original firm/source, and
updates all three document projections. Each retains its own number, status and
document remarks unless document-specific notes are supplied. A quotation edit
updates only that quotation; existing converted transaction values do not follow.

`PATCH /records/:id/presentation` locks the selected document and requires firm
`edit`. Number changes call `allocateNumber` and additionally require Super Admin;
the old number remains reserved with a null document reference. Remarks-only edits
are permitted to employees with `edit` via the API, although the current preview
UI exposes presentation controls only to Super Admin. Presentation changes add a
`uts_record_versions` entry and audit event; they do not increment the canonical
transaction version or the JSON commercial version. Two version counters therefore
exist: commercial revision and monotonically appended document snapshot revision.
Studio must use a distinct template draft revision and immutable print revision.

Delete/restore of a generated document operates on the three linked records;
quotation deletion stays independent. Phase 3 refuses ordinary permanent purge if
any linked document has print history. Restrictive FKs retain snapshots/assets/PDFs.
A destructive history-purge workflow is not implemented.

#### 3. Original built-in renderer audit (implementation retained)

The concrete print input is `{kind, data, firm, settings}[]`; `data` and the other
objects use broad `Record<string, any>`, not a validated canonical print type.
See [FIELD-REGISTRY.md](FIELD-REGISTRY.md) for every printed binding and source.

Before Phase 3, saved PDF routes read `uts_business_records.data`, resolved the active firm record,
load its **current** `uts_firm_settings`, then render. They do not rebuild the
document from typed transaction rows. Unsaved preview validates client form data,
authorizes its firm/source, calls existing `totals()`, and renders `Draft preview`
with `Assigned on saving` or an override. It reserves no numbers. Original PO
PDFs are served as retained files and never pass through the generated renderer.

| Area | Actual PDFKit behavior / limitation |
| --- | --- |
| Page geometry | A4 portrait, 44pt margins, 507pt table, hard-coded bottom threshold 740pt; no page numbers or landscape support. |
| Fonts | Built-in Helvetica, Times-Roman, Courier and corresponding bold fonts. No embedded Unicode font contract; Urdu/Arabic shaping is not established. |
| Legacy variants | `standard`; `compact` reduces item font; `letterhead` centers firm name. No arbitrary layout JSON. |
| Branding | Current firm name, address/phone/email/tax number and optional base64 PNG/JPEG logo fitted to 110×50pt. Invalid logo raises an explicit error. |
| Table | Description, optional quantity, optional financial columns; widths scale to 507pt. Columns are not user-reorderable. |
| Descriptions | Character-width wrapping, explicit newlines, multiline rows split across pages; continuation pages repeat the table header, not firm identity/title. |
| Pagination | Row capacity computed from available line height; large descriptions split. Totals/remarks/signature/footer use a block helper and may move to a new page. Long headers/footers and extremely tall non-table blocks do not have a general bounded flow-layout policy. |
| DC privacy | Prices, tax and totals hidden by default; independently controlled by legacy firm settings. Other kinds always show financials. |
| Totals | Use stored subtotal/taxTotal/amount; optional item lineTotal fallback uses native Number arithmetic. Currency formatting also uses Number. These are existing rendering risks, not authorization to alter financial calculations. |
| Combined output | One request, 1–4 unique generated IDs, permission checked for every ID, input order preserved, new page per document, one PDF buffer. Original source PDFs are excluded. Entire render fails on a document error. |
| Footer/signatures | Optional content-flow blocks at the document end, not reserved/repeating page footer bands. |
| Failure/resource behavior | Exceptions reach sanitized API errors; successful output is buffered in memory. No custom-template routing, per-template resource budgets, archived artifacts or engine-version pins. |

#### 4. Studio architecture (shared Phase 1 foundation implemented; integration planned)

Keep PDFKit and existing routes as the output authority. Add a shared, strict Zod
template schema/field registry under `server/src/shared/document-studio/`; re-export
to React as with OCR so there is one definition, no independently maintained UI
schema. Publish a generated JSON Schema for external LLMs/importers from that
definition and test parity. Schema, field registry, print-context contract and
renderer compatibility each have explicit versions.

Phase 1 implementation lives in `server/src/shared/document-studio/` and the
browser-safe `src/document-studio.ts` re-export. Native Zod 4.6.7 JSON Schema export
avoids new dependencies; server SHA-256 is isolated in its own service. Shared
modules do not access DB/fs/env/network or call the existing PDF/transaction routes.
Pure validation rejects unsupported versions but does not establish ownership,
authorization, real asset bytes or business truth; later integration must enforce
those separately. S1/S2/S3 and prompt tests exercise contracts only, not HIST behavior.

```mermaid
flowchart LR
  A[Visual editor] --> V[Strict canonical template validation]
  B[JSON import] --> V
  C[Copy external LLM prompt / paste returned JSON: no credentials] --> V
  V --> D[Versioned draft / immutable published versions]
  D --> E[Firm + document-kind assignment]
  E --> F[First save: atomic context plus pending artifact]
  F --> G[Authorized print-context loader]
  G --> R{Verified preserved artifact ready?}
  R -->|yes| O[Return preserved PDF bytes]
  R -->|pending or retryable failure| H{Pinned rendering mode only}
  H -->|legacy| L[Preserved legacy PDFKit renderer]
  H -->|custom| K[Validated layout planner + PDFKit painter]
  K --> W[Store and verify immutable PDF; mark ready]
  L --> W
  W --> O
  K -->|invalid assignment/version/asset| X[Explicit error and recovery; no layout substitution]
```

##### Renderer integration strategy

1. Introduce typed print-context adapters without replacing totals or document
   creation. Compare projection/typed values and report inconsistencies; do not
   silently repair or recalculate saved financial records.
2. Preserve the legacy rendering implementation behind an explicit mode; initially
   all existing routes use it. For unassigned new saves, capture legacy identity
   and settings. Custom assignment failure never becomes legacy mode implicitly.
3. Resolve template/firm/kind authorization and immutable asset IDs before
   painting. Pure rendering performs no SQL, HTTP, filesystem-path lookup supplied
   by templates, JavaScript evaluation or external calls.
4. Use a bounded two-pass layout planner: measure blocks/rows, place flow content,
   reserve repeat header/footer bands, split tall rows, keep totals/signatures as
   specified, then paint and resolve document/page counters. Reject unsupported
   fonts, overlaps that cannot be resolved and unplaceable content explicitly.
5. Every saved document/revision uses pinned context and published version.
   Assignment changes affect first saves of new documents only. Ordinary commercial
   and presentation edits inherit the previous revision's pinned layout, branding,
   formatting, legacy settings and dependencies, updating only explicitly edited
   document values. Only an explicit authorized reapplication changes the layout.
6. Single and combined routes call the same artifact-aware dispatcher. A ready
   historical artifact is returned without regeneration. Combined PDFs compose
   each member's preserved artifact, with per-document numbering and an ordered
   revision/hash manifest. Never rerender a ready member with a new engine. A safe
   PDF-page composition adapter must be verified; PDFKit alone is not assumed to
   import existing PDFs. No partial successful PDF.
7. Unsaved new-document previews use the same planner/painter with validated
   unsaved business data and the current assignment, clearly labeled draft.
   Editing a saved document previews its pinned layout/configuration; it does not
   apply current assignments. Studio design previews
   use synthetic data by default and never create documents or allocate numbers.
8. Preserve three independent layers: immutable published layout, immutable full
   canonical print context, immutable generated PDF. Store durable pending state
   with each snapshot in the commercial transaction; materialize after commit with
   leased idempotent retries, verify stored bytes, then mark ready. Artifacts are
   the preferred historical source and are never regenerated merely for an engine
   upgrade. Missing pinned dependencies/artifacts produce an explicit failure.

##### Visual editor architecture

Propose `#/document-studio` with library, draft editor and firm/kind assignments;
Settings > Document templates links to it while retaining all legacy settings.
Integrate `PageKey`, App, Sidebar and capability guards without replacing existing
transaction tabs. Reuse Modal, DataTable, IconAction, SearchableSelect, RecordSelect,
Toasts, navigation guard, typography/colors and responsive CSS.

The editor uses a reducer over canonical JSON with stable block IDs, palette,
ordered block list, selection/property panel, page canvas, keyboard move/resize,
undo/redo and optimistic draft saves. Dragging updates point-based layout tokens;
it never stores DOM/CSS/HTML as the template. Financial cells offer binding and
format selection only. A debounced abortable server PDF preview is authoritative;
canvas outlines are an editing aid and must never claim print fidelity. Display
validation errors with block/field paths and preserve unsaved state after failure.
Publish and assignment require explicit review; no inert buttons or fake previews.

The flow v1 editor is the initial foundation, not the final product limit. Phase 5A
adds fixed-position elements, drag/resize/reposition, A4/A5/Letter/custom sizes,
portrait/landscape, first/continuation page variants, typed custom fields in static/
firm/document/item scopes, and safe declarative visibility. Phase 5B adds PDF/image
backgrounds and preprinted stationery mode. Logos/images/stamps/signature sections,
page numbers, configurable columns and multipage layout are retained across these
extensions; see the complete capability matrix in TEMPLATE-SCHEMA.md. Every supported
layout must remain editable through the UI, never by changing application code.

Saved-document UI must expose **Print Original**, **Print Latest Revision**,
**View Print History**, **Download Original PDF** and download of any authorized
selected revision. Show pinned template name/version and artifact state. Original
means the first successfully captured save revision, even if its artifact is
pending; never choose the earliest ready artifact instead. Pre-Studio baseline
captures are labeled Baseline captured on [date], original appearance unknown,
and must not masquerade as originals. Reapply Different Template is administrator
only, with explicit version selection, preview, mandatory reason and confirmation
warning; it appends a print revision without changing document ID/number/history.

##### Primary AI workflow: external prompt and JSON exchange, no credentials

Phase 4 implements a self-contained prompt builder containing the official schema,
field registry, rules, synthetic example and the user's design instruction. The
user copies it into any compatible external LLM, then pastes/uploads returned JSON.
The app validates it, generates the authoritative PDF preview, and lets the user
edit/save/publish/assign the independent imported draft. No API key, provider setup,
paid service, network request or provider job is required anywhere in this path.

A repair-prompt builder combines the same versioned specification, safe validation
errors and synthetic guidance. It does not automatically include private document
values or the full rejected input; the user can manually submit template-only JSON
to their external LLM. Warn users not to include sensitive data in design text or
external tools. Prompt output contains no real customer/PO data, secrets or asset
bytes; asset references use synthetic placeholders requiring explicit local mapping.
LLM output is always untrusted and can only create a validated editable draft.

Direct compatible-provider integration is a separate **optional enhancement E1**,
outside the core Phase 1–6 delivery dependency chain. If later authorized, implement
administrator-only provider allowlisting, SSRF/redirect/DNS controls, secret storage,
resource budgets and synthetic-only requests. Its absence/failure cannot disable
prompt building, repair prompts, import, preview or the visual editor.

#### 5. Security, isolation and auditing

Reuse cookie sessions and the business-router gate. Initial template authoring,
prompt building/repair/import/publish/assign/reapply/baseline capture is Super Admin only;
employees read only the templates/field capabilities needed by their readable
firms and render with current `print`/`export`. New delegated template roles are
out of scope until approved. Library metadata, versions, assets, assignments,
baseline batches and archived artifacts all require independent server-side firm
authorization. Optional future provider configuration is separately SA-only.

Scope every template to one owner firm initially. Cross-firm reuse is explicit
copy/import into the destination firm with revalidated bindings/assets, not a shared
mutable global template. Assignment must match firm, document kind, published
version and compatible schema/engine. Do not trust a client asset/version ID.

Audit create/import/validation failure/publish/archive/copy/assignment/reapply/
baseline capture/artifact retry/render-failure with actor, firm, kind, template/version,
hash and request ID; never include secrets or full documents. Existing combined
PDF auditing records only the first firm in metadata; future Studio audit must
record member-level authorized firms without leaking cross-firm activity.

Templates are declarative data: strict unknown-key rejection, blocked prototype
keys, registry-enumerated bindings, bounded strings/nodes/images/pages and no
arbitrary expressions, recursion, URLs, SQL, shell, JavaScript, scripts or HTML.
Image decoding verifies MIME/dimensions/bytes and ownership. Phase 5A fonts and 5B
PDF backgrounds require bounded parsing, passive-only content and approved runtime
dependencies before their capability is enabled. These capabilities remain in the
delivery scope even if their safe adapter must be developed later. Sensitive/internal
notes, passwords, OCR evidence, tokens and private paths have no registry entry.
Server-enforced DC visibility overrides any template attempt to expose hidden
financial values. Template JSON cannot change prices/tax/totals or numbering.

#### 6. Final historical preservation policy (approved)

**First successful document save is the mandatory freeze boundary.** No new Issued
state machine is needed. Each transaction captures independent Bill/Invoice/DC print
snapshots and durable pending artifact rows atomically with the existing business
save. Standalone quotation save captures only its own snapshot; conversion leaves
the original quotation snapshot untouched and captures the three new documents
using the applicable assignment state. Numbering, idempotency, relationships and
financial calculations remain unchanged.

Preservation has three independent immutable layers:

1. **Published layout version:** exact canonical content/hash and compatibility;
   legacy Standard/Compact/Letterhead receives an immutable built-in layout identity/
   content fingerprint plus frozen settings, never a fabricated custom version.
2. **Canonical print context:** document number/date, firm identity/contact/logo,
   customer values actually printed, line descriptions/quantities/prices/taxes/
   authoritative totals, remarks/custom values, currency/decimal/locale, visibility,
   legacy configuration, asset/font/background dependencies with hashes, and
   schema/registry/renderer versions. It must suffice without live masters/settings.
3. **PDF artifact:** private immutable bytes and integrity hash, preferred for
   repeat historical print/download. Once ready, return the same verified bytes;
   do not regenerate because the renderer, assignment or master data changed.

Ordinary commercial/presentation edits append contexts derived from the prior
revision, retaining its pinned layout and presentation configuration (including
branding, formatting, fonts and policy). Only edited document/custom values change.
Only explicit authorized reapplication may select a different published layout;
it requires preview, a reason and warning and preserves ID, number and all older
revisions. Reapplication is not permission to silently refresh master data.
Templates/drafts/copies/imports are independent; editing or publishing cannot mutate
another template or published version. Publishing does not change assignments;
assignment changes affect new documents' first saves only. Archiving does not break
historical rendering or remove referenced versions/assets.

No expensive render or external network work occurs in the commercial transaction.
After commit, a recoverable request-driven materializer claims a durable lease and
uses only the pinned context/dependencies. It writes a private temporary file,
verifies PDF/length/hash, promotes it without overwriting existing ready bytes,
and atomically marks the artifact ready. States are pending, ready and failed;
lease/attempt/retry data is durable. Crashes and concurrent requests can resume
without new business records or numbers. No background service/queue is assumed.
The full claim/write/commit/crash reconciliation design is in the migration document.

No ready artifact is silently regenerated if missing/corrupt; report integrity
failure and recover its exact bytes from backup. A pending/failed artifact can be
retried only with its compatible pinned renderer/dependencies. Missing old support
is an explicit failure, never a switch to a current template. Combined PDFs compose
verified historical member artifacts and preserve member revision provenance.

For pre-Studio documents an optional administrator-approved baseline operation
captures currently available legacy appearance with actual capture time and
`historicalAppearanceUnknown=true`. It preserves IDs/numbers/stored money, persists
its PDF, never invents original template versions, never replaces an existing
captured original, and supports resumable/idempotent batches. Baselines are not
originals. No production baseline/migration is run in development.

Normal deletion, template archival and asset replacement never destroy history.
Replacement logos/stamps/signatures/fonts/backgrounds get new immutable asset IDs.
Referenced versions/assets cannot be deleted. Permanent history purge requires a
separate, explicitly confirmed destructive operation; there is no automatic
historical cleanup. Existing purge integration must protect the new reference graph
and must not cascade-delete print history through the current record-deletion path.

#### 7. Risks, decisions and unresolved gates

| ID | Finding / decision | Consequence / required gate |
| --- | --- | --- |
| R1 | No actual issuance transition. | RESOLVED product decision: first save freezes; ordinary edits inherit pinned layout/configuration. No new issuance workflow. |
| R2 | Saved PDFs load current firm/settings, not frozen context. | Snapshot/render integration is required before enabling custom assignment for production. |
| R3 | Saved data is split across canonical/typed/projection JSON; quotation typed lines omit lineTotal/taxRate. | Create a typed adapter and consistency errors; never render a different recalculated financial value silently. |
| R4 | Legacy renderer uses Number for currency/fallback amounts. | Precision/format characterization tests required; separately approve a correction if an independently verified financial defect is found. |
| R5 | Presentation snapshot sequence differs from commercial version and has no optimistic client revision check. | Keep distinct print/template revisions and explicit conflict handling; do not reuse one version field for all meanings. |
| R6 | No asset/artifact backup support outside OCR uploads. | Backup/restore extension and old-format tests must precede production snapshot/custom rollout. |
| R7 | Old cleanup migrations modify snapshots and have no-op down. | Studio migrations must be additive; never use a blanket historical migration rollback as recovery. |
| R8 | UI harness omitted its synthetic external OCR mode. | Authorized one-property test correction sets OCR_MODE=external; default-command rerun result is recorded in TEST-MATRIX.md. Production defaults unchanged. |
| R9 | UI sometimes displays actions that backend denies; renderer errors may appear inside iframe. | New Studio UI must use capabilities and surface structured PDF errors/recovery directly. |
| R10 | Shared-host CPU/memory, page budget, Unicode fonts, PDF composition/background processing unverified. | Verify passive bounded PDF import/composition and font adapters before Phase 5 capability activation; retain full scope in roadmap. |
| R11 | Current APIs expose historical JSON but cannot render an arbitrary saved revision. | Proposed revision-render API must authorize owner firm and use only pinned context. |
| R12 | Activity listing filters a global recent-200 window; some create events lack firm metadata. | New Studio events must carry firm metadata; do not claim old audit history is complete. |

Approved decisions are listed in IMPLEMENTATION-STATUS.md. Remaining technical
work includes actual host budgets, compatible safe PDF composition/background
adapter, font licensing/shaping requirements, and exact destructive-purge procedure.
Full page-size/orientation/editor scope and historical retention protections are
approved requirements, not open questions. Optional provider endpoint policy is
deferred to E1 and cannot block Phase 1 or the credential-free prompt workflow.

#### 8. File-by-file implementation roadmap

These are proposed future phases and files, not approval to start them.

| Phase | Add / change | Responsibility / gate |
| --- | --- | --- |
| 1 | `server/src/shared/document-studio/{template-schema,field-registry,print-contract,api-contract}.ts`; `src/document-studio.ts` | Canonical strict contracts, safe IDs/bindings, schema exporter and shared frontend types. No separate frontend schema. |
| 1 | `server/tests/document-studio-schema.test.ts`, `document-print-contract.test.ts` | Malicious/unknown fields, version compatibility, precise decimal bindings and legacy characterization. |
| 2 | New `server/migrations/<next>_document_studio_library.cjs` | Add templates/versions/assignments/assets only, preserving all current tables and numbering. |
| 2 | `server/src/services/document-template.service.ts`, `document-asset.service.ts`; `routes/document-studio.routes.ts` | CRUD/version publish/assignment/copy/import, ownership, optimistic concurrency, audit; no assignment activation until preservation gate. |
| 2 | `server/src/routes/business.routes.ts` | Mount Studio under existing session boundary; avoid collision with `/records/:id`. |
| 2 | `server/tests/document-studio-library.test.ts` | Isolation, invalid transitions, concurrent publish/assignment, imported asset remapping. |
| 3 | New migration `<next>_document_print_snapshots.cjs`; `services/document-print-context.service.ts`, `document-snapshot.service.ts`, `document-artifact.service.ts` | Approved first-save freeze, inherited edit contexts, durable artifact states/leases and verified immutable files. |
| 3 | `services/transaction.service.ts`, quotation create/edit in `routes/business.routes.ts`, presentation route in `transaction-workspace.routes.ts` | Capture contexts in existing SQL transactions; exactly three records and unchanged number allocation. |
| 3 | `services/pdf.service.ts`, proposed `services/pdf/{legacy-renderer,template-layout,template-painter,pdf-compose}.ts` | Preserve legacy behavior; artifact-first historical output, measured layout, safe verified composition of ready members; no fallback. |
| 3 | `services/backup.service.ts`, `cli/operations.ts` | Asset/artifact archive format and safe restore; read old backups. Revisit local-OCR preflight separately. |
| 3 | `server/tests/document-studio-render.test.ts`, `document-studio-history.test.ts`, `document-studio-backup.test.ts` | Layout, rollback-safe render revisions, reprints after edits, combined failure atomicity and restore. |
| 4 | `src/pages/DocumentStudio.tsx`; `src/components/document-studio/{TemplateLibrary,TemplateEditor,BlockPalette,PropertyPanel,TemplateAssignments,StudioPreview}.tsx` | Working library/editor/import/export/preview/publish/assign UI with keyboard access and undo. |
| 4 | `src/document-studio/{editor-reducer,client}.ts`, `src/pages/DocumentStudio.css` | Canonical reducer and shared HTTP client, abortable previews, conflict handling and existing design tokens. |
| 4 | `src/App.tsx`, `types.ts`, `components/Sidebar.tsx`, `pages/Settings.tsx` | Authorized navigation and assignment entry points without replacing existing settings/routes. |
| 3–4 | `services/document-baseline.service.ts`; `routes/document-studio.routes.ts`; `src/components/DocumentPreview.tsx`, `TransactionDetails.tsx`, `pages/DocumentEditor.tsx` | Resumable legacy baseline capture, original/latest/history/download, pinned template information, administrator preview/reason/confirmation reapply. |
| 4 | `tests/document-studio-ui.mts`, existing `tests/ui-acceptance.mts` | Nontechnical full journey plus legacy workflow regression; isolated synthetic data. |
| 1, 4 | `shared/document-studio/{prompt-contract,schema-export}.ts`; `services/template-prompt.service.ts`; `src/components/document-studio/{PromptBuilder,RepairPrompt,TemplateImport}.tsx`; `server/tests/document-studio-prompts.test.ts` | Phase 1 defines prompt/repair contracts; Phase 4 delivers design → copy prompt → external LLM → paste/upload JSON → validate/PDF/edit/publish/assign, without keys/jobs/provider. |
| 5A | Shared schema/registry v2; `services/pdf/template-layout.ts`; `src/components/document-studio/{PositionInspector,PageSetup,CustomFields,VisibilityEditor}.tsx`; tests | Fixed/flow layout, drag/resize/reposition, A4/A5/Letter/custom, orientation, page variants, four custom-field scopes, bounded declarative visibility, immutable font dependencies. |
| 5B | Shared schema v3; `services/{document-asset,document-background}.service.ts`; `services/pdf/{pdf-compose,template-painter}.ts`; editor background/stationery controls; tests | PDF/image backgrounds and preprinted stationery, safe passive parsing, multipage mapping and visual parity. No new source code per supported user layout. |
| E1 optional | `services/template-ai.service.ts`, provider routes/config/secret handling; optional `DirectAiGenerator.tsx`; tests | Separately authorized direct-provider enhancement only; not required for core delivery or primary AI workflow. |
| 6 | `package.json`, `server/package.json`, `docs/smart-document-studio/*`, deployment instructions | Release checks, migration/backup rehearsal and operator/user guide. No production rollout until all critical gates pass. |

All future phases rerun baseline server/UI/typing/build checks and update the
status/test matrix. Financial formula changes, new issue states, added document
records or a new UI framework are outside this roadmap.
