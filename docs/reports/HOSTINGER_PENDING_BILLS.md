# Pending bills ledger tab

Renamed Bills & Adjustments to Pending bills. The tab displays only the existing server-paginated outstanding bills table, without settlement overview metrics, category breakdowns, allocation history, table introductory copy or totals. Fully settled bills remain excluded by the existing statement query before pagination. Standalone financial reports and exports retain their layouts.

Moved Adjust bills into the shared tab toolbar at the right, visible on all four tabs with the existing create-payment, transaction-view and customer-finance permissions. The action sits outside the accessible tablist. Keyboard tab navigation is preserved; small screens wrap the action below the horizontally scrolling tabs.

Isolated production build passed. Both focused mixed-section adjustment acceptance and full advance/ledger real-API browser acceptance passed. Checks cover same-row desktop geometry, table-only content, removal after settlement, receipt subrows, permissions, keyboard navigation and mobile overflow. Desktop screenshot inspected: artifacts/sectioned-bill-adjustments/pending-desktop.png.

Deployment evidence: artifacts/pending-bills-deploy/. Candidate overlays only FinancialReports.tsx and styles.css on the verified live receipt-table-cleanup package. Package SHA256: 9af7796e8636d4efcb37dadcc96222cfcc9b8e986f34d95315ffa6e37c52e8cf. Verified rollback SHA256: a8b85b73016b0dc003c1e998bb5b547227a9e9df0274e7dba6be630c78998ed1. Backend, migrations, adapter, OCR and private configuration are unchanged.

Live build 01a2d114-8a30-7189-ac7f-97c765de6af0 completed. All 575 deployed file hashes match. Public bundle assertions, health 200 and unauthorized business 401 passed. SQL digest, table row counts, durable inventory, adapter and migrations match preflight. No production business writes. Two existing generic startup request errors were logged, with subsequent successful readiness and health.

## Adjustment button on every tab

Removed the active-tab condition from the shared toolbar action. Existing payment-create, transaction-view and customer-finance permissions still apply. Production build passed. Compiled-browser acceptance opened and closed Adjust bills from Ledger, Advances, Receipts and Pending bills, then completed the existing sectioned settlement, pending-row removal, receipt and responsive checks successfully.

Evidence: artifacts/adjust-all-tabs-deploy/. Package SHA256: 674646f15ade3828fded6feb869c1389e2dc9459520d9fbf321514e4b5a0f6db. Rollback SHA256: 9af7796e8636d4efcb37dadcc96222cfcc9b8e986f34d95315ffa6e37c52e8cf. Only FinancialReports.tsx and its derived frontend assets changed.

Live build 01a2d118-2925-7e87-9039-1692119d5029 completed. All 575 deployed hashes and public asset checks passed; health 200, unauthenticated business 401. Database digest, row counts, durable configuration, adapter and migrations match preflight. Two existing generic startup errors preceded successful readiness and health.
