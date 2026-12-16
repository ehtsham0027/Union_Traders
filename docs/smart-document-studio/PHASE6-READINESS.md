# Phase 6 readiness - documentation reconciliation

**Phase 5A: COMPLETE. Phase 5B: IMPLEMENTED AND VERIFIED LOCALLY. Phase 6: NOT STARTED.**

The local baseline is ready for a separately authorized Phase 6 scope review. This is not production-release approval or permission to start implementation, migrate another installation, deploy, or change business data.

## Verified baseline

All eight specifications now lead with the same current schema/renderer/ownership/preservation/migration contract; older records remain explicitly historical. Schema v3 requires `design` and strict stationery, pins `studio-pdfkit-v3`, and retains v1/v2 compatibility. Backgrounds are private immutable firm-owned dependencies; cross-firm copies receive independent ownership. Mode/offsets/mappings/hashes are pinned in print contexts; ordinary edits retain them, explicit reviewed reapplication appends history, and ready historical PDF bytes remain authoritative. Financial bindings and Delivery Challan policy are unchanged.

Existing delivery evidence records **117/117 server tests**, complete commercial/browser regressions, focused Phase 5A/5B browser workflows, build/typecheck, and independent inspection of **72 corpus PDFs plus 4 browser PDFs**. This documentation task reviewed those logs and hashes; it did not rerun application suites, migration harnesses or builds.

## Actual migration state

At **2026-12-13 16:47:57 UTC (2026-12-14 02:47:57 Brisbane)**, a direct read-only connection to the workspace server's existing configured installation confirmed:

| Migration | State | Batch | Ledger time (SYSTEM / Asia/Karachi) | Matching schema |
| --- | --- | --- | --- | --- |
| 004 `document_studio_v2` | **APPLIED** | 8 | 2026-12-13 13:57:23 | nullable `metadata_json` longtext |
| 005 `document_studio_v3` | **APPLIED** | 9 | 2026-12-13 14:51:39 | nullable `background_schema_version` int |

[Evidence and target fingerprint](samples/phase5b/reconciliation/active-installation-migrations.json). No credentials or business rows are included. Only migration-ledger/information_schema SELECTs were issued inside a read-only transaction, followed by rollback. Application startup and migration services were not invoked. The ledger does not establish who or what applied the migrations, or whether an earlier action was authorized. External production targets remain uninspected.

Current startup code excludes both migrations; that policy must not be confused with actual database state. Both migration files are unchanged and additive; both down operations throw. Neither migration should be rerun here. For any other target, inspect first and obtain separate authorization before a genuine pending migration. Earlier delivery claims that neither was applied are superseded.

## Production limitations and release gates

| Area | Outstanding limitation / evidence required |
| --- | --- |
| Physical preprinted alignment | No physical printer/driver/paper-feed calibration was performed. Test actual-size / 100% scaling, printer margins and representative first/continuation/final pages on each intended printer. Offsets are bounded to +/-36 PDF points; a correct PDF cannot certify mechanical registration. |
| Shared-host filesystem/runtime | Target-host support for private storage outside web root, exclusive hard-link promotion, fsync, ownership/permissions and disk space is unverified. Confirm `worker_threads` support and memory headroom. Two render workers each permit 192 MiB old + 32 MiB young generation; buffers, Node and OS RSS are additional. Local Windows success does not certify a cPanel or other shared host. |
| Backup and restore memory | The existing encrypted backup builds an in-memory table/file snapshot, base64 file strings, JSON, gzip and ciphertext. Restore reads/decrypts/inflates/parses the archive in memory. There is no installed-dataset-wide streaming or hard total-memory guarantee. Per-background/per-render limits do not cap the full archive. Measure complete backup/verification/empty-target restore peak RAM and disk on the intended host or an approved recovery host, with separately authorized data handling. The local proof restored 45 tables / 14 files and compared all 10 ready PDFs; it is not a production-scale capacity test. |
| PDF/font/reader compatibility | Passive-PDF restrictions remain: no encrypted/active/form/external/object-stream PDFs, unsupported filters, Type3/PostScript/calculator resources or nonzero inherent source-page rotation; nonstandard stationery fonts must be embedded. Arabic/Urdu and mixed-direction corpus passed independent checks, but arbitrary third-party PDFs/readers and independent human linguistic signoff are not certified. Complex artwork/contrast requires publication review. |
| Frontend delivery | Main entry is approximately 485.78 kB; lazy PDF.js remains a 501.34 kB vendor chunk with a 1.27 MB worker and local font assets. The deferred vendor-size advisory remains; it is not hidden. No public HTTPS/production-host acceptance was performed. |
| Authorization | Phase 6 scope and implementation, deployment, and any further installation changes require separate explicit authorization. None is started by this reconciliation. |

## Package reconciliation

Before edits, all **252/252 original artifact entries** and **71/71 original changed-file hashes** matched the delivered review package. [Original artifact manifest](samples/phase5b/reconciliation/original-artifact-manifest.json) and [original changed-files manifest](samples/phase5b/reconciliation/original-changed-files.json) are retained byte-for-byte. Original PDF, screenshot, font and test-log bytes remain unchanged. Current [artifact manifest](samples/phase5b/artifact-manifest.json) and [changed-files manifest](samples/phase5b/changed-files.json) describe the reconciled package; documentation hashes necessarily differ from the original delivery. [Reconciliation audit](samples/phase5b/reconciliation/reconciliation-audit.json) records the final checks.

No application functionality, migration source, dependency, runtime configuration or business data was changed. No migrations, deployment, resets or Phase 6 implementation were run. **Stop after reconciliation and this readiness report.**
