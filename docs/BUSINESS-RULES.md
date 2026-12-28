# Business Rules and Document Lifecycle

## 1. Firm-specific operation

-   The application initially manages three firms.
-   Each firm has independent name, address, phone, contact details,
    logo and document templates.
-   Each firm may have different layout and typography for Bills,
    Invoices, Delivery Challans and Quotations.
-   A user can access only assigned firms unless granted All Firms
    permission.
-   Customer/part/service master data is shared, but associations and
    prices can differ by firm.

## 2. Shared catalogue behavior

-   Customers may be associated with one, two or all three firms.
-   Parts and services are shared catalogue entities.
-   Firm-specific prices are maintained separately.
-   A transaction stores a snapshot of description, quantity,
    price and tax values.
-   Later catalogue edits do not change historical documents.
-   Tax uses the entered amount or percentage; items have no type classification.

## 3. Purchase Order OCR workflow

1.  User selects or confirms the firm.
2.  User uploads a PDF.
3.  Backend validates file type, size and PDF signature.
4.  Backend sends the file to BuildTrack OCR using a server-side secret.
5.  OCR result and evidence are shown for review.
6.  User checks the original PDF and corrects metadata, rows,
    quantities, prices and taxes.
7.  User confirms the customer and PO details.
8.  User explicitly saves the reviewed PO and transaction.
9.  The application creates one linked Bill, one Invoice and one
    Delivery Challan.

OCR output is never treated as final financial truth. BuildTrack V2.2
returns `auto_post_allowed: false`; this must remain a hard review gate.

## 4. One PO, one transaction

-   A Purchase Order may create at most one transaction.
-   One transaction creates exactly one Bill, one Invoice and one
    Delivery Challan.
-   Partial deliveries and remaining-quantity tracking are out of scope.
-   The system must prevent accidental duplicate processing of the same
    PO.
-   Confirmed on 2026-12-09: the duplicate identity is normalized PO number
    plus original PO date, across the workspace. Customer, firm, filename and
    scanned PDF bytes do not change this identity. The same number on a
    different PO date is distinct. Store PO date separately from bill date.
-   Reject duplicates across manual-with-PO, PDF and quotation conversion
    paths, including simultaneous requests. Soft/permanent deletion does not
    release the PO identity for processing again.

## 5. Manual transaction workflow

-   User selects firm and customer.
-   User adds parts/services and enters commercial details.
-   No Purchase Order is required.
-   Saving creates one linked Bill, one Invoice and one Delivery
    Challan.
-   The three documents share the same canonical transaction data.

## 6. Quotation workflow

-   Quotations are created and managed independently.
-   A quotation can be edited, printed and downloaded.
-   On acceptance, user can choose Convert to Transaction.
-   A customer PO may optionally be attached.
-   If attached, the PO is OCR-processed and reviewed; differences are
    reconciled before conversion.
-   Conversion creates one Bill, one Invoice and one Delivery Challan.
-   The original quotation remains unchanged and linked to the
    transaction.
-   Prevent duplicate conversion.

## 7. Linked document synchronization

-   The transaction is the canonical source for shared commercial
    fields.
-   Shared edits made through a Bill, Invoice or Delivery Challan edit
    workflow update the canonical transaction and refresh all linked
    document representations.
-   Firm-specific document layout, field visibility and
    document-specific display settings remain independent.
-   Every update creates an audit entry and a new document
    version/snapshot.
-   Do not silently overwrite an issued document without retaining its
    prior version.
-   Any document-only field (for example a document-specific note or
    signature display) must be explicitly classified as shared or
    document-specific during implementation.

## 8. Document numbering

Maintain separate settings for each firm and each document type: -
Bill. - Invoice. - Delivery Challan. - Quotation.

Settings: - Prefix. - Next sequence number. - Number padding/width. -
Optional suffix. - Manual reset. - Optional annual reset. - Manual
override for authorized users.

Rules: - Resetting a sequence never renumbers existing documents. - A
number must be unique within the firm and document type. - Number
assignment must be atomic under concurrent requests. - Manual overrides
must pass the same uniqueness check. - Record who changed numbering
settings and who overrode a number.

## 9. Financial calculations

-   Use decimal-safe arithmetic and database DECIMAL columns.
-   Line amount is derived from quantity × unit rate, subject to defined
    rounding precision.
-   New line items use the per-firm default tax rate configured in Settings; each item can override it.
-   Zero tax is entered explicitly for exempt items.
-   Tax amount may be manually overridden by an authorized user.
-   Tax rate may be manually corrected by an authorized user.
-   Grand total equals subtotal plus tax, without additional financial offsets.
-   Confirmed on 2026-12-09: PKR, two decimal places and Asia/Karachi are
    initial preferences. Currency, printed decimal display (0-2 places) and
    timezone are configurable per firm. Stored financial values retain two
    decimal places. Existing half-up rounding is preserved; any alternative
    commercial rounding/tax policy still requires an explicit decision.

## 10. Delivery Challan visibility

Each firm's Delivery Challan template controls visibility of: - Parts
and quantities. - Services and descriptions. - Unit prices. - Tax
percentages/amounts. - Subtotal and grand total. - PO reference. -
Remarks. - Received-by and authorized signatures.

Default: prices, taxes and totals hidden. Visibility settings do not
remove or alter underlying transaction data.

## 11. Delete, restore and permanent deletion

-   Deleting any one of the three linked documents moves the linked
    transaction set to the Recycle Bin.
-   Restoring restores all three linked documents.
-   Original PO association and uploaded file are retained.
-   Quotations are independently recoverable; deleting a quotation does
    not delete a converted transaction.
-   Only Super Admin can permanently delete.
-   Permanent deletion requires explicit confirmation and an audit
    entry.
-   Employees' delete/restore permissions are configurable and must be
    enforced server-side.

## 12. Items not yet defined

Do not invent these rules: - Payment collection or paid/partial/unpaid
statuses. - Approval workflow. - Document lifecycle statuses beyond what
is needed for safe saving/issuing. - Credit notes, returns or
cancellations. - Tax regime and jurisdiction-specific tax
calculations. - Alternative financial precision/rounding policies beyond
the confirmed configurable defaults. - Date format and financial-year definition. - Signature requirements and legal wording.

## Line-item simplification (2026-12-09)

The user removed Type, Unit and Source throughout editors, catalogue, generated
documents and persisted schema. All items share one line model; tax is explicit.
OCR correction/conflict safeguards remain transient editor state; PO/quotation
relationships and original files remain intact.

## Optional customer NTN (2026-12-28)

Customers may have an optional NTN, stored as text in the existing `taxNumber`
directory field. It can be omitted or cleared, preserves leading zeros, and has
the existing 120-character limit. It appears in the customer create/edit form and
directory list. No NTN is required to save a customer. This does not change tax
calculations or commercial document layouts.

## Physical letter-pad printing (2026-12-28)

Each firm's document-template settings can select plain paper with the full saved
design (the default), or physical preprinted A4 letter pad with bill details only.
Letter-pad output omits firm branding, logos, contact headers, backgrounds and
template header/footer text. Adjustable blank margins apply to every page.
Financial values and the saved Delivery Challan visibility policy remain intact.

This is a paper-output preference. Normal latest previews, printing and PDF
downloads follow the choice; original and exact print-history requests always
return the retained original design. A letter-pad copy is identified separately
and never replaces stored PDF bytes, snapshots or template assignments. Returning
to full design restores the original saved layout. Print physical stationery at
actual size (100%); the application cannot control a printer's paper feed/offset.

## Firm NTN and GST numbers (2026-12-28)

Firm profiles have separate NTN No. and GST No. text fields. NTN retains the
existing `taxNumber` storage key; GST uses `gstNumber`. Both preserve leading
zeros, allow blank values for existing/unregistered firms and accept up to 120
characters. No tax amount, rate or exemption is inferred from either identifier.

New standard print contexts capture the firm's GST when supplied and show labelled
NTN/GST details in the header. Studio templates can bind `firm.taxNumber` and
`firm.gstNumber` explicitly. Existing published custom layouts are not rewritten.
Saved original/revision contexts and PDFs retain their captured registrations;
editing a firm's numbers does not alter old documents. Physical letter-pad
copies omit these firm-header identifiers along with other preprinted branding.
