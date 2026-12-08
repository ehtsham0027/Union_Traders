# Testing and Acceptance Plan

## 1. Testing levels

-   Unit tests: financial calculations, numbering, validation,
    permissions and state transitions.
-   Integration tests: database transactions, OCR service, file storage
    and session handling.
-   UI tests: login, modal flows, searchable dropdowns, tables and
    responsive behavior.
-   End-to-end tests: complete PO/manual/quotation workflows.
-   Security tests: firm isolation, authorization, upload validation and
    session handling.
-   Deployment tests: cPanel runtime, timeouts, backups and restore.

## 2. OCR integration tests

Use representative Purchase Order PDFs and the supplied BuildTrack OCR
V2.2 regression material.

Test: - Valid 10-column and 11-column layouts. - Optional serial number
column. - One-row and multi-row POs. - Multi-page PO. - Unknown
layout. - Invalid/non-PDF file. - Encrypted/unsupported PDF. - 25 MiB
boundary and over-limit file. - Missing/invalid token. - OCR service
busy (429). - Timeout and service unavailable. - Missing/ambiguous
fields and extraction issues. - Preservation of raw text, native PDF
text, validation and issue evidence.

**Pass condition:** OCR output is shown for review and is never
auto-posted. The user must confirm corrected data before transaction
creation.

## 3. Business workflow tests

### PO workflow

1.  Upload a valid PO.
2.  Confirm OCR response.
3.  Select firm/customer.
4.  Correct an OCR field and a line item.
5.  Save.
6.  Verify exactly one Bill, one Invoice and one Delivery Challan are
    created and linked.
7.  Verify the PO is linked to the transaction.
8.  Attempt to process the same PO again and verify duplicate
    protection.

### Manual workflow

1.  Start a manual transaction.
2.  Add parts and services.
3.  Apply tax to a part and verify service tax remains zero.
4.  Save.
5.  Verify one Bill, one Invoice and one Delivery Challan are created
    without a PO.

### Quotation conversion

1.  Create and save a quotation.
2.  Convert without a PO.
3.  Verify the linked transaction and three documents.
4.  Verify original quotation remains unchanged.
5.  Repeat with an attached PO and OCR reconciliation.
6.  Attempt duplicate conversion.

### Synchronization

1.  Edit a shared transaction field from the Bill workflow.
2.  Verify the Invoice and Delivery Challan reflect the change.
3.  Verify old versions/audit entries are retained.
4.  Edit a document-specific display setting and verify it does not
    unintentionally alter the other templates.

### Numbering

-   Separate sequences for each firm/document type.
-   Prefix, suffix and padding.
-   Manual override.
-   Manual reset.
-   Optional annual reset.
-   Existing numbers unchanged after reset.
-   Concurrent create requests do not produce duplicates.
-   Duplicate manual override is rejected.

### Recycle Bin

-   Delete Bill; verify all three linked documents move together.
-   Restore; verify all three return.
-   Verify PO association and source file remain.
-   Verify employee cannot permanently delete.
-   Verify Super Admin permanent deletion is audited.
-   Delete a converted quotation and verify the transaction remains.

## 4. UI tests

-   Login validation, password visibility and forgot-password flow.
-   Sidebar active state and responsive collapse.
-   Firm selector respects permissions.
-   Dashboard empty and populated states.
-   Search, filters, sorting and pagination.
-   Action column is always first.
-   Row actions are icon-only and each has a tooltip/accessibility
    label.
-   Searchable dropdown supports typing, keyboard selection, clearing,
    loading and no results.
-   Modals trap focus, close correctly and warn about unsaved changes.
-   Large modal forms work on smaller screens.
-   Motion respects reduced-motion preferences.
-   Print view uses the correct firm template.

## 5. Security tests

-   Unauthenticated API requests are rejected.
-   Employee cannot access an unassigned firm by changing request IDs.
-   Employee cannot perform Super Admin actions.
-   OCR token is not present in frontend bundles, browser network
    responses or logs.
-   SQL injection and XSS input tests.
-   CSRF protection on state-changing requests.
-   Invalid upload types and oversized files are rejected.
-   Private file URLs cannot be accessed without authorization.
-   Session cookie flags and session invalidation are correct.
-   Database credentials are not exposed to the browser.
-   Installer is inaccessible after installation.

## 6. Data integrity tests

-   Transaction save is all-or-nothing.
-   A failed document creation rolls back the transaction and numbering
    reservation.
-   Document number uniqueness is enforced by the database.
-   Financial totals reconcile using decimal arithmetic.
-   Services are always tax-free.
-   Catalogue price changes do not modify historical documents.
-   Soft delete/restore preserves foreign keys and file references.
-   Backup restore reproduces firms, documents, templates, sequences and
    uploaded file metadata.

## 7. cPanel deployment tests

-   Confirm Node version inside the cPanel app environment.
-   Confirm application restart and persistence.
-   Confirm frontend SPA routing.
-   Confirm MySQL connection and migrations.
-   Confirm outbound OCR HTTPS access.
-   Measure OCR request time against hosting timeouts.
-   Confirm upload size and memory limits.
-   Confirm private file storage permissions.
-   Confirm logs and backups.

## 8. Release gate

Do not release until: - All critical PO/manual/quotation workflows
pass. - No duplicate numbers or duplicate transaction creation is
possible. - Firm isolation passes. - OCR human review gate is
enforced. - Recycle Bin restore works. - Financial calculation tests
pass. - Security secrets are rotated and private. - Backup and restore
have been tested.
