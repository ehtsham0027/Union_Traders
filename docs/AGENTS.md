# AGENTS.md --- Development Instructions

These instructions apply to developers and coding agents working on this
repository.

## 1. Product context

Build a multi-firm billing and document management application for three
firms. The approved UI reference is in
`references/selected-ui-reference.webp`. The selected visual style is
modern architectural corporate luxury: navy/blue, white/light grey,
champagne-gold/amber accents, architectural imagery and refined
animations.

Do not reintroduce book/library visuals or replace the approved design
with a generic admin template.

## 2. Stack

-   Frontend: React + TypeScript + Vite.
-   Backend: Node.js + Express + TypeScript.
-   Database: MySQL/MariaDB.
-   Query builder/migrations: Knex.js (unless a documented decision
    changes it).
-   UI: Tailwind CSS + shadcn/ui.
-   Forms: React Hook Form + Zod.
-   Data tables: TanStack Table.
-   Searchable selectors: accessible Select2-style searchable dropdowns.
-   Motion: Motion for React and CSS transitions, respecting
    reduced-motion preferences.
-   OCR: existing BuildTrack OCR V2.2 API. Do not rewrite it.

## 3. Non-negotiable business rules

1.  No inventory or stock management.
2.  One PO creates at most one transaction.
3.  One transaction creates exactly one Bill, one Invoice and one
    Delivery Challan.
4.  Manual transactions also create the same three linked documents,
    without a PO.
5.  Partial deliveries and multiple transactions against one PO are out
    of scope.
6.  Quotations are independent; conversion may optionally attach a PO;
    the original quotation remains unchanged.
7.  OCR data must be reviewed and approved by a human. Never auto-post
    OCR output.
8.  Line items have no Type, Unit or Source fields. Tax uses the entered
    amount/percentage; no automatic tax exemption depends on item classification.
9.  Shared catalogues are used across firms, but prices and customer
    associations can be firm-specific.
10. Catalogue edits must not change historical transaction snapshots.
11. Document numbering is per firm and document type; numbers must be
    unique and atomically allocated.
12. Delivery Challan prices, taxes and totals are hidden by default but
    configurable per firm.
13. Editing shared transaction data must synchronize linked document
    representations and retain version/audit history.
14. Deleting any one linked document moves the linked set to the Recycle
    Bin; restoring restores the set.
15. Only Super Admin can permanently delete.
16. The database name and username must never be hard-coded;
    installation accepts a user-selected existing database.

## 4. UI rules

-   Action column is the first column in every document/data grid.
-   Row actions are icon-only buttons, never text buttons; every icon
    has a tooltip and accessible label.
-   Use searchable Select2-style dropdowns for firms, customers, parts,
    services and POs.
-   Use modals/popups for data entry; use a spacious/stepped modal for
    complex transactions.
-   Keep form errors near fields and preserve entered data on validation
    failure.
-   Use the selected navy/blue, light neutral and champagne-gold visual
    language.
-   Use architectural imagery only where it supports the design.
-   Use subtle purposeful motion; support reduced motion.
-   Maintain keyboard access and visible focus styles.

## 5. Data and security rules

-   Enforce firm permissions on the server for every request.
-   Never trust a client-supplied firm_id without checking user access.
-   Validate all input server-side.
-   Use parameterized queries.
-   Use SQL DECIMAL and decimal-safe arithmetic for financial data.
-   Keep OCR token, database credentials and session secrets
    server-side.
-   Store uploads outside the public web root.
-   Never expose raw stack traces or secrets in API responses.
-   Never log tokens/passwords.
-   Do not include real credentials or production data in fixtures,
    tests or screenshots.

## 6. Database rules

-   All schema changes must be versioned migrations.
-   Do not drop or overwrite user databases automatically.
-   Use foreign keys and unique constraints.
-   Use database transactions for transaction/document creation and
    numbering.
-   Use atomic sequence allocation/locking.
-   Keep historical document snapshots.
-   Soft delete linked transaction sets for Recycle Bin behavior.
-   Test migration rollback/forward behavior where safe.

## 7. OCR rules

-   Call the OCR service from the Node backend, not from React.
-   Use `POST /ocr`, multipart field `file`, header `X-OCR-Token`.
-   Maximum file size is 25 MiB unless service settings change.
-   Preserve OCR response/evidence and validation flags.
-   Handle 401, 413, 415, 422, 429, 503 and 504.
-   Keep `auto_post_allowed: false`.
-   Never convert OCR output directly into saved business documents
    without user review.
-   Do not scrape the PHP review page; use the OCR JSON service
    contract.

## 8. Coding practices

-   Use strict TypeScript.
-   Separate routes/controllers, business services, repositories/data
    access, validation schemas and UI components.
-   Keep business logic out of React presentation components.
-   Use reusable components for modals, searchable selects, icon
    actions, tooltips and data grids.
-   Avoid giant files and duplicated logic.
-   Use explicit types for API requests/responses and database entities.
-   Add tests for every business rule and bug fix.
-   Use stable IDs and avoid using array index as a React key for
    mutable lists.
-   Keep dependencies compatible with the cPanel Node runtime.
-   Do not add a background worker, Redis, Docker or native dependency
    without verifying shared-host support.

## 9. Documentation discipline

When changing a business rule, update the relevant document in this
package and record the decision. Mark new assumptions as proposed or
to-confirm. Do not silently decide payment tracking, tax regime,
currency, firm names, statuses or approval workflows.

## 10. Definition of done

A feature is complete only when: - UI matches the approved design. -
Permissions are enforced server-side. - Validation and error states are
implemented. - Database changes are migrated. - Tests cover success and
failure cases. - Activity/audit behavior is correct where applicable. -
Documentation is updated.


## User deployment preference (31-12-2026)

The user requested: "always deploy". After verifying authorized application changes, deploy them to firms.mzpospro.com using the established managed Hostinger workflow and a verified rollback package. Preserve production private configuration, business data, active templates and migrations. Do not wait for a separate deploy request. Stop for genuine missing access, failed checks or unsafe production conditions. Explicit task-specific restrictions still take precedence.
