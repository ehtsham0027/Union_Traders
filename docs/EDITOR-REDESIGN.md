# Transaction and quotation editor

The editor is a dedicated page in the application shell. A full-width, compact
header holds Firm, Customer and Transaction Date in the first row; the editable next Bill Number (Quotation Number for quotes), PO Number,
PO Date and Convert quotation in the second row. The PDF drop/select control
spans both rows. Line items and the summary are below; both scroll vertically with
the page. The top bar provides page title, back navigation and centered search.

The sidebar starts collapsed on editor routes and expands as an overlay. An
unsaved-changes guard protects navigation. Customer and product creation use
compact dialogs. Transactions create one Bill, Invoice and Delivery Challan;
quotations remain independent until explicitly converted. Saves allocate numbers
atomically, retain version checks and synchronize the linked documents.

## Tax and totals

Settings > General > Default item tax rate (%) saves a per-firm percentage from
0 through 100, with up to six decimal places. Initial value is 0. New manual
lines prefill this rate; each line remains editable. Quantity, price and rate
changes recalculate tax using decimal arithmetic. OCR-supplied tax amounts are
preserved, with the corresponding percentage inferred where possible. Missing
OCR tax uses the firm's default. Changing preferences does not rewrite saved
transactions or quotations.

Grand total equals subtotal plus tax. There are no commercial adjustment
controls, total offsets or adjustment persistence tables. Fresh migrations omit
that storage. The cleanup upgrade removes it from existing installations and
recalculates canonical totals, linked documents, quotations and saved snapshots.

## PDF and OCR

The form always supports manual input and PDF select/drop without a mode switch.
Uploads retain the original privately and automatically invoke the configured
server-side OCR provider. Retry/re-run is available beside the filename. Size
and status appear in its tooltip; original preview/download/removal are available
below. The backend checks PDF signatures and keeps credentials server-side.

OCR fills fields directly without a differences popup or a separate verification
checkbox. Explicit manual corrections are preserved on reruns. OCR itself never
saves a transaction; the user submits the document. Unmatched supplier firms and
customers remain empty with inline messages identifying the extracted name;
manual customer values are preserved and flagged when they differ. Selecting or
creating a record clears the message. Matching uses current authorized records,
normalized case and whitespace, rather than guessing a similar identity.

Type, Unit, Source, Due Date and Reference / Project are absent from forms, saved
metadata and fresh schema. General remarks follow Grand Total. Document-specific
remarks and internal notes are independent; internal notes are excluded from PDFs.

## Validation

Browser acceptance covers manual entry, OCR select/drop, matching and mismatch
messages, reruns, retained corrections, source failures, settings defaults, row
controls, previews, quotation conversion, linked documents and responsive sizes.
Backend tests cover decimal tax calculations, settings validation, canonical
saves, duplicate PO identity, permissions and schema cleanup upgrades.

## Editable next number

The second header row starts with the primary document's next available number.
Settings responses include a read-only `nextNumber` preview for each document
kind, accounting for annual resets and already issued/reserved numbers without
allocating anything. New documents use automatic allocation unless an
administrator edits the field; edited values use the existing audited override
and uniqueness checks. Saved document numbers are read-only in this editor.
The unsaved PDF preview and generated-document list reflect an edited number.
