# Multi-Firm Billing & Document Management --- Project Blueprint

**Document status:** Phase 1 blueprint\
**Version:** 1.0\
**Prepared:** 8 December 2026\
**Working product name:** Multi-Firm Billing & Document Management\
**Selected visual reference:** `references/selected-ui-reference.webp`

## Purpose

This package is the agreed planning baseline for a web application that
manages Purchase Orders, Bills, Invoices, Delivery Challans and
Quotations for three firms. It is designed around the user's existing
cPanel shared hosting and existing BuildTrack OCR service.

This is a requirements and architecture blueprint, not the application
source code. Implementation should begin only after the open decisions
in the documents have been confirmed or deliberately left configurable.

## Package contents

  -----------------------------------------------------------------------
  File                                Purpose
  ----------------------------------- -----------------------------------
  `PRD.md`                            Product scope, users, workflows and
                                      acceptance criteria

  `ARCHITECTURE.md`                   Frontend, backend, OCR and hosting
                                      architecture

  `DATABASE.md`                       Logical database entities,
                                      relationships and constraints

  `API.md`                            Proposed application API and
                                      existing OCR contract

  `UI-UX.md`                          Approved visual direction and
                                      interaction standards

  `BUSINESS-RULES.md`                 Document lifecycle, numbering,
                                      calculations and synchronization

  `SECURITY.md`                       Authentication, access control,
                                      file handling and secrets

  `DEPLOYMENT.md`                     cPanel, Node.js and database
                                      deployment plan

  `TESTING.md`                        Functional, integration, security
                                      and acceptance tests

  `AGENTS.md`                         Instructions for developers and
                                      coding agents
  -----------------------------------------------------------------------

## Decision labels

-   **Confirmed:** Explicitly selected or requested by the user.
-   **Proposed:** A sensible implementation approach that still needs
    validation.
-   **To confirm:** A business or hosting detail that has not yet been
    specified.

## Confirmed project decisions

-   Three firms, each with its own identity and document
    layouts/typography.
-   Shared customer, parts and services catalogue, with firm
    associations and firm-specific prices.
-   No inventory or stock management.
-   A Purchase Order produces one linked Bill, one linked Invoice and
    one linked Delivery Challan. Partial transactions are not required.
-   Manual transaction creation is also supported and generates the same
    three linked documents.
-   Quotations are independent documents and can be converted into a
    transaction, optionally attaching a Purchase Order.
-   OCR-extracted data must be reviewed and editable before it is saved.
-   Document numbering is automatic and configurable per firm and
    document type.
-   Delivery Challan field visibility is configurable; prices, taxes and
    totals are hidden by default.
-   Services are tax-free.
-   Financial values are calculated automatically, with controlled
    manual tax and adjustment overrides.
-   Deleting one linked transaction document moves the linked set to the
    Recycle Bin; restoring it restores the set. Permanent deletion is
    Super Admin only.
-   Existing cPanel shared hosting, MySQL database creation/phpMyAdmin,
    PHP 8.3 and cPanel Setup Node.js App are available.
-   cPanel's Node.js version selector displayed Node.js 24.22.3 as
    recommended. The shell separately reported Node.js 20.20.2 and npm
    10.8.2; verify the actual application runtime after creation.
-   The approved visual direction is the user's selected reference
    image: navy/blue, white/light grey, champagne-gold/amber accents,
    architectural photography, modern cards and polished animations.
-   Modals/popups are preferred for data entry; dropdowns must be
    searchable; table Action column must be first; row actions must be
    icon-only with tooltips.

## Important OCR security action

The supplied `purchase_order.php` source contains an OCR API token
hard-coded in the PHP source. **Do not copy that token into this
project, documentation, source control or frontend code. Rotate/revoke
that token at the OCR service and configure a replacement as a
server-side secret outside the public web root before production
integration.** See `SECURITY.md`.

## Important implementation boundaries

1.  Do not replace or rewrite BuildTrack OCR as part of this project.
2.  Do not treat the existing PHP OCR review page as the application's
    JSON API. The PHP page forwards the PDF to the OCR service and
    renders HTML; it does not save business records.
3.  Do not automatically post OCR output. BuildTrack OCR V2.2 explicitly
    returns `auto_post_allowed: false`; human review is mandatory.
4.  Do not add inventory, stock movements, partial deliveries, payment
    collection or accounting-ledger features without a separate user
    decision.
5.  Do not hard-code the database name, database username, firm names,
    document prefixes, currency, tax rates or logo assets.

## Open decisions before production

-   Final product/application name and logo.
-   Actual names, addresses, phone numbers, logos and contact details
    for the three firms.
-   Currency, locale, date format, timezone and tax labels/rules.
-   Whether payment status/collection tracking is required; it is not
    defined in the current scope.
-   Exact employee roles and permission matrix.
-   Exact document statuses and approval/signature workflow.
-   Final OCR token rotation and environment configuration.
-   cPanel database engine/version, resource limits, upload limits and
    Node.js application runtime.
-   Whether server-side PDF generation is supported/reliable on the
    shared host; initial fallback is print-ready HTML and browser Save
    as PDF.

## Source of truth

The user's written requirements and explicit choices in the conversation
take precedence over sample data in mockups. The selected screenshot is
a visual reference, not a source of actual firm/customer information.
The supplied OCR source and release package are the source of truth for
the OCR integration contract; verify against the deployed service before
production.
