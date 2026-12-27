# Phase 2 allocation decisions

Proposed implementation policy, disclosed before implementing allocation (26 December 2026): deductions consume selected capacity first, then actual cash. Each pass visits selected bills by bill date then canonical ID; deduction entries retain their submitted order. This guarantees valid deductions are fully attached while excess actual money remains unallocated. The user has been asked to confirm the priority; it is not presented as a previously confirmed requirement.

Reconciliation keeps active allocations in creation order, with allocation ID as a stable tie-breaker, up to the revised bill capacity. Any excess allocation is cancelled; a partial retained amount becomes a new allocation linked through the reversal record. Cash released remains part of the original receipt. Cancelled deductions never become credit. Customer changes cancel all allocations on that bill, avoiding payments from the previous customer settling the new customer's bill. Restoration does not reactivate cancelled allocations.

Receipt edits reverse the previous allocation revision and allocate only the explicitly submitted selection using the new values. Reversed/deleted/dishonoured receipts cannot be edited or restored; corrections use a new receipt. Dishonour uses receipt Delete permission; bill reconciliation uses the existing Transactions Edit/Delete and firm action. A separate Payments module provides global receipt View/Create/Edit/Delete; bill selection and bill-specific history additionally require Transactions View and firm Read. Receipt details from inaccessible firms are withheld.

Current balances are authoritative active-record aggregates; receipt dates are business dates and may precede bills. Historical as-of statements are outside Phase 2. Reversal records retain timestamps, prior/new states and links.

Implemented and verified as the local default. No alternative user preference was received during implementation. The implementation report records the exact behavior and test evidence.
