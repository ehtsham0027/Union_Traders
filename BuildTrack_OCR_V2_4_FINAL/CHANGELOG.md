# Changelog

## V2.4.0
- Validated the engine against all 23 supplied PDFs: 9 Purchase Orders, 6 Quoted Price sheets and 8 Comparative Statements.
- Added conservative PO post-processing for common OCR confusion between `11` and `ll`/`Il` in date fields; original OCR strings and ISO date values are retained.
- Added exact-arithmetic recovery for a missing or conflicting PO quantity when `amount ÷ unit price` yields an exact result; derived values are identified and remain subject to manual review.
- Added PO tax percentage and tax-inclusive line amount calculations from extracted tax and line amount, with source markers.
- Added PO grand-total calculation from subtotal plus tax when the printed total is unreadable; the JSON explicitly marks the total as calculated.
- Added `matching_reference` to link PO `po_number` and Comparative Statement `activity_no` for application-side matching.
- Added a complete 23-file regression suite and bundled the user's sample PDFs.
- Preserved the existing PO OCR, quoted-price parser, comparative-statement parser, supplier-ledger parser and authenticated API.
- Kept `manual_review_required: true` and `auto_post_allowed: false` for all financial documents.

## V2.3.0
- Added native PDF table extraction for digitally generated quoted-price and comparative-statement documents.
- Added supplier-wise comparative rows, totals and continuation handling.
- Preserved separate competing supplier quotations and the existing PO/ledger paths.

## V2.2.0
- Added dynamic dark-header detection for 10/11-column purchase-order layouts.
- Added one-row and multi-row PO handling and retained the light-header parser.
- Added multi-pass OCR evidence, metadata verification and arithmetic reconciliation.

## V2.1
- Added OCR candidate consensus, amount reconciliation and independent item-description verification.
