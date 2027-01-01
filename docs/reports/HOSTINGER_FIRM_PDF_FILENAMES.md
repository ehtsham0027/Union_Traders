# Firm and document PDF filenames

Bills and Invoices now download as Firm Name - Document Number.pdf, using the number and firm name of the selected print revision (including original/exact history). The complete document number is retained when truncating long firm names, unsafe filename characters are sanitized, and HTTP disposition supports safe UTF-8. DC/Quotation names remain number-based. Combined downloads continue joining the individual names under the existing safe length cap.

The editor used a blob URL in a native PDF iframe; the browser's own Save button used the URL's UUID even though the application download link had a filename. The editor now reuses the existing rendered PDF viewer with native mode disabled and an explicit named download, alongside the modal-header download. It retains page navigation and zoom and reads actual page count from the PDF. The editor itself never rewrites PDF contents or saves draft financial records to provide filenames.

Scoped changes: filename helper and document print service, editor preview state/content/CSS, existing PdfViewer's optional native-mode control and detected page count. Historical PDF bytes are retained. No dependency/schema changes. Verified deployment uses the existing managed Hostinger workflow with rollback archive.

Evidence: artifacts/firm-pdf-names-deploy/. Final validation and release details will be recorded after verification.


Typecheck, frontend/backend production builds and two filename unit tests passed. Real API/Chrome acceptance passed: Bill/Invoice/DC inline/export/preview, historical number names and identical original bytes, renamed numbers, batch output, denied-firm access, actual saved-document download, modal-header download, rendered-viewer download and Bill/Invoice tab switch. Canvas rendered successfully; the editor contains no native blob PDF iframe.

Package SHA256 `0ef3297a85648db1044e9692b981d38afc3ee4993d5f61d2d38732121d10a89a`; rollback SHA256 `a576a93b6bb2ba550fff8bcbe6b19e725f8ec8b6dbdef897d4327c0867869acb`; 567 files. The first deploy check detected normal live business activity during testing (one transaction updated, catalogue entries/print revisions captured). Reviewed audit counts, unchanged transaction count/schema/migrations/private configuration/durable inventory, retained the initial evidence and refreshed the read-only baseline. Application archive excludes all private/business data. Initial SQL digest `aad6bfb5d1081c329aa7460d907b4d3c5e52aed115623b9f03fca3dca5da4076`; refreshed baseline `facd15e4f4691415ea043b9c6dcab1185d0c8ad7a228c723317cccb9644ee17b`.


Live build `01a2d06d-2a7f-7e62-8375-0d84bdf1f54c` is active. All 567 files and served frontend asset hashes match the package. Health is 200 and unauthenticated business API is 401. Live deployed-service synthetic previews passed expected firm-number names for Bills and Invoices for all three firms, preserving each layout/paper preference. Production previews saved no business record. Refreshed SQL digest remains identical after deployment (`facd15e4f4691415ea043b9c6dcab1185d0c8ad7a228c723317cccb9644ee17b`); private/durable inventory and all 15 migrations unchanged, none pending.
