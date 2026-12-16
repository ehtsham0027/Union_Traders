# Smart Document Studio - Template schema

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

## Phase 5B — strict schemaVersion 3

V3 retains schema identifier `union-traders.document-template` and field registry version 1. It requires the v2 `design` and a strict `stationery` object. V1/v2 stay separate strict branches, so their canonical bytes and validation shape are preserved. Generated JSON Schema comes from `v3TemplateStructureSchema`; application semantics also check geometry, financial policy, dependency ownership and hashes.

Stationery shape:

```json
{"version":1,"mode":"full","offset":{"x":0,"y":0},"first":null,"continuation":null,"final":null,"overrides":[]}
```

Mode is `full` (A) or `preprinted` (B). Every mapping is null or a strict background object with `assetId`, 64-character SHA-256, `sourcePage` (1–20), `box: {x,y,width,height}`, normalized top-left `crop: {x,y,width,height}`, `fit`, `alignX`, `alignY`, `rotation`, `scale`, `opacity`, `layer` and boolean `visible`. Unknown properties, expressions, URLs and nonfinite numbers fail. Boxes must remain within the selected output page. Crop fractions must remain within the original source page. `alignX` is left/center/right; `alignY` top/center/bottom; `fit` contain/cover/stretch. Right-angle rotation and scale 0.1–4 are bounded. Above-layer opacity is at most 0.3; behind-layer opacity is at most 1.

Overrides are at most 100 unique `{page,background}` entries for output pages 1–100. A null numbered override deliberately suppresses artwork on that page; removing the override restores inheritance. Null final means no final-specific override. On a one-page output, a supplied final background takes precedence over first. Artwork never creates pages. An out-of-range source page fails publication/rendering rather than reusing another page. At most 19 unique asset identities plus the built-in font remain allowed by the existing print dependency contract.

`upgradeV2ToV3` clones its input and adds empty stationery; it is deterministic and has no database side effects. The API explicitly creates a new draft identity with optimistic revision/idempotency checks. V3 print contexts require the exact stationery object and owned background dependencies (`background-pdf` / `application/pdf`, `background-image` / PNG or JPEG). V1/v2 contexts reject stationery or background dependencies. Context/template comparisons use canonical serialization, not object key order.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A schema v2 ? implemented contract

The v1 schema, canonical serialization and renderer remain supported. A v1 root
still rejects `design`, alternative paper sizes, custom dimensions and landscape.
V2 is explicit (`schemaVersion: 2`) and requires `design.version: 1`. Registry,
print-contract and serialization identities retain version 1. These identities do
not mean that a preserved v1 JSON object is upgraded or reserialized.

| V2 extension | Contract |
| --- | --- |
| `page.size` | `A4`, `A5`, `Letter`, `custom` |
| `page.orientation` | `portrait` or `landscape`; landscape swaps base width/height |
| Custom dimensions | `width` and `height`, both required only for custom, finite 144?2000 PDF points |
| Standard dimensions | A4 595.28?841.89; A5 419.53?595.28; Letter 612?792 points |
| `design.placements` | Exactly one entry per top-level header/body/footer block, unique `blockId` |
| Geometry | `first:{x,y,width,height}`, plus `continuation` for every/last elements |
| Page participation | `on: first | every | last`; item table must be `every` |
| Typography | `direction:auto|ltr|rtl`, optional owned `fontAssetId` and explicit `boldFontAssetId` |
| `design.fields` | Up to 64 unique typed custom definitions |
| `design.customElements` | Custom field ID and first/continuation geometry; up to 64 |
| `design.itemColumns` | Up to 10 declared item custom-field columns, positive relative widths |

Only the item table repeats item data. V2 requires its one item table at the top
level. Nested row content remains atomic. The explicit v1 upgrader flattens row
leaves into independently positioned elements in source column order; IDs, bindings
and values are retained. It packs a deterministic initial draft, not a promise of
pixel equivalence to flow pagination. Dense upgrades can need geometry repair.
They remain separate drafts and cannot save/publish/render successfully until valid.

Custom definitions have `id,label,scope,type,required,default,choices`. Scopes are
static, firm, document and item. Types are text (4000 characters), finite number
(?1e9), boolean, real calendar date (YYYY-MM-DD), or choice (at most 30 allowlisted
labels). Null/empty is allowed only when optional. A required static definition
needs a valid default. Custom numeric fields never calculate or replace authoritative
financial bindings. Unknown executable properties and arbitrary lookup paths fail.

Visibility is a bounded declarative DNF: `condition.any[]` has 1?8 groups, each with
`all[]` of 1?8 predicates `{fieldId,op,value}`. `op` is `eq`, `neq` or `present`.
IDs must name declared non-item custom fields; equality values must match their
type. No JavaScript, expressions, regex, property traversal or external callbacks
are supported. Required identity, table and totals content cannot be conditional.
Conditions cannot bypass the firm Delivery Challan visibility policy.

Every rectangle must fit the actual page margins. Overlaps are rejected even when
authored conditions might be mutually exclusive. First-only and final-only elements
are conservatively treated as coexisting for a one-page document. Runtime metrics
check shaped grapheme widths, line extents, atomic groups and table progress.

Font assets are static single-face TrueType (`font/ttf`) only: at most 2 MiB each,
80 SFNT tables, 20,000 glyphs, four referenced font identities and 6 MiB aggregate
per template. The parser checks table bounds, required outlines, embedding rights
and glyph metadata. Restricted/no-subsetting/bitmap-only rights, font collections,
variable/color/SVG fonts and compressed containers are rejected. Metadata records
family, PostScript name, units, glyph count, rights, Arabic/Urdu coverage and parser
compatibility. Actual text still requires glyph-by-glyph checking at render time.

See `fixed-design.ts` and `template-schema.ts` for executable schemas and
`GET /schema?version=2` for the generated external JSON Schema. The earlier v1 JSON
example below remains valid and intentionally remains the first JSON example.

---

### Phase 4 editor contract

The schema stays v1, A4 portrait and flow-based. No positioning, condition AST,
custom fields, embedded fonts or backgrounds have been added. All eight component
families plus rows, bands and page fields use the same strict shared schema as
import, validation, publication and PDF rendering. Only supported properties appear
in the inspector. Invalid geometry/policy/required-content issues remain visible
and prevent successful save/publication rather than inventing a compatible layout.

Editor changes pass structure validation; semantics are continuously reported.
Deleting mandatory content or duplicating the one item table can produce a visible
semantic error until corrected. No unsupported property is introduced. Clipboard
operations copy only validated in-memory blocks with regenerated nested IDs; they
never evaluate pasted code. Undo history retains at most50 revisions. Shared model
tests cover roundtrip, deletion, cloning, undo/redo/branching and rejection of HTML/
unknown properties for all four document kinds. Financial values remain read-only.

The new `studio-contract.ts` defines only workflow DTOs: fixture profiles, bounded
plan input, item confirmation and safe plan metadata. It is not a second template
schema. Plans retain the exact v1 print context and source/preview integrity hashes.

Earlier phase specification and future v2/v3 requirements follow unchanged.

### Canonical template schema architecture

Phase 2 persistence keeps v1 unchanged. `api-contract.ts` adds the optional strict
image manifest/remapping fields to the existing import DTO; `library-contract.ts`
aliases that DTO for draft creation and adds copy/archive/version revision DTOs.
No second layout schema or financial evaluator exists. `serializeTemplate` and
`hashTemplate` remain the authority for immutable candidate JSON/SHA-256. Drafts
store canonically ordered layout JSON; exports contain that layout and a safe
dependency manifest, not server ownership/storage paths or embedded image bytes.
Private ownership/byte checks occur after shared structure/semantics validation.
Schema validation is explicitly distinct from authoritative PDF validation.
Phase 3 now performs that authoritative PDF validation before operational publish.
It renders real synthetic short,100-row and tall-row cases through the same measured
worker used for custom preview/artifacts, parses actual PDFs, then rechecks revision,
layout hash, firm policy/branding/settings and immutable image identities before
inserting a new operational version. Existing pending candidates are never promoted
or overwritten. Create/import/editor/renderer still share the same strict v1 schema.

V1 rows are relative-width atomic groups, totals keep together, and oversized atomic
groups fail with a block ID. Body text and table rows may split across measured lines.
All header/footer page counts are resolved in a second pass with actual digits.
Built-in font glyphs are checked; unsupported scripts require later embedded-font
support and are rejected clearly. Limits include100 pages,20MiB PDF,1M measured
characters,1000 items, existing4MP/2MiB per-image limits,8MiB encoded/8MP decoded aggregate images and20 dependencies per print context.
Page, text, image or band overflow is an error, never a clipped or substituted layout.

Phase 0 revised specification • Identifier `union-traders.document-template`.
Flow v1 is the approved initial foundation, not the final editor scope. Phase 1
implements shared schemas, pure validators, JSON Schema export and prompt/repair
utilities. Phase 2 implements protected JSON import and library persistence using
the same v1 layout schema. The editor and custom rendering remain deferred.

#### One schema for every producer

The authoritative strict Zod discriminated unions are implemented in
`server/src/shared/document-studio/template-schema.ts`; infer TypeScript from Zod,
re-export into React and generate a JSON Schema for external copy/paste LLM prompts.
Installed Zod 4.6.7 provides native `z.toJSONSchema`; `json-schema.ts` exports
draft-2020-12 with recursive references directly from that schema, with no new
dependency or handwritten parallel schema. Future editor commands, imports, AI responses, draft saves,
publish and render load pass this exact validator and semantic checks. Prompt and
repair-prompt generators embed that same official schema/registry/rules/example;
they require no provider credentials or app-to-model API. Reject
unknown schema/registry versions instead of guessing a conversion. Upgraders are
explicit, deterministic, tested and create a new draft, preserving old versions.

Schema version describes structure; draft revision supports conflict detection;
published version identifies immutable content; rendererVersion describes layout
semantics. These must not share one `version` property with ambiguous meaning.

#### Root shape

| Property | Type / rule |
| --- | --- |
| `schema` | Exact identifier above. |
| `schemaVersion` | Literal 1. |
| `fieldRegistryVersion` | Literal supported registry version. |
| `name` | Trimmed 1–120 character display name. |
| `documentKind` | One of bills, invoices, delivery-challans, quotations. |
| `page` | A4 portrait initially; finite point margins and header/footer band heights. |
| `theme` | Approved built-in font family, font sizes/weights, hex colors, spacing tokens. |
| `bands` | Bounded `header`/`footer` block arrays with repeat policy. |
| `body` | Ordered, bounded flow blocks. Stable unique string IDs throughout tree. |

Firm ID, asset ownership, draft/published status, database IDs, secrets, provider
configuration and business values are server-owned envelope metadata, never import
authority. A copied/imported layout receives destination ownership from the
authenticated request, not from the JSON. Imported asset references must be
revalidated/remapped; no automatic asset downloading.

#### Initial block vocabulary

| Block | Allowed content / layout |
| --- | --- |
| `text` | Literal plain text, approved typography/alignment, wrapping. No HTML/Markdown execution or interpolated expressions. |
| `field` | One enumerated registry binding with compatible format; optional literal label. Financial fields cannot have literal numeric substitutes or calculations. |
| `row` | Finite columns with bounded relative widths and child blocks; no unbounded nested layout. |
| `spacer` | Bounded finite point height. |
| `rule` | Bounded width/thickness/color. |
| `image` | Authorized immutable PNG/JPEG assetId or `firm.logo` binding; fit contain, finite width/height, no URI/path. |
| `itemsTable` | Exactly one document item source, ordered registry columns with compatible formats and widths; repeat header; documented long-row splitting. |
| `totals` | Fixed subtotal/tax/grand-total registry bindings, approved labels and visual style; no arbitrary summation expressions. |
| `signature` | Literal label and line; no signature execution, certificate or invented signer. |

Implemented v1 API details: rows contain `{width, blocks}` columns; images use
`source: {type:'binding', binding:'firm.logo'}` or
`{type:'asset', assetId:'opaque-id'}`, finite width/height and `fit:'contain'`.
Rules have finite width/thickness/color. Text/field/signature blocks support the
shared optional style (fontSize, bold, align, color); field labels and empty
behavior are explicit. Geometry checks validate finite dimensions and region
constraints; actual font measurement/pagination is a later renderer responsibility.

In initial v1 there are no general loops/condition expressions. Optional empty fields use `empty: hide|dash`;
item repetition is built into itemsTable, and page repetition into bands. Financial
visibility comes from the print policy, not template-authored conditions. Reject
financial blocks in repeating bands initially to reduce misleading repeated totals.
No fixed overlays in initial v1: visual placement edits flow order, row widths,
spacing and bands. Fixed positioning and safe declarative visibility are mandatory
final capabilities, delivered in v2/Phase 5A as specified below; they are not optional.

#### Example v1 layout (synthetic, proposed)

```json
{
  "schema": "union-traders.document-template",
  "schemaVersion": 1,
  "fieldRegistryVersion": 1,
  "name": "Simple Bill",
  "documentKind": "bills",
  "page": {
    "size": "A4",
    "orientation": "portrait",
    "margins": { "top": 44, "right": 44, "bottom": 44, "left": 44 },
    "headerHeight": 40,
    "footerHeight": 20
  },
  "theme": { "fontFamily": "Helvetica", "fontSize": 10, "color": "#10263f", "accentColor": "#c58b24", "spacing": 8 },
  "bands": {
    "header": { "repeat": "everyPage", "blocks": [
      { "id": "firm-name", "type": "field", "binding": "firm.name", "format": "text" }
    ] },
    "footer": { "repeat": "everyPage", "blocks": [
      { "id": "page-number", "type": "field", "binding": "page.number", "format": "integer", "label": "Page" }
    ] }
  },
  "body": [
    { "id": "title", "type": "field", "binding": "document.title", "format": "text" },
    { "id": "number", "type": "field", "binding": "document.number", "format": "text", "label": "Number" },
    { "id": "date", "type": "field", "binding": "document.date", "format": "date", "label": "Date" },
    { "id": "customer", "type": "field", "binding": "customer.name", "format": "text", "label": "Customer" },
    { "id": "items", "type": "itemsTable", "source": "items", "repeatHeader": true, "splitTallRows": true, "columns": [
      { "binding": "items[].description", "label": "Description", "width": 5, "format": "text" },
      { "binding": "items[].quantity", "label": "Qty", "width": 1, "format": "quantity" },
      { "binding": "items[].unitPrice", "label": "Unit price", "width": 2, "format": "money" },
      { "binding": "items[].taxAmount", "label": "Tax", "width": 2, "format": "money" },
      { "binding": "items[].lineTotal", "label": "Amount", "width": 2, "format": "money" }
    ] },
    { "id": "totals", "type": "totals", "bindings": ["totals.subtotal", "totals.tax", "totals.grandTotal"], "keepTogether": true },
    { "id": "remarks", "type": "field", "binding": "document.remarks", "format": "text", "empty": "hide" }
  ]
}
```

The example is tested against the implemented pure v1 validator and generated
external JSON Schema. No HTTP importer is implemented yet. Publication must also
check required identity/date/customer/item/total fields
for the selected kind; missing financial columns may be acceptable only under
explicit kind/visibility policy (especially DC). Template labels can customize
wording, but binding identity remains visible to the author and cannot be relabeled
into a different numerical meaning unnoticed in the validation summary.

#### Validation and budgets

Implemented foundation limits (host profiling still required before rendering): 256 KiB layout
JSON, 200 total nodes, tree depth 4, 20 columns maximum, text 4,000 characters per
block, fonts 6–36pt, finite positive dimensions within page content width and height,
0–100pt spacers, at least one item table and at most one totals block in body.
Reject negative/NaN/Infinity values, duplicate IDs, cyclic references, unsupported
fonts/colors, invalid bindings/formats and margins leaving no usable area.

Proposed image limits: PNG/JPEG, 2 MiB compressed, decoded max 4 megapixels, up to
10 assets per template; verify actual bytes and decoder dimensions. Proposed render
limits: existing max 1,000 item rows, 100 pages per document, at most four combined
documents, request-level time/memory budgets measured before acceptance. These
are new Studio limits, not a claim that the legacy renderer already enforces them.
Layout/measurement loops must guarantee progress and abort safely at budgets.

Block text is rendered literally. Block/metadata keys `__proto__`, `prototype` and
`constructor`, external URLs, shell/SQL/script properties, expression syntax and
foreign asset IDs are rejected. Server renderer must read only validated known
properties, not spread imported JSON into SQL, fs options or PDFKit constructors.
No template-supplied financial transformations, percentage rules or formulas.

##### Validation boundaries and generated-schema semantics

Use `parseJsonInput` for bounded raw JSON and `validateTemplate` for untrusted layout
objects. It preflights plain JSON, unsafe keys/accessors/cycles/nonfinite values and
size before recursive Zod parsing, then emits stable code/path/blockId errors.
`templateStructureSchema` describes syntax; `templateSchema` adds context-independent
semantic refinements. Generated JSON Schema cannot express registry cross-field
formats/scopes, global ID/node/depth rules, mandatory content, all region constraints,
passive literal/interpolation restrictions or runtime financial policy; those must
also run in `validateTemplate` before any future boundary accepts a layout.

`validateTemplate` defaults DC financial visibility to hidden and accepts an explicit
validated caller policy. That parameter is **not authorization**: a future server
must obtain it from its authorized/frozen context, never the uploaded layout. Field
blocks, table columns, totals and bands are checked; image URLs/formulas/metadata
overrides are structurally rejected. Template literals/labels reject active tags,
script URIs and binding/expression interpolation. Arbitrary literal text cannot
read financial data; validation cannot prove the truthfulness of text typed by a
human, establish asset ownership or verify image/font/PDF bytes.

API schemas are pure request/response shapes; future routes must use the guarded
validators and sanitize Zod issues rather than expose raw library error objects.
Semantic errors in guarded validators include canonical paths and block IDs; repair
prompts omit supplied messages, raw values/JSON and block IDs and allowlist paths.

##### Canonical serialization and content hashes v1

`canonical.ts` validates content and serializes a domain envelope containing
serializationVersion=1, contentType=template|print-context and content. Object keys
sort lexicographically by UTF-16 code units; arrays retain order; JSON encodes
strings/numbers without whitespace and maps -0 to 0. UTF-8 is the hash encoding.
No Unicode normalization or decimal-string normalization occurs: `1.00` and `1.0`
remain distinct. Undefined, accessors, prototypes/functions, sparse arrays, cycles,
nonfinite numbers and over-budget content are rejected before serialization.

Server-only `document-studio-hash.service.ts` computes SHA-256; the browser re-export
contains no Node crypto/service code. Layout content excludes mutable DB revision/
actor/assignment metadata by strict schema. Print hashes include their immutable
provenance. Hashing validates content but is not proof of ownership, authenticity,
captured business truth or artifact storage. Template hash validation deliberately
permits policy-gated DC fields; actual publication/rendering must separately enforce
the captured visibility policy using `validateTemplate`.

#### Lifecycle and compatibility

Draft → validate/preview → immutable published version → explicit firm/kind
assignment. Editing published content creates a **separate** draft; publishing a new
immutable version never edits an old draft/template/version or moves assignments.
Copy/import creates independent editable layouts with destination-owned asset refs.
Archive stops new assignment but preserves all versions and historical renders;
active future assignments must be explicitly replaced before archive completes.
Draft revision conflicts return 409 and preserve
local edits for reload/copy/merge. Import is always a draft; AI output is always a
draft; neither can publish or assign by embedding flags in JSON. Credential-free
prompt generation is the initial AI workflow; direct providers are optional E1 only.

Publishing requires syntax, semantic and bounded synthetic layout checks; real
documents may still contain exceptional content. Such render failures return a
clear error identifying the affected block/document, offer draft repair or a new
assignment/revision, and do not silently switch layouts. Pinned published versions
use their compatible pinned engine only when materializing a pending/failed artifact;
ready historical artifacts are returned byte-for-byte without engine regeneration.
Missing support/dependency or ready-artifact corruption is an explicit error.

#### Approved preservation contract shared by every schema version

First successful save pins layout content/version/hash, print values, presentation
configuration and every dependency, with immutable print context and durable pending
artifact state in the commercial transaction. Ordinary edits append new print
revisions using the previous pinned layout/configuration, not current assignment.
Only administrator-confirmed, previewed reapplication with a reason can change a
saved document's template; document ID, number and all prior revisions stay intact.
After verified post-commit artifact creation, print/download use preserved bytes.
Legacy settings and built-in layout fingerprints receive the same protection.

Asset manifest entries record immutable identity, content hash, role, media type,
size and parser/font compatibility. Replacing a logo/image/stamp/signature/font/
background creates a new identity, never updates referenced bytes. Published layout
and context hashes use a defined canonical serialization (sorted object keys,
array order preserved, decimal strings unmodified), with a versioned hashing rule.
Referenced versions/assets cannot be deleted; archive/normal deletion is non-destructive.

#### Mandatory full-scope extension roadmap

Every schema version has one shared strict validator and editable UI support.
An extension is not considered delivered until its importer, prompt export, visual
editor, authoritative renderer, snapshot capture, backup and regression tests all
understand it. Never flatten an advanced layout into an uneditable image or convert
it silently to v1. Upgrading creates an independent draft/version and never rewrites
published JSON, preserved context or artifact bytes.

| Required capability | Schema / implementation phase | Acceptance and safeguards |
| --- | --- | --- |
| Flow blocks, header/body/footer | v1, Phase 1 contract + Phase 3 renderer + Phase 4 editor | Editable order/spacing/regions, repeat bands, no HTML/CSS execution. |
| Fixed-position elements | v2, Phase 5A | Point-based finite x/y/width/height, explicit page/region anchoring, safe layer order, collision/overflow validation. |
| Dragging, resizing, repositioning | Flow v1 Phase 4; full fixed v2 Phase 5A | Pointer and keyboard controls; edits canonical JSON, not app source. |
| A4, A5, Letter, custom dimensions | A4 portrait v1; all sizes v2 Phase 5A | Custom point dimensions have measured limits, valid printable area and rotation semantics. |
| Portrait and landscape | v2, Phase 5A | Explicit width/height orientation, margins/bands recomputed and validated. |
| First-page and continuation layouts | v2, Phase 5A | Page variants declare reusable regions/positions, deterministic continuation; preserve IDs/asset dependencies. |
| Configurable tables/columns | v1 Phases 3–4; advanced positions/page variants v2 | Column order/width/labels, row splits, repeated headers, no recalculation. |
| Static custom fields | v2, Phase 5A | Typed literal template values with stable IDs, no executable expressions. |
| Firm custom fields | v2, Phase 5A | Versioned definitions and authorized firm values captured at first save; existing revisions never rehydrate live values. |
| Document custom fields | v2, Phase 5A | Scoped typed values captured on save; explicit value edits create print revisions retaining pinned layout. |
| Item custom fields | v2, Phase 5A | Typed per-line values using stable identities/order; preserve on conversion/revisions; no financial formulas. |
| Safe declarative visibility | v2, Phase 5A | Closed predicate AST over approved fields, bounded depth/nodes; cannot override financial visibility policy. |
| Logos/images/stamps/signature sections | Images/signature lines v1 Phase 4; positioned stamps/signature assets v2 Phase 5A | Immutable authorized passive image assets; signature image is not a digital signing system. |
| Font dependencies | Built-in fingerprints v1; approved immutable font assets v2 Phase 5A | License/format/shaping/size verification, compatible engine pin; language coverage explicitly tested. |
| Image/PDF backgrounds | v3, Phase 5B | Immutable passive assets, safe PDF-page import/composition adapter, page mapping, rotation/crop/fit and layering. |
| Preprinted stationery | v3, Phase 5B | Explicit mode suppresses only background/stationery art on output while keeping aligned fields; capture mode/offsets in print context; no silent print-time toggle on a preserved revision. |
| Page numbers and page count | v1 Phases 3–4; page variants v2 | Bounded two-pass layout, per-document numbering in combined output. |
| Multipage pagination | v1 Phase 3; mixed fixed/flow and backgrounds v2/v3 | No overlap/truncation; repeated regions and row splitting; finite resource budgets. |

##### Declarative extensions: data only

v2 visibility nodes are limited to `all`, `any`, `not`, `exists`, `equals` and typed
bounded comparisons with registry/custom-field IDs and typed literal operands.
There is no eval, JavaScript, template string execution, SQL, arbitrary property
path, shell or general function call. Evaluate using an exhaustive AST interpreter
over immutable context with strict node/depth budgets. Financial privacy policy is
applied before predicates; templates cannot turn hidden financial fields back on.

Custom field definitions have stable IDs, scope, data type, label and bounded
validation rules. Values live outside layout JSON except static scope. Document/
item/firm values are captured in the canonical context, immutable per print revision.
No custom field can alias/overwrite core number/date/financial bindings or provide
a competing financial total. Missing required values cause clear validation errors.

v2 fixed/flow collision rules must define fixed regions' reserved space, stacking,
repeat/first/continuation applicability, unplaceable overflow and long text behavior;
do not silently clip values. v3 PDF uploads reject encryption, embedded files,
JavaScript/actions/forms/external references and oversized page/object counts;
bounded passive import strips/rejects active content, with tested adapters under
the actual host. Background processing cannot execute imported PDF content.
Exact parser/font libraries and resource budgets remain technical gates before
enabling those capabilities; they do not reduce the approved final scope.

Phase 4 authorization makes Phase 5A RTL and multilingual typography plus immutable
font embedding mandatory future scope. The language/fixture corpus, including
Urdu/Arabic shaping coverage, must be defined and tested in that phase. These are
not implemented by v1 or certified by Phase 1 contracts.
Administrator storage-usage reporting is a proposed later enhancement, not an
automatic asset/artifact deletion mechanism.
