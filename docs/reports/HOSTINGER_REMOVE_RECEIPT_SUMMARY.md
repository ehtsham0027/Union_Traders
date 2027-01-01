# Remove receipt-state summary from customer ledger

Removed the Receipt reversal and dishonour summary panel from the customer ledger Receipts tab, as requested in the screenshot. The tab now shows Current receipt records alone. This is a one-line frontend section-selection change. Receipt details, reversal/dishonour actions, accounting, report APIs and standalone report/export sections retain their existing behavior. No database/schema or backend runtime change.

Evidence: artifacts/remove-receipt-summary-deploy/. Existing ledger browser acceptance checks the receipt table remains visible and the removed heading is absent. Deployment validation recorded below.

Frontend/backend build and type checking passed. Package inspection confirms only FinancialReports.tsx and derived frontend entry/chunks changed; every backend file is byte-identical to the verified live release. Release SHA256 `1d22766ed686650301f80efd6973f100892469bf22a2dd78b2d17f9ed80002ff`; rollback `419fe8ec2714d7774d207c5a0de164d5fe4ec03ef8232bd2c4a1cddddd0654f2`.

Existing real-API/compiled-browser ledger acceptance passed, including Current receipt records visible and summary heading absent. Build `01a2d0f5-553d-7be7-9d4c-a848ba2409bb` completed. All 567 release hashes and public assets match, health 200, unauthorized business 401 and stdio ready. Postflight schema, SQL digest, private/durable inventory match preflight.
