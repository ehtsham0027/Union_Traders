# Dashboard KPI row at desktop widths

The fifth card wrapped because auto-fit required 180px per card plus gaps. At desktop widths of 1101px and above, the complete five-card set now uses five equal minmax(0,1fr) columns. Reduced padding and responsive amount typography at 1101-1450px keep the row usable at zoom-reduced viewport widths; currency moves above the amount. Restricted dashboards with fewer cards retain their auto-fit layout. Existing two-column tablet/mobile rules remain.

Tests/dashboard-acceptance.mts now asserts all five card top edges align at 1440, 1280 and 1120px, amounts fit their cells, and the page has no horizontal overflow. Existing 1024px and 390px, source/firm permission, finance, empty, error and period checks also pass. Isolated full production build passed. Screenshot artifacts/dashboard-redesign/cards-1280.png inspected. This is a scoped CSS change; no dashboard calculations or backend bytes change.

Card meanings: Total billed is active canonical bill gross including GST/PST in selected period/firm. Cash allocated is retained active receipt cash allocated to visible bills by receipt date in selected period; no deductions/unallocated cash. Outstanding bills is current remaining bill debt across all dates after allocated cash and deductions. Advances given is active customer advances by entry date in selected period, all firms, without netting receipts/openings. Open quotations is active unconverted quotations by date in selected period/firm. Advances do not automatically settle bill debt.

Evidence: artifacts/dashboard-card-row-deploy/. Package SHA256 bdbf9f7fd4fa230026a828165f01ab8e1f3170b4ef0230a8ce3e0293eb55686b. Rollback SHA256 9741d2d13fe3ec64dff625118836d4f66accca5c5e99b43eb9f9c5bcfdbd20ac. Backend, private configuration, templates, migrations and business data are preserved.

Live build 01a2d130-c35e-7716-8701-04973f82774c completed. All 583 deployed file hashes and public assets match; health 200 and anonymous business 401. SQL digest, row counts, durable inventory, adapter and migrations match preflight. Existing two generic startup request errors were followed by successful readiness and health.
