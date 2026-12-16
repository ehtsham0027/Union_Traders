# Smart Document Studio - Migration and recovery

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

## Phase 5B — additive migration and exact dependency recovery

Pre-change checkpoint: `.tmp/checkpoints/phase5a-source-checkpoint.zip` (434 files, 11,799,082 bytes) with embedded `checkpoint-sha256.json` and external `.tmp/checkpoints/phase5a-checkpoint-sha256.json`. Preliminary baseline: all 103 server tests and focused Phase 5A browser suite passed. Original Phase 5A PDF bytes were verified against their accepted artifact manifest. The checkpoint excludes environment secrets and private installation data; it is a source checkpoint, not an installation backup.

Migration `202612140005_document_studio_v3.cjs` adds only nullable unsigned `background_schema_version` to existing private asset metadata. It does not update old rows, drafts, versions, assignments, documents, print snapshots or PDFs. Migration 004 is unchanged. Both 004 and 005 are explicitly excluded from installed-application startup migration. Read-only reconciliation confirms both migrations are already applied on the configured installation, as recorded above. Earlier unapplied assertions are superseded. Isolated test installations use generated fresh databases and apply all migrations there.

For another installation, first inspect its ledger and schema. Only if a migration is genuinely absent and separately authorized, create and verify an encrypted backup, confirm private storage write/link/fsync permissions and capacity, then use the existing configured named-migration procedure. Neither 004 nor 005 needs reapplication on the currently inspected installation. Do not use reset, rollback, down, or an unconstrained migrate-latest on the active installation. No deployment or migration was performed during this documentation reconciliation; that statement does not negate the existing applied ledger records.

Recovery is additive: disable new authoring/assignments, keep all historical renderer support and dependencies, and restore exact missing identity/owner/hash/bytes from the matching encrypted archive. Do not substitute a newly uploaded file or regenerate a ready PDF. Existing ordinary edits inherit the original stationery and template. Explicit upgrade/reapplication creates new draft/version/revision identities; no automatic reassignment occurs. The 005 down migration deliberately throws.

Encrypted v4 backup remains backward compatible with v2/v3/v4 envelopes. Its existing table/schema capture includes the new column, v3 layouts/mappings/metadata, immutable print settings and dependency references, and the private-file manifest now recognizes PDF stationery keys. Backgrounds are re-inspected in the bounded worker and metadata is compared canonically during backup verification and restore validation. Restore still accepts only a completely empty target database and exclusively writes private files. Tests compare every restored ready PDF byte-for-byte with its source, plus v1/v2 canonical versions and background/font bytes. No user sessions are restored; existing lease/plan recovery policy remains in force.

Filesystem requirement: private storage and staging must share a filesystem supporting exclusive hard links; failures return an error and cannot overwrite existing assets. Background maximums do not imply installation-wide backup capacity. Full encrypted backup still buffers its archive in memory, as in earlier phases; shared hosting must be sized for the complete archive and private data, or the existing operational backup process must be run on a suitably sized recovery host. Streaming/chunked archival and host-specific capacity certification remain deployment gates requiring separate scope.

---

## Historical implementation records (superseded current status)

> The records below preserve earlier phase descriptions, command results, proposed seams and implementation-time assertions. They are not the current capability summary or current database-state evidence. In particular, earlier statements that Phase 5B was unimplemented or that the active installation was unmigrated are superseded by the reconciled status and read-only observation above. No historical test or artifact bytes are rewritten by this labeling.

### Phase 5A migration and recovery boundary

No active installation was migrated, reset, restored or deployed during this work.
All database integration/browser tests use randomly named disposable test databases
and temporary private storage. No down migration was run.

The sole new migration is `202612130004_document_studio_v2.cjs`. It adds nullable
`metadata_json` to the existing immutable asset table. Existing asset columns,
foreign keys, published JSON, version ordinals, document assignments, original/latest
heads, contexts and artifact rows/bytes are untouched. Existing string/int version
columns already represent v2. New font rows store zero image dimensions plus parsed
metadata; private filenames have a validated `.ttf` extension.

**Active-installation authorization is a separate operational step.**
`migrateInstalledApplication()` explicitly excludes this migration from automatic
startup migrations. `installApplication()` still applies all migrations when creating
an authorized new empty installation, including disposable test installations.
V2 layout acceptance/font uploads check that the metadata column exists and fail
clearly while a retained installation is pending. V1 authoring/rendering continues.

After separate authorization, the operational procedure is: take and independently
verify an encrypted backup of the chosen installation and private files; stop writes;
use the existing configured Knex connection to run the named `migrate.up` for
`202612130004_document_studio_v2.cjs`; verify the nullable column and unchanged
assignment/version/artifact counts; restart with the compatible pinned packages.
Do not run this procedure against the active installation under Phase 5A authority.
Do not invoke migrate.latest/reset or enter new database credentials to bypass this
boundary. No active installation's credentials are copied into tests or artifacts.

Template migration is a different, explicit workflow: open a v1 draft, save local
changes, choose **Create v2 fixed draft**, repair/preview the new draft, publish an
immutable version and separately choose a future assignment or explicit document
reapplication plan. The source draft and every old published version remain intact.
The upgrader is deterministic and never reassigns documents or replaces print heads.
Rows are flattened into independently positioned leaves; dense pages can require
manual arrangement. Such drafts can be backed up while still requiring geometry
repair; publication continues to require complete semantic and PDF validation.

Operational rollback retains the column, font/image bytes, ownership refs, versions,
contexts and PDF artifacts. Disable new v2 authoring/assignments while retaining a
compatible reader and renderer for existing v2 histories. The migration's `down`
throws; it never drops the metadata column or dependent data. Do not use an older
binary that cannot interpret retained v2 contexts as a historical print solution.
Restore only a verified backup into a separately authorized empty recovery target.

Encrypted backups retain and reverify font bytes, metadata, ownership refs and ready
PDF bytes. Fonts have no destructive replacement operation: a new upload gets a new
identity. Referenced fonts/stamps/signatures cannot be deleted. Missing or corrupt
assets fail explicitly; restore their original identities/hashes from backup and
use the existing explicit artifact retry for failed/pending output. Ready artifacts
are never replaced by retry or by restoring a different font under an old identity.

Tests cover independent upgrade/idempotency/conflict behavior, unchanged original
v1 version and PDF bytes, explicit v1?v2 reapplication, owned font copy/import and
empty-target encrypted backup/restore. See TEST-MATRIX for actual final commands.

Earlier phase migration and preservation history follows.

---

### Phase 4 additive migration and recovery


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

`202612130003_document_studio_plans.cjs` adds only `uts_studio_plans`,
`uts_studio_plan_items` and `uts_studio_plan_assets`. It preserves every earlier
migration, commercial row, number, immutable version and artifact. Plan identity is
unique by actor/request key; member identity is unique by plan/document. FKs retain
firms, actors, documents, exact versions, results and image dependencies. Candidate
contexts and actual preview bytes are private database data, never public assets.
No active migration command or backfill was run; see the auto-migration exception above.

Create/confirm uses the existing actor -> master -> firm -> document/head locking
boundary. Rendering occurs outside commercial locks. Per-item confirmation commits
context/head/artifact/result/audit atomically; another request resumes the remaining
items without repeating committed ones. SQL invalid/zero expiry dates fail closed.
Failure/expiry cannot overwrite an original or fabricate a recovered original.

Encrypted backup v4 captures these additive tables. Verification checks context and
preview hashes, firm/document/dependency relationships and confirmed result links.
Restore expires confirmation plans and clears unconfirmed review flags, recording
a system audit event. Preserved output, plan progress and prior audit remain.
No previously previewed mutation can be confirmed after restoration without a new
plan. Backward v2/v3 readers and Phase 3 artifact recovery remain unchanged.

Non-destructive down intentionally refuses history deletion. Roll back authoring UI
with preservation-aware readers and retain plan/history tables; repair using additive
forward migrations. No automatic expiry cleanup is implemented. Plan retention adds
storage cost; an explicit future administration policy must never purge print history.

Earlier Phase 3 recovery details and actual host rehearsal requirements follow.

### Migration, historical preservation, backup and rollback

#### Phase 3 implemented preservation and recovery (2026-12-13)

The only new Phase 3 migration is
`202612130002_document_print_preservation.cjs`. It adds four tables:

| Table | Integrity / lifecycle |
| --- | --- |
| `uts_document_print_snapshots` | Immutable canonical context/hash; document+print revision unique; parent snapshot; owner firm/kind/version composite FK; actual capture provenance, source audit snapshot ID and full assignment-set provenance including implicit defaults. Document/firm/template dependencies RESTRICT deletion. |
| `uts_document_print_snapshot_assets` | Snapshot+asset PK; owner-composite FKs to snapshot/asset; protects captured logos and custom images after draft/assignment changes. |
| `uts_document_print_heads` | Document PK, owner; original/latest/baseline pointers composite-bound to that document; original/baseline inserted once, latest alone advances with revision. |
| `uts_document_pdf_artifacts` | One artifact per snapshot; pending/failed/ready, attempts, lease token/expiry, safe error, engine compatibility, unique generated storage key, hash/length/pages and ready time. |

No old migration was edited. No print-context rewrite, business backfill, status
transition, renumbering, data reset or active-installation migration was performed.
The owner confirms existing data is testing data only. Rehearsals use generated
empty/populated synthetic databases, including pre-Studio business rows and populated
Phase 2 library candidates, followed by the additive migration with row equality.

Capture runs inside the existing SQL transaction and inserts pending work atomically
with document save. Failure rolls back all three transaction documents, numbering,
snapshots, heads, refs and pending rows. No PDF/external operation runs inside it.
Ordinary updates append inherited print revisions; delete/restore retains print
history. Permanent purge checks every linked member and refuses retained history,
reinforced by restrictive FKs. No separate destructive history purge exists.

Lock order now reconciles the pre-existing master-registration lock: actor → master
mutex → sorted firm registry/typed rows → source/transaction/document/head → assets
and artifact rows. Settings stay firm → numbering and do not acquire the master
mutex. All capture decisions use current locking reads after waiting, not an old
repeatable-read view. Quotation idempotent retries also use a current locking read.
The typed firm row remains the assignment-set mutex for all four independent kinds.

Materialization is request-driven after commit. A short transaction claims a new
48-hex lease token, increments attempts and leases65s; another live claimant gets
pending202/Retry-After2. Expired claims may be reclaimed. The renderer gets at most
20s admission wait plus20s worker time; storage/commit retain fencing protection if
the lease expires anyway. Two jobs run per Node process, four may queue. Failed work
requires explicit `retry:true`; no automatic business resave or new print revision.

Verified PDFs are written to
`studio-pdfs/<snapshot UUID>/<48-hex attempt token>.pdf`, outside public web roots.
Exclusive staging write → fsync/close → exclusive hard-link promotion → stored-byte
hash/length check → fenced ready+audit transaction. Worker output was parsed as a
real bounded PDF before storage. A stale/expired token cannot mark ready, change
the winner or overwrite its bytes. Storage failure becomes a durable safe failure.

A crash after promotion may leave a private unreferenced attempt; resume rerenders
the same immutable context under a new claim, without replacing any ready bytes.
Stopped-write reconciliation may quarantine unreferenced staging/attempt files;
it must not remove any DB-referenced asset or ready artifact. There is no automatic
historical cleanup. Once ready, missing/corrupt bytes preserve ready provenance
and fail409; restore exact bytes rather than regenerate. Original points to first
successful save, not first-ready/latest/baseline, and never moves during retries.

Encrypted backup now writes `uts-encrypted-backup-v4` / `uts-full-backup-v4`, retaining
v2/v3 read/restore. It captures all Phase 2/3 tables, all image bytes and every ready
PDF, including original and revised files. Pending/failed metadata is retained.
Asset/artifact rows are locked before the consistent table snapshot to keep files
stable. Read verifies hashes/lengths, image decoding, layouts/contexts, dependency
sets, parent/head/original identities, ownership, states and PDF envelopes. Restore
into a completely empty target verifies written file hashes and clears every
non-ready process lease, preserving attempt/state history and auditing recovery.
Restored sessions/reset tokens remain revoked. Historical ready output is independent
of current assignments and can be returned without loading a newer renderer.

Earlier readers do not support v4: retain the compatible application/reader and
encryption key. Operational rollback must keep the preservation-aware dispatcher,
context/artifact readers and all immutable files/tables. Do not deploy pre-Studio
code that would ignore captured pins. Use maintenance mode/compatible forward fix,
stop new authoring if necessary, and keep retained output readable. The migration
`down` deliberately refuses destructive removal. MySQL DDL/restore is not atomic;
an interrupted rehearsal must be retried into a separate empty disposable target.
No active database switch or restore was performed.

Internal `captureExplicitBaseline`, `previewReapplication` and
`applyExplicitReapplication` provide tested single-document foundations: SA, reason,
source/revision/hash checks, actual PDF preview, confirmation and immutable append.
Baseline keeps original null and labels unknown prior appearance. No HTTP/bulk
baseline or reapplication workflow is exposed; durable plans/expiring tokens/batches
and full UX remain Phase 4. All later editor/retention decisions AD-01..17 remain.

Actual hosting filesystem support, process/memory quotas and crash/power-loss
rehearsal remain deployment checks, not claimed by local Windows tests. No permanent
worker, native dependency, external queue or production database is required/tested.

#### Phase 2 storage/recovery record (historical, superseded by Phase 3 above)

`server/migrations/202612130001_document_studio_library.cjs` is the only new
migration. It adds seven tables: templates, versions, assignments, assets,
published asset refs, draft asset refs and idempotency requests. No existing rows,
old migrations, transaction columns, commercial values or document numbers change.
UUID identities are separate from business IDs/number allocation. Existing firms
receive no backfill; absent assignments mean the current built-in PDFKit layout.
The owner confirms all application data is testing data; no production history is
assumed and no active-installation migration or reset was performed.

Constraints include owner FK to typed firms (RESTRICT); actor FKs to unsigned user
IDs; template/ordinal uniqueness; owner+kind composite version/assignment FKs;
owner-composite draft/version dependency FKs; generated storage key uniqueness;
actor+operation+hashed-idempotency-key primary key; owner/kind/archive list index.
Firm deletion now returns an actionable409 before these FKs prevent accidental
loss of an owned library; ordinary firm soft-delete/restore retains everything.

All writes reauthorize the active DB actor. Lock order is actor row, sorted firm
registry+typed rows, template, sorted assets. The typed firm row is the approved
assignment-set mutex: a future atomic first-save capture must use the same mutex
and compatible order. Draft/metadata/assignment revisions detect stale writes.
Actor locking also serializes a reused idempotency key across different firm
payloads, and prevents concurrent role revocation from slipping into a retry.
Immutable candidate/version rows and published refs have no update/delete API.

`stageVersion` is an internal persistence seam, not an exposed publishing bypass.
It inserts canonical JSON/hash/ordinal and dependencies atomically with
`validation_state=pending`. It cannot activate a template. Phase 3 must perform
actual PDF validation before inserting a **new** operational version; it must not
rewrite pending candidate content, hashes or identities. Pending candidates stay
immutable and private to SA. There is no render-validated flag/client override,
test mode, fake production renderer, print snapshot or artifact table.

Images are stored below private `studio-assets/<48 hex>.(png|jpg)` keys, with
exclusive .staging files, flush/close and exclusive hard-link promotion. Validate
signatures/chunks/CRCs and decode before storing; pre-bound PNG inflation including
interlacing; JPEG decode capped at4MP/64MiB; both formats <=2MiB, <=4096 per axis,
<=4,000,000 pixels. Stored bytes are hashed and never overwritten. Failed DB uploads
or copies remove their newly created files; DELETE removes only unreferenced
asset identities under ownership/asset locks, then unlinks bytes after commit.
Draft and immutable version references both prevent deletion. Referenced bytes
cannot be changed by replacement. Unexpected process/power loss can leave private
orphan files: reconcile them against DB references while writes are stopped;
never remove referenced assets or run time-based historical cleanup. Filesystem
hard-link/fsync behavior still needs rehearsal on the eventual hosting filesystem.

Backups now write AES-GCM `uts-encrypted-backup-v3` / `uts-full-backup-v3`, including
all Studio rows and every asset byte. Asset-row locks keep backup bytes consistent
with the table snapshot. Safe generated path allowlists, hash/size/MIME/decoded
dimensions, owner/kind FKs and complete draft/version dependency sets are verified
on backup read, before restore writes. Restored files are rehashed from disk.
Existing v2 reading and empty-target restore remain supported and tested with a
synthetic table and OCR-style PDF file. Sessions/reset tokens stay excluded during
restore. No future PDF artifact recovery is claimed. Older code cannot read v3
archives: retain a pre-upgrade v2 backup and the matching encryption key.

Operational rollback retains all seven additive tables and private files. Stop
Studio writes or deploy the prior compatible application build while keeping the
data; commercial PDF paths do not consume Studio assignments in Phase 2.
The new migration's `down` deliberately refuses destructive rollback. For a failed
DDL/restore rehearsal use another empty disposable target; MySQL DDL cannot be
rolled back atomically. No automatic active database switching or data purge.
Rehearse backup/restore and inspect pending migrations before deployment because
normal server startup automatically migrates the configured installation.

Phase 0 revised specification. First-save freezing and non-destructive historical
retention are approved. **Phase 0 added no migration. Phase 2's additive migration
has not been executed against the active installation.** Test harnesses migrate
only newly generated test databases.

Phase 1 added pure contracts. Phase 2 implements only the library tables described
in the implementation section below. Snapshot/artifact/baseline tables remain
future scope. Existing migration files are unchanged. The new migration has been
applied only to generated disposable databases, never the active installation.

#### Current database and migration inventory

| Existing file | Actual responsibilities / rollback consequence |
| --- | --- |
| `202612090001_application_schema.cjs` | Baseline registry, canonical transactions/DECIMAL lines, exactly-three relationships, masters/quotation projections, number reservations, permissions/sessions/recovery, OCR, audit/versions. Down drops application tables; never a Studio rollback plan. |
| `202612090002_editor_sources.cjs` | Quotation idempotency requests, quote source/internal notes and transaction internal notes. Down drops those additions. |
| `202612090003_remove_line_attributes.cjs` | Removes obsolete Type/Unit/Source storage and cleans JSON including historical versions. No-op down; removed metadata is not recoverable. |
| `202612090004_remove_due_project.cjs` | Removes due-date/project fields and historical JSON metadata. No-op down. |
| `202612100001_remove_adjustments.cjs` | Removes adjustment storage, rewrites totals and historical snapshots to current formula. No-op down. This is pre-existing and is not a pattern for Studio migrations. |

Knex tracks `uts_knex_migrations` and its lock; application startup calls latest
migrations when installed. Do not deploy a new migration just to inspect it:
startup would apply it. Stage new migration files only in the implementation phase
with rehearsal, backup and deployment controls. Preserve all existing migration
files and their order; use the next unique sortable migration names.

`uts_business_records` stores document/master JSON and deletion timestamps.
`uts_transactions` and `uts_transaction_lines` own canonical commercial values;
`uts_transaction_documents` has primary `(transaction_id,kind)` and unique
`document_id`. Display numbers have unique `(firm_id,kind,number)` with retained
tombstones; record IDs have separate sequences. `uts_record_versions` has append
snapshots but currently no uniqueness constraint on `(record_id,version)`.
Studio must not retrofit such a constraint without inspecting duplicate histories
on a safe copy. New print revisions get their own uniqueness constraints.

#### Proposed additive tables

Use typed IDs consistent with current 36-character application identifiers (UUIDs
are suitable for Studio). All references are explicit and names below are proposals.
Do not repurpose business document IDs, numbers or quotation records as templates.

| Table | Columns / constraints / indexes |
| --- | --- |
| `uts_document_templates` | id PK; owner_firm_id FK to typed firms; document_kind; name; draft_json LONGTEXT; draft_revision; metadata_revision; archived_at; created_by/updated_by; timestamps. Index owner/kind/archive. |
| `uts_document_template_versions` | id PK; template_id + owner_firm_id; ordinal; schema/registry/renderer compatibility; canonical_json; sha256; published_by/at; reason. Unique template/ordinal and template/id; content immutable. |
| `uts_document_template_assignments` | owner_firm_id + document_kind PK; explicit mode legacy/custom; version_id nullable; revision; updated_by/at/reason. Custom must reference published version of same owner and kind. |
| `uts_document_template_assets` | id PK; owner_firm_id; immutable generated storage_key; role/MIME; byte_count; dimensions/page count as applicable; sha256; font/parser compatibility; created_by/at. Replacement is a new ID for logos/images/stamps/signatures/fonts/backgrounds, never overwrite. |
| `uts_document_template_asset_refs` | version_id + asset_id PK, owner_firm_id; relational references protect published assets. Draft references tracked separately/validated on draft save. |
| `uts_document_print_snapshots` | id PK; document_id; owner_firm_id; print_revision; parent_snapshot_id nullable; record_snapshot_id nullable; capture_kind first-save/edit/reapply/legacy-baseline; render_mode; template_version_id nullable (legacy has real built-in identity/hash); canonical_context; context_hash; assignment-set provenance for first-save only; renderer/schema/registry/contract versions; captured_at/by; historical_appearance_unknown; reason. Unique document/print_revision. Immutable. |
| `uts_document_print_snapshot_assets` | snapshot_id + asset_id PK; owner_firm_id; preserves all logo/layout asset dependencies, including legacy logo captures. |
| `uts_document_print_heads` | document_id PK; original_first_save_snapshot_id nullable and write-once; latest_snapshot_id; legacy_baseline_snapshot_id nullable and write-once; revision token. A baseline never populates original. No first-ready substitution. |
| `uts_document_pdf_artifacts` | id PK; snapshot_id unique; state pending/ready/failed; generated storage_key/pdf_sha256/size nullable until verified; engine_version; attempt_count; lease_token/expires_at; safe error/retry metadata; created_at/ready_at. Pending row exists atomically at snapshot capture. Ready bytes/hash are write-once. |
| `uts_document_template_requests` | actor_id + operation + idempotency_key_hash unique; request_hash/result reference; creation time. Retry reauthorizes before returning result. |
| `uts_document_baseline_batches` / `uts_document_baseline_items` | Explicit SA plan/approval/reason, owner firm, request key/hash, durable cursor/status; batch+document unique, source commercial revision token, capture snapshot ref and safe errors. One baseline per document enforced through locked print head. Resumable request-driven bounded batches. |
| `uts_document_custom_field_definitions` / scoped values | Phase 5A/schema v2 only: owner firm, static/firm/document/item scope, stable definition/version/type; immutable print context captures definitions and values. Never financial field aliases. |
| `uts_document_template_generations` | Optional E1 only, if separately authorized. No provider table/secret/job is needed for the primary credential-free prompt/repair/import workflow. |

Server transactions validate kind, owner and modes; add composite uniqueness/FKs
where supported so a custom assignment cannot reference another firm's version.
Do not rely on JSON checks or database CHECK syntax without testing the actual
MySQL/MariaDB hosting version. Match unsigned user-key types and indexes. Verify
current owner firm exists in both registry and typed projection.

Initially leave existing rows and assignments untouched. Absence of a Studio
assignment means explicit legacy behavior for a new document's first save; any saved
snapshot (legacy or custom) never uses current assignments to decide its layout.
No bulk historical
template attribution, renumbering or total recomputation is allowed.

#### Freeze boundary and preservation

Current code saves numbered Draft documents and has no issue transition. **Approved
freeze point: first successful document save**, plus new immutable print revisions
for later commercial/presentation edits. No new issuance state machine. Capture all
three generated contexts and pending-artifact rows in the same existing transaction,
each with its own kind/template. Quote save captures one; conversion leaves its
snapshot intact and captures three new contexts. Snapshot/pending-row failure rolls
back creation and number reservations together. No network/AI/PDF generation inside
these locks. Idempotent save retries return the same original contexts/artifact IDs.

At first save, serialize assignment writes and context capture on the same firm
assignment-set mutex (for example a locked typed firm row), then read all applicable
kind assignments as one consistent set with effective firm/settings. Writers follow
the same lock order; test absent/default assignment races and deadlock retries.
Pin the immutable versions/set provenance for the three independent contexts.
Concurrent publication never moves assignments. Capture legacy configuration and
original branding too; a custom-only solution fails historical preservation.

Ordinary edits derive from the previous context, preserving pinned layout, firm
identity/logo/contact, formatting, legacy settings, fonts/assets and policy while
applying explicitly edited document values from the existing authorized commercial
save. They do **not** resolve current assignments or refresh live master values.
Only a separate SA reapplication after version selection, preview, mandatory reason
and confirmation changes layout; it creates a new context/pending artifact while
retaining ID, number, original pointer and all older revisions. Record the previewed
layout/dependency changes; no hidden branding or financial changes are permitted.

Preservation layers are independent: A immutable published layout/version/hash
(or explicit built-in legacy layout identity/hash); B immutable canonical context
including all printable values/configuration/dependency hashes; C immutable verified
PDF bytes. A context alone is not a preserved PDF. A ready PDF is the preferred
historical source and is not regenerated on engine upgrade.

##### Post-commit artifact lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending: Business save commits context and pending row
  pending --> ready: Stored bytes verified; lease-fenced DB commit
  pending --> failed: Bounded rendering/storage error
  failed --> pending: Explicit authorized retry; same snapshot
  pending --> pending: Expired lease reclaimed after crash
  ready --> ready: Return preserved bytes; no engine-upgrade regeneration
```

Request-driven materialization avoids an unverified background worker. A post-save
client or authorized print request invokes a bounded materialize endpoint after
commit; later requests/administrator resume can recover work if the client closes.
No automatic background liveness is promised when no requests arrive. A pending
response includes retry/poll guidance, never a false ready/download success.

1. Short transaction claims pending/failed row with a unique attempt/fencing token
   and expiry. Concurrent requests return ready or pending without duplicate work.
2. Outside commercial/DB locks, load and hash-check **pinned** dependencies, render
   with the compatible pinned engine, and write an exclusive private temporary file.
   Built-in font/layout versions must be identifiable; new font assets are immutable.
3. Flush/close storage, verify PDF validity, byte count and SHA-256 from stored bytes,
   then promote to an immutable attempt/content-addressed path without overwriting
   an existing ready artifact. Safe storage keys are server-generated, never template
   paths. No asset/PDF is served from public static directories.
4. In a short transaction, compare the current lease token/state and set ready with
   final path/hash/length only after verification. The winning artifact is write-once;
   losing/stale attempts cannot replace it. Serve only the winner referenced by DB.
5. If a crash occurs before ready commit, resume verifies any staged/promoted attempt
   and either adopts valid matching bytes under a fresh fenced lease or retries the
   pinned render. Keep private orphan attempts quarantined for explicit reconciliation;
   never delete historical artifacts as automatic cleanup. If ready bytes later go
   missing/corrupt, keep ready provenance and expose integrity failure, restore exact
   bytes from verified backup rather than automatically regenerate a replacement.

Durable failed state includes safe error code and attempt metadata; retry never
calls createTransaction or allocateNumber. Missing engine/font/template/asset fails
clearly; no current-template fallback. Repeated ready print/download streams the
same verified bytes. Mixed-version combined output composes each member's existing
verified PDF pages using a tested passive composition adapter; it never rerenders
ready members and does not claim identical combined-file bytes to individual files.

##### Optional approved legacy baseline operation

Pre-Studio documents get no fabricated original issue date/layout. SA explicitly
plans and confirms a bounded batch with a reason. For each eligible record, lock
document/head, recheck source commercial revision and permissions, preserve IDs,
numbers and stored financial values, capture currently available legacy appearance
with actual timestamp and `historicalAppearanceUnknown=true`, and enqueue the same
durable artifact state. Finish materialization post-commit and preserve its PDF.
If the record changed since plan, report a conflict and replan; never capture a mixed
revision. Unique head/item keys and durable cursor make resume/retry idempotent.
Skip/report any existing first-save original or baseline; never overwrite either.
Baseline metadata/UI cannot claim the unknown original was recovered. First-save
original pointer stays null for baseline-only records. No production migration or
baseline is executed during development. Test only on disposable synthetic targets.

Printing/history endpoints require current firm read plus print/export even after
an employee's assignment changes; historic context never grants current access.

##### Approved retention and existing purge integration

Normal soft deletion and template archive must retain historical PDFs, snapshots,
published versions and referenced assets indefinitely unless a separately authorized
destructive purge is explicitly confirmed. No automatic historical artifact deletion
or default time-based expiration is allowed. Replacing any dependency creates a
new immutable identity. Referenced template versions/assets cannot be deleted.

Existing `DELETE /records/:id/permanent` deletes data-version rows and business
records, retains transaction uniqueness tombstones and can unlink an OCR source
file. It has no knowledge of Studio history. Future integration must add a protection
check/ref-restrict relationship: if print history exists, refuse implicit history
cascade with an actionable conflict. Do not attach ON DELETE CASCADE to preserved
snapshots/artifacts. Preserve typed/registry ownership references or explicit
tombstones so current authorization and number reservations remain valid.

A future history purge requires separate authorization, a complete dependency/
affected-document plan, mandatory reason, explicit destructive confirmation and
audit. It must not erase versions/assets still referenced by retained documents.
The exact operational purge endpoint/approval/backup-expiry procedure is a remaining
technical/product detail, **not** permission to weaken retention or add cleanup.
No historical purge is implemented or run in Phase 0.

#### Existing backup behavior and required extension

`createBackup` transactionally reads every `uts_*` table including schema/rows,
compresses JSON and encrypts it using AES-256-GCM with APP_ENCRYPTION_KEY. It copies
only referenced OCR files matching `uploads/<48 hex>.pdf`. Backup v2 captures table
DDL via SHOW CREATE TABLE. `readBackup` verifies encrypted envelope/content format.
`restoreBackup` refuses any nonempty target, creates schemas with FK checks disabled
on a pinned connection, restores rows excluding sessions/reset tokens, resets the
migration lock and writes files into a separate private restore directory.

CLI restore additionally refuses the configured active database. A restore is not
transactional because MySQL DDL commits; interruption requires a fresh empty target.
The CLI does not switch the application automatically to the restored database or
storage directory. Backup encryption key must be retained outside the archive.
Encrypted backup DDL is a trusted administrator recovery format; uploaded templates
must never be treated as backup content or passed to the restore path.

New Studio tables will be discovered automatically, but image/PDF/font files will **not**
be included by the current allowlist. Extend to a versioned backup format with
strict asset/artifact path allowlists, MIME/size/hash manifests and reference
verification; retain old v2 read/restore compatibility. The archive must include
template identities/drafts/published versions, assignments, all immutable assets,
canonical contexts, original/latest/baseline pointers, revision history, original
and revised PDFs, hashes, pending/ready/failed state and durable baseline batch data.
Pending/failed work remains safely resumable after restore; expired leases reset
under audited recovery, while ready references/bytes/hashes remain immutable.
Restored printing must not depend on current template assignments or changed masters.
Exclude/rotate optional E1 AI secrets
or encrypt them under a dedicated private secret strategy; generic `uts_*` table
capture otherwise includes them. Do not add an AI key to plaintext template JSON.

Test that templates, published versions, assignments, logos/fonts/backgrounds,
snapshots, all artifact revisions/states, sequences and relationship tombstones
survive restore. Verify hashes
after writing files; do not claim FOREIGN_KEY_CHECKS re-enable retroactively
validates restored references. Add application-level integrity checks. New recovery
formats must not fetch missing assets from the network.

#### Deployment and rollback sequence (future)

1. Rehearse on disposable empty and populated synthetic copies with the actual
   supported MySQL/MariaDB version. Preserve totals, numbers, relationships and
   existing JSON hashes; measure migration time/locks. Check pending migrations
   without starting production against unreviewed files.
2. Verify encrypted backup and restore into a separate empty target before release.
   Record compatible code/database/renderer/backup versions and secure key custody.
3. Deploy additive storage with Studio disabled. Existing legacy-only reads/writes
   continue. Enable capabilities only after isolation and legacy parity tests pass.
4. Introduce snapshot capture/backup support, then custom assignment/rendering;
   incomplete custom contexts produce explicit failures. Gate each later phase.
5. Operational rollback disables new authoring/publishing/assignment but keeps the
   compatible custom renderer and immutable history readable. Reassign future
   documents to legacy only through an explicit audited administrator action.
   Existing snapshot layouts/configuration/artifacts never rebind during rollback.
   Ordinary edits still inherit their prior pin even after future assignments change.
6. Never roll application code back to a build that silently ignores pinned custom
   snapshots. Before any custom documents exist, rollback to old code may be safe
   with additive tables retained; after that, use a compatible hotfix or maintenance
   mode. Archive-aware rendering must remain available.
7. `down` may remove only unused Studio tables on isolated rehearsal databases in
   dependency order. In deployed environments, prefer forward corrective migrations;
   refuse destructive down when referenced versions/artifacts exist. Do not use
   the old baseline's down or no-op cleanup downs as a recovery promise.
8. Disaster restore targets a separate empty database/private directory, verifies
   contents, revokes sessions and is switched explicitly by the operator. No
   automatic overwrite of active data or deletion of concurrent business records.

No migrations, backfills, rollback or active-database CLI operations were performed
as part of Phase 0. Existing automated backup/restore tests use synthetic databases.
