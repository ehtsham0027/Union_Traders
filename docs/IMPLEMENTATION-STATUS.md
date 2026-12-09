# Implementation status — 2026-12-09

The current application is transaction-centric. See the full
[implementation report](TRANSACTION-REDESIGN.md) and [API contract](API.md).
The [two-column editor report](EDITOR-REDESIGN.md) records the latest page-based
creation/editing changes, additive migration and verification.
Hosting migration remains deferred; localhost is the current target.

| Area | Implemented behavior |
| --- | --- |
| Navigation | One Transactions sidebar item; Transactions, Quotations and Purchase Orders internal tabs. No standalone generated-document pages or old route aliases. |
| Transaction grid | One bill-reference row per transaction, related document links, server search/sort/pagination, customer/firm/date/status/availability filters, columns and CSV. |
| Creation | Dedicated two-column transaction/quotation pages with manual, inline OCR and Hybrid entry; live PDF/sidebar totals and a persistent action bar. Reviewed OCR and quotation conversion call the same atomic canonical creation service. Each creates one Bill, Invoice and DC. |
| Master registration | Normalized identity locking, automatic customer/catalogue creation, firm associations/prices, conflict detection and full rollback. Historical prices remain snapshots. |
| Sources | Independent quotations; original private PO PDFs; checksummed upload identity; durable OCR states/attempts; saved review drafts and retry. PO records exist before conversion. |
| Canonical storage | Typed firms/customers/catalogue/prices/quotations, DECIMAL transaction lines, explicit document/source foreign keys and document versions. |
| Synchronization | Shared edits synchronize generated documents. Document number/remarks edits stay independent. Firm changes on saved transactions are blocked to preserve numbering/source integrity. |
| Printing | Actual generated PDFs for preview, print and download; combined selected documents; multipage headers; firm templates and independent DC visibility. |
| Lifecycle | Linked deletion/restore; independent quotation lifecycle; dependency-checked Super Admin purge; source originals retained in Recycle Bin. |
| Overview | Canonical transaction totals, independent quotation/PO counts, currency-separated firm summaries, actual activity and document-specific report filters. |
| Security | Existing secure initialization, authentication/profile/password/session handling, firm/action checks, local recovery/SMTP option and encrypted backup/restore. |
| Fresh installation | One clean baseline, no default users or business seeds. The authorized local reset removed test accounts/data/uploads and the old migration chain. |

Backend integration and financial/PDF tests run against generated databases.
Browser acceptance uses the real API, synthetic OCR and actual PDF downloads;
responsive checks cover 390/768/1440px. Current commands and results are recorded
in the implementation report. Tests never populate the real application.

The prior live OCR check extracted seven rows from the user-supplied PDF, with
one warning requiring human review; this was before the authorized reset.
No existing records were restored into the new installation.

Production hosting, public SMTP and physical-printer checks require the eventual
deployment environment. Payment accounting, inventory, stock and partial delivery
remain outside scope. No new approval workflow or role hierarchy was invented.

Latest line-item change: Type, Unit and Source are removed from the editor,
catalogue, PDFs, API payloads and fresh schema. An upgrade migration removes
existing columns/metadata without resetting commercial records. Tax is explicit,
not classification-based; OCR conflict protection remains transient.

Due Date and Reference / Project were subsequently removed throughout the
application. Fresh migrations omit them; `202612090004_remove_due_project.cjs`
cleans existing columns and saved metadata without resetting business records.
