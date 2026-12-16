# Smart Document Studio - User guide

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

## Phase 5B — Background & Stationery

Create a v3 stationery template, or open a saved v2 draft and choose **Create v3 stationery draft**. This creates an independent draft; existing published templates and documents keep their appearance. V1 can first create a v2 fixed draft. The currently inspected installation already has 004 and 005. On another installation, a migration-required response must be investigated against its actual ledger/schema before any separately authorized change.

In **Background & Stationery**, upload a local passive PDF, PNG or JPEG. Select its immutable asset, choose first/continuation/final or a specific output-page mapping, and select the original source PDF page. **Review original artwork** opens the actual uploaded PDF with page and zoom controls. Full stationery artwork appears behind the existing element canvas. Turn on **Position artwork** to drag first/continuation artwork; numeric controls support every mapping, sizing, crop, fit, alignment, right-angle rotation, opacity and watermark layering. Undo/redo includes these changes. Use **Use on first & continuation** for a common starting mapping. Changing the selected asset replaces a mapping, never the stored file.

A specific-page null mapping suppresses artwork on that output page. Remove the page override to inherit the normal mapping again. A final mapping, when supplied, also applies to a single-page document. Output pagination still follows dynamic item rows, not the artwork page count. Watermarks above text are limited to 30% opacity. Review contrast manually for complex artwork.

Choose **A · Full stationery** to print artwork and dynamic content, or **B · Preprinted paper** to print dynamic content only. Set alignment offsets (±36 PDF points per axis) and review **Server PDF preview**. A point is 1/72 inch; use printer scaling 100% / actual size and a physical test sheet to calibrate the intended printer. Printer margins and mechanical registration cannot be guaranteed by a PDF preview. Invalid crop, unsupported artwork, missing dependencies or off-page dynamic content fails explicitly.

Save, review the server-generated publication PDF and publish an immutable version. Assign it only for future first saves. An existing document keeps its captured mode, offset, background hashes, fields and fonts even when a draft or assignment changes. To switch an existing document to preprinted stationery, publish that mode as a new version, then use **Print history & recovery → Reapply template**, review the proposed PDF, supply the reason and confirm. Original and earlier PDFs remain selectable. There is no print-time mode toggle.

The default preview now renders the actual server PDF pages in the browser. Page/zoom controls, **Native PDF viewer** and byte-identical download are available. Arabic/Urdu still require explicit inspected embedded fonts on dynamic elements. The designer canvas is an editing aid; the server PDF is the authority. Restore exact missing assets from backup instead of uploading replacements under new identities.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A: fixed document design

In Document Studio, create a template with **v2 fixed positions**, or open a saved
v1 draft and choose **Create v2 fixed draft**. This creates another template draft;
your v1 template, published versions and saved documents keep their history.
Save v1 edits before upgrading. A dense converted layout may need rearranging.

Choose A4, A5, Letter or custom dimensions, then portrait or landscape. Dimensions
are PDF points (72 points = one inch); custom dimensions describe the portrait base,
and landscape swaps them. Changing paper does not silently scale or rearrange your
design. The validation panel identifies boxes that need moving or resizing.

Select **First page** or **Continuation page**. Select elements in the layer list or
on the paper. Drag to move; drag the corner to resize. Numeric x/y/width/height fields
provide precise placement. Arrow keys move one point; Shift+Arrow moves ten. Use
Undo/Redo or Ctrl+Z/Ctrl+Y. Choose first/every/last page participation and copy first
geometry to continuation when appropriate. The item table repeats inside its own
rectangle and paginates through complete measured rows/lines.

Text, registry fields, tables, totals, rules, signature lines and image assets remain
editable. Financial values are read-only bindings. Stamp and signature images are
ordinary owned PNG/JPEG assets; uploading an image never creates a digital signature
or a certificate. A custom image can be selected in the image inspector.

For Arabic/Urdu, upload a licensed static TrueType font and select **Embedded font**
on each relevant element. Choose auto, RTL or LTR direction and text alignment.
Select an explicit bold face if bold text uses an embedded font. The designer loads
the selected private face for its canvas; **Server PDF preview** remains the authority
for shaping, wrapping, all glyphs and pagination. Missing glyphs and overflow produce
errors instead of substituted fonts or clipped PDFs.

Define custom fields with a stable ID, scope, type, required/default rules and choice
list if needed. Static defaults belong to the template. Firm values can be saved in
the designer after saving its definition; they affect future first captures. Document
and item values appear as typed input in the existing transaction/quotation editor.
Place a non-item custom field or add an item custom column. Definitions can be edited;
remove referencing placements/conditions before deleting a definition.

Visibility controls show an optional element when a declared custom field is present,
equal or not equal to a typed value. Imported layouts may use the bounded any/all
combination. There are no executable formulas. Required content and Delivery Challan
price/tax/total policy remain protected by server validation.

Review **Server PDF preview** using short, 100-row and long-description fixtures.
The canvas is an authoring aid. Resolve validation errors, save, review publication
PDF and publish an immutable version. Assign separately for future first saves.
Existing documents change layout only through the existing reviewed reapplication
workflow; original/latest and all earlier ready PDFs remain available.

A 409 save conflict retains your local edits and offers server reload or an independent
copy. Missing font/image bytes require restoration of the original asset, not an
upload replacing its identity. An installation awaiting its separately authorized
additive migration reports that boundary; ordinary v1 features remain available.

Known limits: static single-face TTF only; four fonts/6 MiB per template; overlaps
are rejected even when conditional; complex upgrades need layout review; reader
extraction heuristics vary. MuPDF logical extraction and standard ActualText are
verified for the shipped Arabic/Urdu/mixed corpus. PDFium raw extraction may report
visual order; use a logical-text-capable reader for that API use case.

Screenshots and sample PDFs: [samples/phase5a/README.md](samples/phase5a/README.md).
Earlier Phase 1?4 guidance follows.

---

### Using Document Studio - Phase 4

Sign in as Super Admin and open **Document Studio** from the sidebar. An existing
valid login session can restore automatically; authoring APIs still require it.
Employees cannot open administrative drafts or Studio operations. Choose a firm and
document type. The library shows draft revision, immutable versions, assignment,
archive state and modification time. Search filters the displayed page; use page
controls for additional results. Copy can duplicate within a firm or safely copy
images and layout into another authorized firm. Archive retains history and refuses
templates that are still assigned.

Create a named template, then use the left component library, centre A4 design guide
and right property inspector. Click or keyboard-select a block, edit its supported
properties, duplicate/delete/reorder it, and configure row widths/table columns.
Use Page to edit margins/bands/theme. The field search explains read-only types and
policy availability. Select an image block to upload a verified local PNG/JPEG or
bind the firm logo. Canvas samples are guides; they are not financial values.

Save explicitly. Ctrl+S saves; Ctrl+Z/Shift+Ctrl+Z undo/redo; Ctrl+D duplicates;
Ctrl+C/V copies/pastes a selected block; Delete removes it outside text controls.
Typing retains ordinary text shortcuts. Unsaved navigation warns before discard.
On revision conflict, local changes stay visible: reload only after confirmation or
save an independent recovery draft. There is no unsafe autosave or silent merge.

Use Preview PDF with short, long-description or100-row fixtures. Actual server PDF
supports multipage navigation and zoom. Errors retain the draft; select an issue to
find its block and retry after correcting geometry, content, assets or policy.
Open Versions to restore/export an immutable version or review publication. Review
the actual PDF, acknowledge it, enter a reason and confirm publication. Publication
validates real short/multipage/tall output. Assign that exact version separately and
confirm the reason. Assignments affect future first saves only; saved documents keep
their pinned appearance. Built-in assignment can also be restored explicitly.

AI prompt / Import generates an official self-contained prompt with synthetic data.
Use design instructions only; never enter private customer/PO/financial data. Copy it
to your chosen external service, paste/upload JSON, and validate it. Invalid input
produces structured errors and a safe repair prompt; paste corrected JSON and
validate again. Import creates an independent draft. Export contains image manifests,
not image bytes. Export-manifest images require matching local image hashes; select/upload them in
the import dialog. For AI image placeholders without a manifest, upload/select a
local PNG/JPEG for each reference; the application remaps IDs before creating the
independent draft. No
provider key, paid subscription or external application API call is required.

Open Original / latest / print history in document preview, or the Studio's Print
history & recovery tab. Print/download Original, Latest or an exact revision with
your current firm permissions. Artifact hashes are checked on retrieval. Pending/
failed artifacts offer explicit retries; ready missing/corrupt PDFs require exact
backup restoration. Retrying never creates another commercial document or number.

For a compatibility testing record, original appearance is unknown. Super Admin
can request an explicit baseline, enter a reason, create a durable plan, review the
actual proposed PDF and acknowledge that it is a newly captured baseline. Confirm
that document only. Original stays unavailable. For reapplication, select an exact
published version and reason, compare current/proposed PDFs and confirm the warning.
This appends a print revision while preserving identity, number, saved amounts,
branding, formatting, original and earlier PDFs.

Optional batches select up to20 same-firm/same-kind eligible documents. Plans last
30 minutes. Every item requires its own preview and explicit confirmation. Close and
resume using the saved plan ID; completed items remain completed. Expired/conflicting
items require a new plan/review. No batch runs automatically. Restored plans always
expire so that stale confirmations cannot be replayed after recovery.

Current limits: A4 portrait flow, standard Latin PDF fonts, bounded image/page/render
budgets. Embedded fonts/RTL/fixed positioning/custom fields are Phase5A; backgrounds/
stationery are Phase5B. Full shared-host/disaster/release acceptance remains Phase6.
The existing letterhead clipping defect from Phase3 remains separately documented.
Earlier implementation-time guide/specification follows as historical context.

### Smart Document Studio user guide

Phase 3 adds custom rendering and preserved PDFs to the backend library. There is
no new Studio navigation/editor/history screen yet. The internal assignment
value `legacy` means that existing built-in layout; the owner confirms that the
installation and records are still entirely for testing.

For API testing, sign in as Super Admin, upload local PNG/JPEG images to the private
asset endpoint for the selected firm, then create/import a valid v1 layout. Use
returned revision tokens for draft saves. Validate for schema/policy/dependencies;
this does not approve PDF rendering. Export/import or copy creates independent
drafts. Cross-firm copies duplicate image dependencies into the destination firm.
Archive retains versions and images. A referenced image cannot be deleted; replace
draft references first, and retain immutable version dependencies.

Publishing now runs real PDF validation. After successful publication, an explicit
firm/type assignment affects future first saves only. Existing saved revisions keep
their pinned layout and bytes. A stale409 requires reloading; invalid dependencies require
upload/remapping; integrity503 requires restoring exact bytes from backup.
Employees can read only firm-authorized published metadata; pending candidates
and drafts are never shown. Full no-code generation/edit/publish/assign/print
remains the later-phase workflow described below.

Phase 0 revised specification • The Studio is not available in the application yet.
This document distinguishes current operations from the intended future workflow.

Phase 1 supplies validation/schema/hash/prompt utilities; Phase 2 added protected
library/import/asset APIs; Phase 3 adds operational publication, first-save contexts
and preserved PDFs. There are still no full Studio/editor/history screens. The
complete no-code user workflow described below remains
planned. Developers can import pure contracts from `src/document-studio.ts`; no
provider key or app-to-LLM API is needed for the prompt-building foundation.

#### What works today

- Sign in to the application; an existing valid session may restore automatically.
- Create a transaction manually, review a purchase order or convert a quotation.
  Confirm save creates one Bill, one Invoice and one Delivery Challan as Draft.
  A quotation saved independently creates only a quotation.
- In Settings, select a firm and configure Document templates: Standard, Compact
  or Letterhead, built-in fonts/accent, header/footer, quantities, PO reference,
  remarks and signature lines. Delivery Challan financial values are hidden unless
  enabled. Super Admin saves these settings.
- Update firm identity/logo in Firms. Future first saves use current identity/settings;
  preserved documents retain their captured branding and formatting. Pre-Studio test
  records use explicitly labeled compatibility output, with no claimed original.
- Preview, print and download generated PDFs using the server renderer. Print
  requires the firm's print permission; download requires export. Original PO
  files remain the actual retained PDF, not a generated document template.
- Super Admin can edit a saved document's presentation number/remarks from preview.
  The API also permits remarks-only edits for employees with firm edit permission;
  number overrides require Super Admin. Earlier numbers stay reserved.

There is no visual block editor or full AI workflow UI yet; protected JSON import,
publication/assignment and preserved PDFs work through the backend. There is no new
Issued state transition. Both save buttons retain the same existing save behavior.
First successful save freezes appearance; ordinary edits append inherited revisions.
The current preview shows generation/pending errors with retry rather than saving
an error response as a PDF. Missing/corrupt ready bytes require exact backup restore.

#### Intended Studio workflow (future phases only)

1. **Choose a firm and document type.** Open Document Studio and select Bill,
   Invoice, Delivery Challan or Quotation. Templates belong to that firm and type.
   Existing purchase order originals are not redesigned here.
2. **Start a draft.** Create manually, copy an authorized template or import the
   supported JSON format. For AI assistance, describe the design and choose
   **Build AI Prompt**. No API key, provider configuration or paid service is needed.
3. **Copy, generate, import and repair.** The app produces a self-contained prompt
   with the official schema, fields, rules and example. Copy it into any compatible
   external LLM of your choice. Paste/upload the returned template JSON into Studio.
   The app validates it and generates a server PDF preview; then edit and save the
   independent draft. For invalid JSON, use **Build Repair Prompt**, copy the safe
   error guidance to the LLM and import its correction. No direct provider job is
   involved. Describe colors/headings/spacing, not customer details, private purchase
   orders, credentials or real documents. The app does not send records to the LLM.
4. **Edit visually.** Add/reorder text, bound fields, images, item table, totals,
   signature lines and page bands. Select data fields from a list. Amounts/prices/
   tax/totals are read-only bindings; there is no formula editor. Keyboard movement
   and undo/redo provide an alternative to dragging. The initial editor uses flow
   blocks; the completed editor also supports fixed positioning, resizing, custom
   fields, safe visibility rules, page variants and backgrounds as described below.
5. **Preview and validate.** The editing canvas is a design aid; the server PDF
   preview is authoritative. Check short/long descriptions and multipage examples.
   Delivery Challan financial visibility follows the firm's policy regardless of
   template requests. Correct highlighted block/field errors before publishing.
6. **Publish a version.** Review and publish an immutable template version. Editing
   it later creates a new draft/version. Publishing alone does not assign it.
7. **Assign it.** Explicitly choose the published version for the selected firm's
   document kind. This affects the first save of future new documents only. Existing
   documents, including ordinary edit revisions, retain their pinned layout and
   presentation configuration. Bill/Invoice/DC may have different templates while
   remaining the same three linked business documents.
8. **Save freezes the appearance.** The first successful save captures an immutable
   print context and pending PDF state for each generated document; a quotation has
   its own snapshot. Quote conversion preserves it and captures the three new
   documents. No new Issued step is introduced. PDF generation runs after save;
   if it fails, retry PDF preparation, not transaction creation. Studio does not
   create extra business documents/numbers or change the financial calculation.
9. **Choose the historical output.** Saved preview offers Print Original, Print
   Latest Revision, View Print History, Download Original PDF and download of a
   selected revision. Show the pinned template name/version and pending/ready/failed
   status. Original is the first-save captured revision; if its PDF is pending,
   prepare/retry that revision rather than print another. Latest uses its own
   preserved artifact. Once ready, repeated output returns the same PDF bytes,
   even after renderer, master data or template changes.
10. **Edit without replacing history.** Commercial or remarks edits append a new
    print revision using the previous pinned layout/configuration. The original PDF
    stays available. Changing a firm logo/address or catalogue/customer data does
    not automatically update saved document printouts.
11. **Reapply only explicitly.** A Super Admin chooses Reapply Different Template,
    selects the exact published version, previews it, enters a mandatory reason,
    reviews the warning and confirms. This appends a new immutable print revision
    with an audit trail while preserving ID, number and all prior revisions/PDFs.
    It never silently refreshes master values or overwrites the original.

#### Complete editor scope and incremental delivery

Phase 4 delivers flow editing, regions, configurable tables, logos/images/signature
lines, page numbering, multipage preview, library/assignment and credential-free
AI prompt/repair/import. Phase 5A adds fixed-position drag/resize/reposition,
A4/A5/Letter/custom page dimensions, portrait/landscape, first/continuation layouts,
static/firm/document/item custom fields, safe visibility conditions and positioned
stamp/signature assets. Phase 5B adds PDF/image backgrounds and preprinted stationery
mode (print aligned values without background artwork). Fonts/dependencies remain
immutable and validated. All supported layouts must be editable without changing
application source code. The flow-only first version is not the final product scope.

#### Legacy capture and retention

Legacy Standard/Compact/Letterhead saves receive the same frozen settings/branding
and preserved PDFs as custom templates. A pre-Studio document's original appearance
may be unknown. A Super Admin may plan, preview and approve a resumable baseline
capture batch: it preserves existing IDs/numbers/financial values, captures today's
available legacy appearance with the actual capture date, and labels it **Baseline;
original appearance unknown**. It never claims to recover the original or overwrite
a captured original/baseline. Original actions are unavailable for baseline-only
records; users can explicitly select/download the labeled baseline instead.

Archiving templates and normal deletion retain historical print records/assets.
Referenced published versions/assets cannot be deleted. Replacing logos, stamps,
signatures, fonts or backgrounds creates new immutable asset identities. Permanent
history purge is a separate explicitly confirmed destructive operation; there is
no automatic historical artifact cleanup. Do not run production baselines during
development.

#### Planned recovery behavior

| Situation | Expected action |
| --- | --- |
| No AI API configuration | Use Build AI Prompt → external LLM → JSON import/repair; this is the primary supported path, with no credentials or paid service requirement. |
| Imported JSON rejected | Read the schema/block error, correct the file or export a supported version; never execute imported scripts. |
| Concurrent edit | Keep local work, reload latest draft or save as an independent copy; do not silently overwrite. |
| PDF pending/failed after save | View the pending/failed state and safe error; retry preparation of that same revision. Do not save another transaction or allocate another number. Missing old dependencies require compatible recovery, not current-template fallback. |
| Preserved PDF missing or corrupt | Ask the administrator to restore its exact verified bytes from backup; do not regenerate or replace a ready original silently. |
| Custom layout cannot render | Review error/request ID and restore missing pinned dependencies or explicitly preview/reapply a corrected version as Super Admin. This creates a new revision; old artifacts remain unchanged. |
| Published template archived | Historical documents keep its immutable version. Choose an active published version for future assignments. |
| Original logo/asset missing | Recover the referenced immutable asset from a verified private backup; do not substitute another firm's image. |
| Need to reproduce an old PDF | Choose Original/Latest/History explicitly; preserved ready bytes are reused. Pre-Studio baselines are separate and labeled honestly. |

Operational backup/restore remains an administrator/server task. Users do not
upload backups as templates. Studio assets and historical PDFs must be included
in the tested backup extension before production use.
Backups must retain drafts/versions/assignments, all immutable dependencies, contexts,
original/latest/baseline pointers, every PDF/hash and pending/failed retry state.
Restored historical printing must work independently of current assignments.
Direct provider integration, if later added, is optional and cannot replace or block
the credential-free prompt/repair/import workflow.
