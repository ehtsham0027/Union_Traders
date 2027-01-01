# Preview topbar controls

User requested one download control and page navigation/zoom in the modal topbar. The existing PDF viewer accepts an optional toolbar portal target and download visibility flag. The editor provides a header target alongside document tabs, hides the viewer duplicate download, and retains the single named modal-header download. The rendering status remains accessible, with loading/errors visible while canvas is unavailable; successful render status no longer consumes a row. Header controls wrap within the topbar at narrow viewports.

Shared viewer callers retain their existing toolbar/download defaults. Only three frontend sources are overlaid onto the last verified release. Server, financial data, PDF formats, filenames, quantity controls and settings remain unchanged. No migration/dependency changes. Uses the established managed Hostinger archive workflow with verified rollback.

Evidence: artifacts/preview-controls-deploy/. Verification and release details follow after checks.


Typecheck and frontend/backend production builds passed. Isolated MySQL/Chrome acceptance passed named downloads, one download link in the preview, no toolbar in the modal body, page/zoom controls within the modal header, rendered canvas, zoom selection, Bill/Invoice tab switch and narrow-viewport download visibility. Existing filename API/history/original/access checks also passed. Screenshot inspected. Package SHA256 `35bf48d37ebb68be300b235debc17b7a86c95a0d33a12a55940f4e722c6a0da5`, verified rollback `03c60660ae4c640263f1ce940fff53caf931cc9274f8f62c2b12bf0f56f4be7b`, 567 files; backend is byte-identical.


Live build `01a2d08e-ab68-785e-9d39-824ebef6bf16` completed. All 567 deployed files and public asset hashes match; health is 200 and unauthenticated business API 401. Full SQL digest remains `facd15e4f4691415ea043b9c6dcab1185d0c8ad7a228c723317cccb9644ee17b`, private/durable inventory preserved, all 15 migrations unchanged with none pending.
