# Dashboard cash label

Renamed Cash allocated to Cash received in the dashboard summary card, chart legend/readout, settlement legend, chart tooltip and accessible chart name. Updated the existing browser acceptance locator for the chart name. This is a text-only dashboard change; accounting queries and amounts retain their definitions. No other application allocation labels were changed.

Production build/type checking passed. Source verification confirms all four visible labels and the accessible chart name; live bundle verification checks the new text. Only Dashboard.tsx and derived frontend assets changed. No new tests were added for this reversible text edit.

Evidence: artifacts/dashboard-cash-label-deploy/. Archive SHA256 49b93f0cddb615a3004db7ed60b3c03200176d218ec92a75a5c4c66d5b00b3dd. Rollback SHA256 bdbf9f7fd4fa230026a828165f01ab8e1f3170b4ef0230a8ce3e0293eb55686b. Backend, styles, templates, private configuration, migrations and business data are preserved.

Live build 01a2d135-5013-7da5-b2c4-8d953a06261d completed. All 583 deployed file hashes and public assets/card-label checks match. Health 200 and anonymous business 401. Database digest, row counts, durable inventory, adapter and migrations match preflight. Existing two generic startup request errors were followed by successful readiness and health.
