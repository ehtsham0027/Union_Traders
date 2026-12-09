# Product Requirements Document (PRD)

## 1. Product summary

Build a secure, responsive online application for creating and managing
business documents for three firms. The application will support
Purchase Order upload and OCR review, manual transactions, Bills,
Invoices, Delivery Challans, Quotations, shared master data,
firm-specific document templates, configurable numbering, PDF/print
output, user permissions, activity history and recovery through a
Recycle Bin.

The application is not an inventory management system.

## 2. Product goals

1.  Manage documents for three firms from one application while keeping
    each firm's identity and document presentation separate.
2.  Reduce retyping by extracting Purchase Order data through the
    existing BuildTrack OCR API.
3.  Require human review and editing of OCR results before a transaction
    is saved.
4.  Keep each transaction's Bill, Invoice and Delivery Challan linked
    and synchronized.
5.  Allow manual transactions when no Purchase Order exists.
6.  Convert accepted Quotations into transactions without re-entering
    all data.
7.  Provide attractive, efficient data entry and document management.
8.  Run on the user's existing cPanel hosting, subject to final
    runtime/resource verification.

## 3. Users and access

### 3.1 Super Admin

The Super Admin is the highest-privilege application user. The planned
responsibilities are: - Configure firms and firm-specific document
templates. - Manage users and permissions. - Configure numbering
sequences. - Configure the database connection during installation. -
Review activity history. - Restore records and permanently delete
records from the Recycle Bin. - Manage application-wide settings.

### 3.2 Employee

Employees are assigned access to one or more firms and receive
permissions for the tasks they are allowed to perform. Firm-level data
access must be enforced by the backend, not only hidden in the UI.

**To confirm:** Exact roles (e.g. Manager, Accountant, Viewer),
per-action permissions and whether an employee may work across more than
one firm.

## 4. Functional scope

### 4.1 Firm management

-   Support the user's three firms.
-   Store each firm's legal/display name, address, phone, email, logo
    and other approved details.
-   Store separate document layout and typography settings for each firm
    and each document type.
-   Provide a firm selector in the application.
-   Support an All Firms view for authorized users.
-   Firm data and documents must remain correctly scoped.

### 4.2 Customers, parts and services

-   Maintain one shared customer catalogue.
-   Associate a customer with one, two or all three firms.
-   Maintain shared parts and services catalogues.
-   Allow firm-specific prices for the same part or service.
-   Allow document-level edits to descriptions, quantities, units and
    prices.
-   Catalogue price changes must not retroactively change saved
    documents.
-   Item tax is explicit; no automatic classification-based exemption applies.
-   No stock quantity, warehouse, reorder or inventory movement
    features.

### 4.3 Purchase Orders and OCR

-   Upload a Purchase Order PDF.
-   Validate the file before sending it to OCR.
-   Send the PDF from the Node.js backend to the existing BuildTrack OCR
    endpoint.
-   Display extracted metadata, line items, totals, validation checks,
    issues and OCR evidence.
-   Allow the user to select/confirm the relevant firm and customer.
-   Allow editing of all extracted fields, including firm, customer,
    dates, PO number, items, quantities, prices and taxes.
-   Require explicit human review/confirmation before creating a
    transaction.
-   Store the original PDF and OCR response/evidence with the Purchase
    Order record.
-   A PO can be used for one transaction only under the selected
    single-transaction workflow.

### 4.4 Transaction creation

Two creation methods are required:

**Method A --- From Purchase Order** 1. Upload and OCR the PO. 2. Review
and correct extracted data. 3. Confirm firm and customer. 4. Save the
transaction. 5. Generate exactly one linked Bill, one Invoice and one
Delivery Challan.

**Method B --- Manual** 1. Select firm and customer. 2. Add parts and/or
services. 3. Enter quantities, units, rates, tax details and other
document data. 4. Save the transaction without a PO. 5. Generate exactly
one linked Bill, one Invoice and one Delivery Challan.

The application must not create partial-delivery transactions or
multiple Bills/Invoices/Delivery Challans against one PO in this
release.

### 4.5 Quotations

-   Create, edit, view, print and download Quotations independently.
-   A quotation can be converted after customer acceptance.
-   Conversion can optionally attach a customer Purchase Order.
-   If a PO is attached, OCR/review/reconciliation occurs before
    conversion is finalized.
-   The original quotation remains unchanged and linked to the resulting
    transaction.
-   Prevent accidental duplicate conversion.

### 4.6 Document management

-   Manage Bills, Invoices, Delivery Challans, Quotations and Purchase
    Orders.
-   Search, filter, sort and paginate document lists.
-   View and edit permitted records.
-   Print and download PDF output.
-   Link Bills, Invoices and Delivery Challans to the same transaction.
-   Editing shared transaction data must update the linked document
    representations consistently.
-   Record changes in the activity history.

### 4.7 Numbering

-   Generate document numbers automatically.
-   Maintain independent sequences per firm and document type.
-   Allow configurable prefix, next sequence, zero-padding/number width,
    optional suffix and reset settings.
-   Support manual number override for authorized users.
-   Support manual reset and optional annual reset.
-   Existing document numbers must not be changed when a sequence is
    reset.
-   Prevent duplicate numbers within the relevant firm/document-type
    scope.

### 4.8 Delivery Challan configuration

Each firm's Delivery Challan template must be able to show/hide: - Parts
and quantities. - Services and descriptions. - Unit prices. - Tax
percentages and amounts. - Subtotal and grand total. - PO reference. -
Remarks. - Received-by and authorized signatures.

Prices, taxes and totals are hidden by default. Hiding fields affects
presentation only; it must not delete transaction data.

### 4.9 Financial calculations

-   Calculate line amounts, subtotals, taxes and grand totals
    automatically.
-   Allow controlled manual corrections to tax percentages and tax
    amounts.
-   Prefill each new item with the configurable per-firm default tax rate.
-   Recalculate dependent values consistently.
-   Item tax is explicit; no automatic classification-based exemption applies.
-   Use decimal-safe arithmetic; do not use JavaScript floating-point
    arithmetic for persisted financial calculations.

### 4.10 Recycle Bin and recovery

-   Deleting any one of the three linked transaction documents moves the
    linked transaction/document set to the Recycle Bin after
    confirmation.
-   Restoring the transaction restores all three linked documents.
-   The Purchase Order association and source file must be retained
    through recovery.
-   Quotations can be deleted/restored independently; deleting a
    quotation must not delete a converted transaction.
-   Only the Super Admin can permanently delete records.
-   Log deletion, restoration and permanent deletion.

## 5. Non-functional requirements

-   Secure HTTPS-only access.
-   Responsive UI, optimized for desktop and usable on tablet/mobile.
-   Clear keyboard navigation and accessible labels/tooltips.
-   Reliable database transactions and referential integrity.
-   Firm-level data isolation enforced server-side.
-   Private storage for uploaded PDFs and generated documents.
-   Backups and a tested restore process.
-   Consistent error messages and server-side logging without secrets.
-   Smooth but restrained animations.
-   Maintainable TypeScript code and versioned database migrations.

## 6. Explicit exclusions for the first release

-   Inventory/stock management.
-   Partial deliveries or multiple transactions against one PO.
-   Automatic posting of OCR results.
-   Payment collection, bank reconciliation or a full accounting ledger.
-   Tax filing/e-invoicing integrations not specified by the user.
-   Multi-currency behavior until confirmed.
-   Independent standalone Bill/Invoice/Delivery Challan creation
    outside the transaction workflow.
-   Any additional firm count beyond the three initial firms unless
    configured later.

## 7. Acceptance criteria

The first release is acceptable when: 1. A Super Admin can install the
application into a database of their choice. 2. The three firms can be
configured with different identities and document templates. 3. An
employee can only access assigned firms and permitted actions. 4. A
valid PO can be uploaded, OCR-processed, reviewed and corrected. 5. OCR
output cannot be auto-posted without human approval. 6. Saving a PO
transaction creates exactly one Bill, Invoice and Delivery Challan. 7.
Manual transaction creation produces the same linked document set
without a PO. 8. A quotation can be converted with or without an
attached PO. 9. Numbering settings work independently for each firm and
document type. 10. Services remain tax-free and financial totals
reconcile. 11. Delivery Challan visibility settings work independently
per firm. 12. Editing shared transaction data updates linked documents.
13. Deleting one linked document moves the linked set to the Recycle
Bin; restoring brings the set back. 14. Tables, modals, searchable
dropdowns and icon-only action buttons follow `UI-UX.md`. 15. PDF/print
output uses the correct firm's template.

## 8. Open decisions

See the Open Decisions section in `README.md`. These must not be
silently guessed during implementation.
