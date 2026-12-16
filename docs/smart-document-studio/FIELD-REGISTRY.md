# Smart Document Studio - Field registry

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

## Phase 5B — stationery is presentation, never financial data

No financial binding, formula, item calculation, tax rule, inventory behavior, document type or registry version is added. The four supported output kinds remain bills, invoices, delivery challans and quotations. V3 inherits the complete v2 typed field and declarative condition model. Delivery Challan policy is applied to dynamic content exactly as before; neither background mappings nor print mode can enable hidden financial bindings.

`stationery` is immutable presentation metadata, separate from business/custom-field values. Artwork can contain passive static printing, but cannot bind or compute business values. Financial values in dynamic fields, tables and totals remain authoritative captured decimals. Mode B suppresses only background artwork: document identity, item rows, totals allowed by policy, conditions, stamp/signature image elements and page numbers remain dynamic. An uploaded stationery file is operator-provided static artwork: the application cannot identify whether a static number or text in that artwork is semantically misleading. Review the actual full-stationery PDF before publication; use stationery without customer-specific or financial values.

Offsets are in points (±36 on each axis), are applied uniformly to dynamic elements and cannot rewrite values. The captured stationery object pins mode, offsets, immutable asset SHA-256 and all source-page mappings. Editing a business record preserves it. Reapplication preserves authoritative document/items/totals/custom fields and creates a new print revision.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A custom fields and snapshots

The authoritative registry v1 and all financial fields remain unchanged. Quantity,
unit price, tax rate/amount, line total, subtotal, tax and grand total continue to
come from canonical saved financial strings. Custom fields cannot change these
bindings, introduce formulas, traverse objects or override DC visibility.

| Scope | Source | Preservation |
| --- | --- | --- |
| Static | Typed default in immutable template definition | Pinned template/version hash |
| Firm | Owned firm directory `customFields`, edited by Super Admin | Captured on first save; retained on ordinary edits |
| Document | Transaction/quotation `customFields` | Typed values captured per print revision |
| Item | Each saved line's `customFields` | Captured by line order per print revision |

Definitions are local to a template version. A shared transaction can supply the
union of fields for its Bill, Invoice and Delivery Challan; each print context
captures only applicable definitions. Conflicting IDs/types across linked layouts
are shown as an editor error and must be resolved by the author. There is no custom
financial evaluator. Number means a nonfinancial finite typed value, not money.

`customFields` on print contexts is optional to preserve the exact canonical shape
of historical contexts. When present it is `{firm,document,items}` with typed scalar
maps. Static values resolve from the pinned layout. Required values, calendar dates,
choices, booleans and numeric ranges are checked before capture and at rendering.
Default resolution is deterministic; missing required values fail without inventing
business values. Publication/preview use explicitly synthetic fixture values.

`GET /custom-fields` supplies definitions from the assigned version for new records,
or the pinned version (and linked document's pinned version) for existing records.
It checks firm access. `CustomDocumentFields` provides typed document and item input
in the existing transaction/quotation editor. Firm custom values are managed in the
fixed designer after saving the definition; changes affect future first captures.

Visibility predicates reference declared non-item field IDs only. Item custom fields
are printed through explicit table columns. Conditions never receive raw financial
records, code execution, network access or arbitrary dotted paths.

Earlier registry and preservation source maps follow unchanged.

---

### Phase 4 field-selection implementation

The visual editor reads the existing frozen field registry directly. Search covers
labels and canonical paths; categories are Document, Firm, Customer, Purchase order,
Items, Totals, Formatting and Page information. Each entry shows its type and current
availability, with an authoritative read-only description. Page bindings target a
band; image bindings use the image block; item fields are selected within the table.
Unavailable Delivery Challan financial fields are disabled by the actual owner-firm
policy fetched through the authorized authoring context endpoint. Backend schema,
policy and dependency validation remains authoritative regardless of UI state.

No financial values are editable in the Studio, no formulas are accepted and no
commercial values are supplied to prompt/repair endpoints. Reapplication reads its
commercial, branding and formatting values from the preserved context. Baselines
read exact stored values with the existing DECIMAL comparison; they never repair
or recalculate saved values. Earlier authority registry/audit follows.

### Field registry and canonical document data contract

Phase 2 note: the registry, financial bindings and canonical print contract remain
unchanged. Library create/save/import/copy/version staging call the exact shared
`validateTemplate`. Delivery Challan visibility is loaded from the destination
firm's stored `templates['delivery-challans']` settings (`showPrice`, `showTax`,
`showTotals`); default remains hidden. An allowed price does not authorize totals
or an invalid item/document binding context. Cross-firm copy revalidates destination
policy and rolls back new asset rows/files on rejection. No client policy or
financial override is accepted. Phase 2 never reads customer/PO/commercial values
into templates and never recalculates totals. Phase 3 now captures saved contexts.

Phase 3 authority: the context adapter reads newly saved document JSON inside the
existing transaction, requires exact decimal strings, and compares transaction
totals/lines/tax rates against stored DECIMAL rows (equality only, no recalculation).
Quotations compare grand total and typed line fields; their subtotal/tax/lineTotal
remain saved JSON values where the existing quotation table has no such columns.
Inconsistent or missing required values abort the save/capture; no silent repair.
Canonical lines now exist before the atomic first-save comparison.

Branding/settings/assignments are read with current locking reads under the firm
mutex. Captured firm logos become private immutable image dependencies; unsaved
previews use transient images without saving records/assets. Actual font resource
hashes, layout/version/hash and image identities are pinned. Provenance records
document/transaction/audit-snapshot/print IDs, capture kind/time and actor.

First save sets original before any PDF exists. Ordinary edits update only approved
document/customer/PO/item/totals values from the authorized save and retain pinned
brand, format, policy, presentation settings and dependencies. Saved output resolves
immutable context/artifact bytes. Unsaved saved-document edits pass `documentId` and
inherit the same pin. Compatibility records have no fabricated original; internal
explicit baseline capture never runs automatically.

Phase 1 foundation • 2026-12-13 • Shared field registry/print contracts and pure
validators are implemented. First-save freezing, inherited pinned edit context and three-layer
preservation are approved mandatory behavior, not pending product decisions.

#### Current sources of truth

`workflow-policy.service.ts:totals` is the authoritative calculation for new and
edited documents. With Decimal.js it rounds each quantity × price to 2 places
(ROUND_HALF_UP), calculates percentage tax when supplied, accepts an explicit
tax amount (requiring a reason for disagreement with a supplied rate), sums line
amounts/tax, and returns `subtotal`, `taxTotal`, `amount` and normalized line values.
Grand total is subtotal plus tax. No adjustment/discount or item-class tax rule
exists. SQL DECIMAL and mysql2 `decimalNumbers:false` preserve decimal strings.

Canonical transaction data and typed rows are persisted by
`transaction.service.ts`. Bill/Invoice/DC JSON projections in
`uts_business_records.data` contain shared financial snapshots and independent
number/presentation data. **Before Phase 3, the PDF route rendered these JSON
projections**. Phase 3 captures verified immutable contexts for new saves and uses
those preserved contexts/artifacts for output. `uts_transactions.data` does not contain
each document's independent number/remarks. Quotation JSON and its typed projection
are maintained independently by `snapshot()` / `syncRelationalMaster()`.

Draft preview calls the same server totals with validated unsaved inputs. Saved
PDF generation reads stored amounts; later customer/catalogue prices must never
replace historical snapshots. Numeric values converted to Number in UI display
are not authoritative print inputs. Raw OCR fields are suggestions/evidence, not
approved commercial values.

#### Current printable fields and proposed binding mapping

`data` below means selected document projection for saved rendering; for draft
rendering it means validated unsaved input enriched by server totals. `firm` and
`settings` are currently loaded live. Every proposed binding is read-only.

| Proposed registry key | Current authoritative source / behavior | Canonical type / notes |
| --- | --- | --- |
| `document.kind` | Registry row `kind`; draft validated query kind | Enum: bills, invoices, delivery-challans, quotations. No PO layout generation. |
| `document.title` | Fixed map in `pdf.service.ts` | Text; localized title mapping, not arbitrary business status. |
| `document.number` | `data.number`; number reserved by allocateNumber | Text; never generate a number from a template. Draft placeholder/override is explicitly unreserved. |
| `document.date` | `data.date` | ISO date string; separate from PO date, formatted without timezone date shifting. |
| `document.status` | Stored `data.status`; draft `Draft preview` | Text; Converted list status is derived separately and must not be silently substituted for historical stored status. |
| `customer.name` | `data.customer` saved name snapshot | Text; do not fetch current customer name/address for historical rendering. |
| `purchaseOrder.number` | `data.po` reviewed/manual value | Optional text; not OCR metadata. |
| `purchaseOrder.date` | `data.poDate`, persisted canonical `po_date` | Optional ISO date; identity uses original PO date. |
| `firm.name` | Current firm registry `data.name` | Text; snapshot for future historical contexts. Stored document `data.firm` is not current renderer's header source. |
| `firm.address` | Current firm registry `data.address` | Optional multiline text. |
| `firm.phone` | Current firm registry `data.phone` | Optional text. |
| `firm.email` | Current firm registry `data.email` | Optional text. |
| `firm.taxNumber` | Firm registry JSON `taxNumber` | Optional text; not a typed `uts_firms` column. |
| `firm.logo` | Firm registry JSON `logoDataUrl` | Current inline PNG/JPEG; future immutable asset reference, never a URL/path from template. |
| `items[].description` | `data.items[i].description`; typed description snapshot | Text, currently max 2,000 characters per line. No Type/Unit/Source binding. |
| `items[].quantity` | `data.items[i].quantity`; SQL DECIMAL(20,6) | Nonnegative decimal string, up to 6 decimal places. |
| `items[].unitPrice` | `data.items[i].price`; SQL `unit_price` | Decimal string, 2 places; historical saved price. |
| `items[].taxRate` | Optional `data.items[i].taxRate` | Nullable decimal percentage string, up to 6 places; not inferred by renderer. Typed quotation lines do not store it separately. |
| `items[].taxAmount` | `data.items[i].tax`; SQL `tax_amount` | Decimal string, 2 places. |
| `items[].lineTotal` | `data.items[i].lineTotal`; transaction typed `line_total` | Tax-inclusive decimal string, 2 places. Current legacy fallback uses Number(quantity) × Number(price) + Number(tax); custom adapter must not silently use that fallback for inconsistent saved records. |
| `totals.subtotal` | `data.subtotal`; canonical typed `subtotal` | Decimal string, 2 places; before tax. |
| `totals.tax` | `data.taxTotal`; canonical typed `tax_total` | Decimal string, 2 places. |
| `totals.grandTotal` | `data.amount`; typed `grand_total` | Decimal string, 2 places. |
| `document.remarks` | `data.documentRemarks ?? data.remarks` | Text; empty documentRemarks deliberately suppresses general remarks. |
| `presentation.header` | `settings.templates[kind].header` | Layout-owned static text, snapshotted or migrated into template; not a financial binding. |
| `presentation.footer` | `settings.templates[kind].footer` | Static terms/footer text. |
| `presentation.receivedByLabel` | Legacy setting or `Received by` | Static signature label; no actual signer identity is stored. |
| `presentation.authorizedByLabel` | Legacy setting or `Authorized by` | Static signature label; do not fabricate digital signatures. |
| `format.currency` | Current `settings.currency || PKR` | Three-letter currency code; captured in print context, not user template arithmetic. |
| `format.moneyPlaces` | Current `settings.decimalPlaces ?? 2` | Integer 0–2; display precision, no recalculation of saved values. |
| `format.locale` | Current renderer hardcodes `en-PK` | Initially en-PK; explicit supported allowlist for future options. |
| `page.number`, `page.count` | Not currently printed | Renderer-owned positive integers, resolved after layout; per document in combined output. |

`document.id`, transaction/source/customer IDs, record snapshot ID and template
version/hash are render-envelope provenance, not freely selectable visual fields
initially. A future registry addition must define privacy, null/display and source
rules explicitly. Customer phone/address/contact are stored in masters but are
not currently printed or snapshotted with documents; initially omit those bindings
rather than invent historical data. Firm `contact` is also not printed today.

The final scope additionally includes typed static, firm, document and item custom
fields in schema/registry v2 (Phase 5A). Only values explicitly selected for printing
are captured, with stable definition ID, type, label/value and definition version.
Do not pull new master fields into a historical revision automatically. Any future
customer/contact/custom field used in the layout must be frozen with that revision.

#### Implemented canonical print envelope v1

```ts
type PrintKind = 'bills' | 'invoices' | 'delivery-challans' | 'quotations';
type DecimalText = string; // strict decimal regex and bounded scale, never float
type PrintEnvelopeV1 = {
  contractVersion: 1;
  fieldRegistryVersion: 1;
  mode: 'draft' | 'saved';
  provenance: {
    firmId: string;
    documentId: string | null;
    transactionId: string | null;
    recordSnapshotId: string | null;
    printSnapshotId: string | null;
    originalPrintSnapshotId: string | null;
    printRevision: number | null;
    capturedAt: string; // server supplied; not business document date
    historicalAppearanceUnknown: boolean;
    captureKind: 'draft' | 'first-save' | 'edit' | 'reapply' | 'legacy-baseline';
    parentPrintSnapshotId: string | null;
    reason: string | null; // required nonblank for reapply/baseline
  };
  document: {
    kind: PrintKind; title: string; number: string; date: string;
    status: string; remarks: string;
  };
  firm: {
    name: string; address: string | null; phone: string | null;
    email: string | null; taxNumber: string | null;
    logo: { assetId: string; sha256: string } | null;
  };
  customer: { name: string };
  purchaseOrder: { number: string | null; date: string | null };
  items: Array<{
    description: string; quantity: DecimalText; unitPrice: DecimalText;
    taxRate: DecimalText | null; taxAmount: DecimalText; lineTotal: DecimalText;
  }>;
  totals: { subtotal: DecimalText; tax: DecimalText; grandTotal: DecimalText };
  format: { currency: string; moneyPlaces: 0 | 1 | 2; locale: 'en-PK'; timezone: string };
  policy: { showPrices: boolean; showTax: boolean; showTotals: boolean };
  presentation: {
    header: string; footer: string; receivedByLabel: string; authorizedByLabel: string;
  };
  dependencies: Array<{
    identity: string; sha256: string;
    role: 'logo' | 'image' | 'builtin-font'; // v1 only; future roles are not accepted yet
    mediaType: string; compatibilityVersion: string;
  }>;
  rendering:
    | { mode: 'legacy'; legacySettings: object; builtinLayoutId: string;
        layoutHash: string; rendererVersion: string; templateSchemaVersion: number }
    | { mode: 'custom'; publishedVersionId: string; publishedVersionOrdinal: number;
        templateName: string; templateHash: string; rendererVersion: string;
        templateSchemaVersion: number };
};
```

The illustrative `object` legacy type above is a strict effective-settings schema
in `print-contract.ts`: layout/font/accent, visibility/quantity/PO/remarks/signature
flags, header/footer and signature labels. Renderer compatibility identifiers are
currently closed contract tags `legacy-pdfkit-v1` and `studio-pdfkit-v1`; they do not
claim that a new runtime renderer exists. Resolved image bytes will be supplied via a
separate server-owned asset map, never persisted as arbitrary paths. PDF engine
receives an immutable envelope and validated layout, not database credentials or
request objects. Required strings and decimal values are validated before use.

v1 supports only its declared asset roles (logo/image/built-in font). The wider role
set (stamps/signatures/fonts/backgrounds) remains mandatory as v2/v3 capabilities activate.
Unsupported dependencies are rejected until that schema/renderer/contract version
supports them. Print contract v2 adds strict `customValues` partitions for static,
firm, document and ordered item scopes, validated against pinned field definitions;
v3 adds explicit background/stationery/page-variant print modes and dimensions.
Each active template schema maps to one supported canonical print-contract version;
no unvalidated extension bags or silently ignored fields are permitted.

Legacy layouts preserve a real built-in identity/content hash and effective
Standard/Compact/Letterhead configuration. Do not invent a previously published
custom version for legacy or pre-Studio data. Dependency identity/hash includes the
original logo, font implementation and any image/stamp/signature/background bytes.
The owning snapshot retains these even after assets are replaced in the library.

New saved contexts must preserve source decimal values exactly; formatting may
add separators/currency but cannot change the calculation. Missing/corrupt saved
financial fields raise `PRINT_CONTEXT_INVALID` with authorized recovery details.
Existing malformed historical records remain on explicit legacy handling until
reviewed; no Studio migration rewrites their totals. Draft values alone may call
the current authoritative calculation service because they are not saved yet.

#### Approved context inheritance and artifact authority

First save captures this immutable context and a durable **pending** artifact row
atomically with the existing business save. New transactions capture three separate
contexts; standalone quotes capture one; quote conversion preserves the quote and
captures the new Bill/Invoice/DC. Unsaved new-document preview resolves the current
assignment; saved-document editing preview derives from its prior pinned context.

Ordinary commercial/presentation edits append a new context with only the explicitly
edited document values changed. Retain pinned layout, branding/contact/logo, legacy
presentation, locale/currency/decimal format, financial policy and dependencies;
never rehydrate them from current master/settings/assignment rows. Inherited values
are not frozen financial edits: authorized commercial updates still use the existing
authoritative calculation, while untouched values retain their original snapshots.
Explicit administrator reapplication selects a new layout after preview, mandatory
reason and confirmation; it preserves business ID/number/financial values/history
and must show any layout dependency changes. It does not silently refresh master data.

Artifact state lives outside this immutable context: pending → ready or failed,
failed → pending on a safe retry. Generate only after commit, from pinned context
and dependencies; verify stored bytes and SHA-256 before ready. Ready artifact bytes
are the preferred print/download authority, including after engine upgrades. Missing
or corrupt ready bytes produce an integrity/recovery error, never automatic
regeneration or current-template fallback. Current user/firm authorization is still
checked each time, independently of the historical visibility policy in the context.

Original print selects the first captured **first-save** revision, not the current
assignment or first ready artifact. A pre-Studio baseline records actual capture
time/unknown original appearance and remains labeled baseline; it must never be
advertised as original. See migration document for durable original/latest pointers,
baseline batch idempotency and materialization recovery.

#### Binding rules and delivery challan policy

Registry entries include key, type, scope (document/item/page), nullable behavior,
supported format enum, label, allowed document kinds and financial classification.
Item bindings are only usable in items-table cells; page values only in allowed
page bands; no arbitrary dotted-path lookup, indexes, prototype traversal or
functions. Currency/date/quantity/text formats are closed server-owned operations.
v2 custom fields and safe visibility predicates use enumerated, authorized field
IDs and an exhaustive bounded AST interpreter; they never execute expressions.

DC prices/tax/totals are removed from the resolved render view before template
layout unless the captured server-side firm policy permits them. Validate both
direct field blocks and table columns against that policy; static text cannot
substitute for a bound financial cell. Unknown fields are errors. Default DC
policy hides all three financial groups; quantity/description remain available.

Explicitly excluded: credentials, session/reset tokens, internalNotes,
taxOverrideReason, source PDFs/paths, raw OCR, audit metadata, backups, arbitrary
customer objects, adjustments, due date, project reference, stock/inventory and
any uploaded executable code. Template fields never write back to these sources.

#### Phase 1 pure-contract guarantees and limits

`validatePrintContext` validates v1 shape, exact bounded decimal strings, dates,
origin/parent/original pointers, legacy/custom identity, dependency shape/hash links,
and supported versions. Draft provenance has null saved identities/revisions and
captureKind=draft. First-save is revision 1 with original=self and no parent;
legacy-baseline is revision 1, original=null and appearance unknown. Subsequent
revisions require a distinct parent and coherent original/unknown flags. Reapply
and baseline reasons are nonblank. Dependency identity is not ownership proof.

`validateRevisionInheritance(previous,next)` compares two validated contexts:
same document/firm/kind/transaction, sequential revision, original pointer retained,
parent link correct. Ordinary edits retain rendering/dependencies, firm identity,
format/policy and presentation; explicit reapply retains document values/number,
customer/PO/items/totals, firm, formatting/policy and presentation while allowing
selected rendering/dependency changes. Database permissions, preview confirmation,
asset ownership and authorized edits must still be checked in later services.

`validateAuthoritativeValues` compares supplied source items/totals exactly without
calculating or rounding. Shape validation alone cannot prove that a sum is correct;
the existing commercial service remains authoritative. Snapshot capture/persistence,
master-data loading, artifact creation and enforcement in live document saves are
not implemented in Phase 1. These functions establish contracts, not operational
historical preservation. HIST-01–HIST-17 remain NOT RUN.

The credential-free AI prompt/repair workflow exports only this official registry,
schema, rules and synthetic examples. It does not query saved contexts, master
values, dependencies or artifacts. Direct provider integration is optional E1.
