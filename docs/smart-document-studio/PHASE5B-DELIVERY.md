# Phase 5B delivery - backgrounds and stationery

Phase 5A is COMPLETE; Phase 5B is IMPLEMENTED AND VERIFIED LOCALLY; Phase 6 is NOT STARTED. Documentation reconciliation found migrations 004 and 005 already applied on the configured installation. Earlier blanket unmigrated-installation claims are withdrawn. This reconciliation ran no migration, deployment, reset or business-data write. See [Phase 6 readiness](PHASE6-READINESS.md) and [read-only migration evidence](samples/phase5b/reconciliation/active-installation-migrations.json).

## Behavior delivered

Strict schema v3 adds immutable PDF/PNG/JPEG stationery to the existing fixed designer. Explicit v2-to-v3 upgrade creates an independent draft. First, continuation, optional final and numbered output-page mappings support source-page selection, positioning, crop, fit, scale, right-angle rotation, alignment, opacity, visibility and bounded watermark layering. One mapping is selected per output page, with explicit overrides taking priority.

Mode A composes stationery with dynamic content. Mode B suppresses only stationery; dynamic identity, fields, items, authorized totals, stamp/signature elements and page numbers remain. Mode, offsets, background hashes and mappings are pinned in immutable print contexts. Ordinary edits retain them. Changing an existing document uses reviewed, reasoned reapplication and creates another history revision. Original/latest pointers and ready PDF bytes are preserved.

PDFKit remains the dynamic renderer. The pinned pure-JS adapter @cantoo/pdf-lib 2.11.1 imports vector page resources without flattening the document. Arabic/Urdu shaping, logical ActualText and embedded fonts survive composition. Repeated rendering with identical pinned inputs is byte-deterministic. Passive inspection rejects encrypted/malformed/active/form/external PDFs, compressed object streams, unsupported filters, Type3/PostScript/calculator resources and unembedded nonstandard fonts. Missing dependencies fail with exact-restoration guidance.

The default browser viewer now paints the actual server PDF onto a canvas, with local PDF.js worker/fonts, page/zoom controls, native viewer and exact-byte download. Tests inspect actual page ink. Letterhead cursor clipping is corrected for new captures under legacy-pdfkit-v2, while historical legacy-pdfkit-v1 behavior is retained. The legacy comparison has 137 out-of-page glyphs; the corrected sample has zero.

## Review artifacts

- [Designer screenshot](samples/phase5b/ui/stationery-designer.png), [original PDF page review](samples/phase5b/ui/original-artwork-page2.png).
- [Actual browser full preview](samples/phase5b/ui/full-rendered-preview.png), [continuation preview](samples/phase5b/ui/continuation-rendered-preview.png), [preprinted preview](samples/phase5b/ui/preprinted-rendered-preview.png).
- [Explicit reapplication](samples/phase5b/ui/explicit-reapplication.png), [390px history](samples/phase5b/ui/history-390.png), [768px history](samples/phase5b/ui/history-768.png).
- [Full stationery, multipage, RTL](samples/phase5b/multipage-full.pdf), [preprinted and alignment](samples/phase5b/multipage-preprinted-aligned.pdf), [numbered page suppression](samples/phase5b/multipage-page2-suppressed.pdf).
- [Full multilingual A4](samples/phase5b/bills-A4-portrait-full.pdf), [preprinted multilingual A4](samples/phase5b/bills-A4-portrait-preprinted.pdf), [64-case format matrix](samples/phase5b/format-matrix.json).
- [Cropped/rotated image watermark](samples/phase5b/image-cropped-rotated-watermark.pdf), [dynamic stamps/signatures on preprinted paper](samples/phase5b/stamp-signature-preprinted.pdf), [large passive vector artwork](samples/phase5b/large-passive-vector.pdf).
- [Corrected Letterhead](samples/phase5b/letterhead-corrected.pdf), [legacy comparison](samples/phase5b/letterhead-legacy-comparison.pdf), [independent clipping counts](samples/phase5b/letterhead-comparison.json).
- [Independent contact sheet](samples/phase5b/independent-contact-sheet.png), [independent glyph/RTL/font report](samples/phase5b/independent-pdf-inspection.json), [browser PDF extraction report](samples/phase5b/ui/independent-inspection.json).
- [Encrypted empty-target restore proof](samples/phase5b/backup-restore-proof.json), [large-background resource proof](samples/phase5b/large-background-resource-proof.json), [artifact SHA-256 manifest](samples/phase5b/artifact-manifest.json).

## Exact commands and results

Commands run from the repository root in PowerShell unless noted. UI flags are process-local; the full browser command explicitly clears focused-mode flags. Logs are copied as UTF-8 text with terminal color escapes removed; assertions and result counts are preserved.

| Command | Result |
| --- | --- |
| `npm test --workspace server` before implementation | PASS: 103/103, 248079.8799 ms; preliminary Phase 5A baseline |
| `$env:STUDIO_V2_UI_ONLY='true'; npm run test:ui` before implementation | PASS: accepted Phase 5A focused browser baseline |
| `npm test --workspace server` final tree | PASS: 117/117, zero failures, 448619.8539 ms |
| `node --import tsx --test tests/studio-editor-model.test.ts` | PASS: 1/1 four-kind editor roundtrip / bounded history / schema rejection |
| `node --import tsx --test server/tests/studio-v3.test.ts` | PASS: 4/4, including 64 kind/format/orientation/mode PDFs and deterministic render equality |
| `node --import tsx --test server/tests/studio-v3-library.test.ts server/tests/studio-v3-resources.test.ts` | PASS: 8/8; 45 tables, 14 files, all 10 restored ready PDFs byte-identical |
| `$env:STUDIO_V3_UI_ONLY='false'; $env:STUDIO_V2_UI_ONLY='false'; $env:STUDIO_UI_ONLY='false'; $env:STUDIO_REGRESSION_OUTPUT='.tmp/phase4-ui-regression'; npm run test:ui` | PASS: complete Phase 1-4 commercial/editor/OCR/permissions/recovery and Studio library/history/reapplication browser assertions |
| `$env:STUDIO_V2_UI_ONLY='true'; npm run test:ui` final | PASS: Phase 5A upgrade/fonts/RTL/drag/resize/undo/conditions/continuation/responsive regression with actual PDF canvas |
| `$env:STUDIO_V3_UI_ONLY='true'; npm run test:ui` final | PASS: Phase 5B upload rejection/acceptance, upgrade, original source-page review, canvas ink, zoom/page navigation, mapping/drag/undo, both modes, publication/assignment and confirmed history reapplication |
| `.tmp/pdf-review/Scripts/python.exe server/tests/inspect-studio-v3-pdfs.py docs/smart-document-studio/samples/phase5b` | PASS: 72 corpus PDFs / 29,459 glyphs plus 4 browser PDFs / 6,089 glyphs; no parser warnings; extracted authoritative reapplication text unchanged |
| `npm run typecheck` | PASS: frontend and server TypeScript |
| `npm run build` final | PASS: frontend and server production output; deferred PDF.js size advisory described below |

[Verification logs](samples/phase5b/verification/) record the complete results. API error lines are expected rejected-input/permission/conflict tests when the suites still report zero failures. Independent inspection uses PDFium, MuPDF and pypdf, with parser warnings treated as failures. It verifies both print modes, first/continuation/final/page suppression, embedded Amiri, Arabic/Urdu/mixed-direction logical extraction, nested ActualText, missing/replacement glyphs and page-edge geometry. Browser PDFs are independently inspected, including unchanged extracted authoritative content between original full stationery and proposed preprinted reapplication.

The independent JSON Schema validator also accepts the [v3 import example](samples/phase5b/sample-v3-import.json) against the [generated v3 schema](samples/phase5b/template-v3.schema.json) and rejects unknown stationery properties; [proof](samples/phase5b/generated-schema-proof.json). The example references the supplied original stationery PDF and the checked-in Amiri fixture font; upload/remap them to owned local identities before importing.

## Files and schema/migration changes

[Changed-file manifest](samples/phase5b/changed-files.json) records the reconciled review package relative to the Phase 5A checkpoint. Original delivered manifests are frozen under [reconciliation](samples/phase5b/reconciliation/); all 252 original artifact entries and all 71 delivered changed-file hashes matched before documentation edits. Reconciliation changes only documentation and manifests; original PDF, screenshot and test-log bytes remain unchanged.

New implementation files are `stationery.ts` in shared contracts, `studio-stationery.service.ts`, migration `202612140005_document_studio_v3.cjs`, `BackgroundStationery.tsx` and `pdf-browser.ts`. Existing template/print/API/schema/prompt contracts, library/storage/dispatcher/worker/context/reapplication/backup services, Studio editor/import UI and lazy application route are extended. V1/v2 structure branches stay strict. The existing PDF service gains an explicitly selected corrected geometry branch; old default behavior remains available.

New tests cover v3 schema/security/rendering, overlays/Letterhead, persistence/recovery, resources and browser workflows, with independent PDF inspection. Accepted Phase 5A artifact bytes all still match their original manifest. Regression output paths now avoid replacing those accepted samples. All eight specification documents are updated: architecture, API, field registry, implementation status, migration/recovery, template schema, test matrix and user guide.

Migration 005 only adds a nullable asset capability column. Migration 004 is unchanged. Both are excluded from the current installed-application startup migration loop. Both are already recorded as applied on the configured installation (batches 8 and 9); do not rerun them. Changes to another installation still require inspection and separate explicit authorization. No old layout, assignment, document, snapshot or PDF is rewritten. The down migration throws. The source checkpoint is `.tmp/checkpoints/phase5a-source-checkpoint.zip`, with its source hash manifest; [preliminary audit](samples/phase5b/preliminary-audit.json) records the historical baseline; its unmigrated-installation assertion is superseded by the read-only reconciliation evidence. This checkpoint is not a backup of the active installation's private database/files.

Encrypted backups retain the existing v4 envelope and v2/v3/v4 compatibility. New private PDF keys, metadata, mappings, dependencies and pinned contexts are included through existing table/file capture. Background bytes are re-inspected in the bounded worker and metadata compared canonically before restore. Restore only writes to a completely empty generated target and uses exclusive file writes. Tests compare every restored ready PDF byte-for-byte, verify old v1/v2 history, exact background/font identities and bytes, owned copies/imports and revoked sessions. Exact missing dependencies must be restored; replacement uploads create new identities and cannot repair historical references.

## Resource limits, limitations and remaining gates

- Per PDF background: 8 MiB, 20 source pages, 10,000 indirect objects, 2000-point maximum page side, 16 MiB per inflated stream, 32 MiB aggregate inflated streams and 8 MP declared embedded images. Image backgrounds keep existing 2 MiB / 4 MP limits. Nonstandard fonts must already be embedded in stationery; dynamic fonts retain existing secure TrueType upload/permission checks.
- Per render: 16 MiB background bytes, existing separate 8 MiB dynamic-image / 6 MiB embedded-font budgets, at most 19 immutable assets plus built-in font, at most 100 output pages / 20 MiB. Existing admission is two workers per process, four queued requests, 20-second execution/admission timeouts and 192 MiB old + 32 MiB young generation per worker. Node buffers/OS RSS are additional; a heap limit is not a whole-host memory guarantee. The large-source fixture and aggregate rejection are measured in the linked resource proof.
- Supported crop/fit may intentionally clip artwork to its rectangle. Dynamic content is never clipped to artwork and off-page offsets fail. Background artwork can visually conflict with fields; no semantic detector can infer arbitrary artwork's business meaning or contrast. Review the actual publication PDF. Watermarks above content are capped at 30% opacity.
- Object-stream PDFs, encrypted/form/annotated/active/external files, Type3/PostScript/calculator resources, unsupported stream filters and nonzero inherent page rotation are rejected with no flattening fallback. Export passive PDF without compressed object streams and normalize its page rotation before uploading. User rotation controls remain supported.
- Main entry is about 485.78 kB (151.80 kB gzip), down from the Phase 5A 681.92 kB entry. Studio is about 213.00 kB, loaded on demand. PDF.js is a deferred 501.34 kB (150.11 kB gzip) vendor chunk with a deferred 1.27 MB worker and approximately 798 kB local standard-font assets. The remaining Vite warning is explicitly the deferred viewer library; the warning threshold was not hidden or raised. PDF.js is a build-time dependency; its optional Node canvas is unused and is not a new server runtime requirement. Browser raster buffers are capped at 8 MP / 4096 per side.
- Private storage must support exclusive hard-link promotion, correct ownership, fsync and enough disk space. Target shared-host capacity and filesystem behavior still require operator validation before deployment. Existing whole encrypted archives are buffered in memory; streaming backup and installation-wide capacity work are not added in Phase 5B.
- Physical preprinted alignment depends on the printer, driver, actual-size scaling and paper feed. Use a real test sheet; software preview cannot certify mechanical registration. Independent multi-reader/browser checks cover the supplied synthetic corpus, not every possible third-party PDF or printer.
- Phase 6 integrations/automation and deployment remain unimplemented and unauthorized. Stop here. Any active-installation migration, deployment or further phase requires separate authorization.
