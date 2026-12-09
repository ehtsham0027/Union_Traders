# Logical Database Design

## Current implemented schema (2026-12-09)

The current fresh-install baseline is
`server/migrations/202612090001_application_schema.cjs`. The user authorized
resetting local test data and removing old migration/compatibility support.
The remaining sections are design requirements; this paragraph and the actual
baseline define implemented table names.

Typed entities are `uts_firms`, `uts_customers`, `uts_catalogue_items`,
`uts_customer_firms`, `uts_catalogue_firms`, `uts_quotations` and
`uts_quotation_lines`. `uts_transactions` owns DECIMAL commercial totals,
`uts_transaction_lines`; explicit
`uts_transaction_documents` links one Bill/Invoice/DC per transaction.
Transactions reference typed firm/customer/source quotation entities and retained
OCR extraction IDs. `uts_business_records` is the shared record registry and
document projection store; JSON is also retained for historical snapshots.

`uts_ocr_extractions` stores source PO metadata, estimated values, its explicit
PO registry ID, private file path/checksum, durable state and unfinished review.
`uts_ocr_attempts` retains processing evidence; `uts_upload_identities` coordinates
same-file processing. PO records exist at upload time, before conversion.

Numbering/settings, document reservations, record versions, creation idempotency,
audit, users/sessions/recovery and encrypted installation configuration remain.
Fresh installation contains no business records or default account. There is no
runtime relationship repair or name-based linking. Future deployed changes use
new versioned migrations. See [implementation report](TRANSACTION-REDESIGN.md).

## 1. Database configuration requirement

The application must not hard-code a database name or database username.
During first-time installation, the Super Admin enters: - Database
host. - Database name. - Database username. - Database password.

The user creates the database and database user in cPanel and grants
that user privileges on the selected database. The application tests the
connection and creates its own tables using migrations. The installer
must not assume permission to create cPanel databases/users.

Credentials are stored server-side only, outside the public web root or
in cPanel environment variables. Never send database credentials to
React.

## 2. Logical entities

This is a logical schema, not final SQL DDL. Exact column types, indexes
and migrations are finalized during implementation.

### Organization and access

  -----------------------------------------------------------------------
  Table                   Purpose                 Important fields
  ----------------------- ----------------------- -----------------------
  `firms`                 Three business entities id, name, legal_name,
                                                  address, phone, email,
                                                  logo_path, active

  `users`                 Application users       id, name, email,
                                                  password_hash, active,
                                                  created_at

  `roles`                 Role definitions        id, name, description

  `permissions`           Individual capabilities id, key, description

  `role_permissions`      Role-to-permission      role_id, permission_id
                          mapping                 

  `user_firms`            Firms a user may access user_id, firm_id,
                                                  role_id or permission
                                                  profile
  -----------------------------------------------------------------------

### Shared master data

  -----------------------------------------------------------------------
  Table                   Purpose                 Important fields
  ----------------------- ----------------------- -----------------------
  `customers`             Shared customer records id, name, contact,
                                                  address, tax
                                                  identifiers, notes

  `customer_firms`        Customer/firm           customer_id, firm_id,
                          association             active

  `parts`                 Shared parts catalogue  id, code, name,
                                                  description,
                                                  default_unit, active

  `firm_part_prices`      Firm-specific part      firm_id, part_id,
                          price                   price, effective_from

  `services`              Shared services         id, code, name,
                          catalogue               description,
                                                  default_unit, active

  `firm_service_prices`   Firm-specific service   firm_id, service_id,
                          price                   price, effective_from
  -----------------------------------------------------------------------

Catalogue changes must not rewrite historical transaction lines.

### Purchase Orders and transactions

  ----------------------------------------------------------------------------
  Table                       Purpose                 Important fields
  --------------------------- ----------------------- ------------------------
  `purchase_orders`           PO metadata and         id, firm_id,
                              lifecycle               customer_id, po_number,
                                                      po_date, transaction_id,
                                                      status

  `stored_files`              Private uploaded file   id, owner_type,
                              metadata                owner_id, storage_path,
                                                      original_name,
                                                      mime_type, size_bytes,
                                                      checksum

  `ocr_runs`                  OCR request/result      id, purchase_order_id,
                              evidence                engine_version,
                                                      response_json,
                                                      review_required,
                                                      processed_at

  `transactions`              Canonical commercial    id, firm_id,
                              transaction             customer_id, source_type
                                                      (PO/MANUAL/QUOTATION),
                                                      source_id, created_by,
                                                      timestamps

  `transaction_lines`         Canonical line items    id, transaction_id,
                                                      item_type
                                                      (PART/SERVICE), item_id,
                                                      description_snapshot,
                                                      quantity, unit,
                                                      unit_price, tax_rate,
                                                      tax_amount, line_total,
                                                      sort_order

  ----------------------------------------------------------------------------

A transaction is the canonical source of shared commercial data. The
same transaction has exactly one Bill, one Invoice and one Delivery
Challan.

### Documents, templates and numbering

  ---------------------------------------------------------------------------------
  Table                       Purpose                     Important fields
  --------------------------- --------------------------- -------------------------
  `documents`                 Bill/Invoice/DC/Quotation   id, firm_id,
                              records                     transaction_id nullable,
                                                          document_type,
                                                          document_number,
                                                          document_date, status,
                                                          version

  `document_templates`        Firm/document-specific      id, firm_id,
                              design                      document_type,
                                                          layout_config_json,
                                                          typography_config_json,
                                                          visibility_config_json

  `numbering_settings`        Sequence rules              id, firm_id,
                                                          document_type, prefix,
                                                          next_number, padding,
                                                          suffix, reset_policy

  `document_number_history`   Issued number audit         id, firm_id,
                                                          document_type,
                                                          document_id, number,
                                                          assigned_at, assigned_by

  `document_versions`         Saved document snapshots    id, document_id, version,
                                                          snapshot_json,
                                                          changed_by, changed_at
  ---------------------------------------------------------------------------------

Quotations are independent documents. When converted, the quotation
remains unchanged and is linked to the resulting transaction.

### Operations and recovery

  -----------------------------------------------------------------------
  Table                   Purpose                 Important fields
  ----------------------- ----------------------- -----------------------
  `activity_logs`         Audit history           id, user_id, firm_id,
                                                  action, entity_type,
                                                  entity_id, before_json,
                                                  after_json, created_at

  `app_settings`          Non-secret application  setting_key,
                          settings                setting_value

  `sessions`              Server-side login       session_id, user_id,
                          sessions, if            expires_at, data
                          database-backed         
  -----------------------------------------------------------------------

The Recycle Bin may be implemented with transaction/document soft-delete
fields and a grouped deletion record, rather than a separate physical
copy of every row. The implementation must preserve relationships and
file references.

## 3. Key relationships

``` text
Firm
 ├── Users (through user_firms)
 ├── Customer associations
 ├── Firm-specific part/service prices
 ├── Purchase Orders
 ├── Transactions
 │    ├── Transaction lines
 │    └── Documents
 │         ├── one BILL
 │         ├── one INVOICE
 │         └── one DELIVERY_CHALLAN
 ├── Quotations
 ├── Numbering settings
 └── Document templates

Purchase Order --> at most one Transaction
Quotation -----> zero or one converted Transaction
Transaction ---> exactly one Bill + one Invoice + one Delivery Challan
```

## 4. Important constraints and indexes

-   Unique document number within
    `(firm_id, document_type, document_number)`.
-   Unique numbering settings within `(firm_id, document_type)`.
-   Foreign keys for all firm, customer, transaction, document and
    catalogue references.
-   Index common filters: firm_id, document_type, document_date,
    customer_id, transaction_id, status and created_at.
-   Consider a duplicate PO guard scoped to firm and customer; confirm
    whether PO number alone or PO number plus date is the correct
    uniqueness rule.
-   A Purchase Order must not be attached to more than one transaction.
-   A transaction must not have duplicate Bill, Invoice or Delivery
    Challan records.
-   Use database transactions for saving the transaction, lines, all
    three documents and numbers atomically.
-   Use row locking or an atomic sequence update when allocating numbers
    to prevent duplicates during simultaneous creation.
-   Use SQL `DECIMAL` for monetary values and quantities where required;
    never persist monetary totals as binary floating-point values.

## 5. Firm isolation

Every firm-owned record must have a firm_id or be reachable through a
firm-owned parent. Every API query must enforce the authenticated user's
firm access. The All Firms view is available only to users with the
relevant permission.

A firm selector in the browser is not a security boundary.

## 6. Recycle Bin model

Deleting a linked document soft-deletes the transaction/document group.
The original PO file and relationship remain retained. Restore is a
single transaction that restores the complete linked set. Permanent
deletion is restricted to the Super Admin and should require
confirmation and a recorded audit event.

## 7. Installation and database switching

-   First-run wizard accepts a user-selected existing database and
    credentials.
-   Test connection before migration.
-   Show the selected database host/name (not the password) before
    install.
-   Run versioned migrations and seed only essential system
    roles/settings.
-   Create an installation lock after successful setup.
-   Database switching is an exceptional Super Admin operation: require
    a verified backup, connection test, migration compatibility check
    and explicit confirmation.
-   Never overwrite or drop an existing database automatically.

## Two-column editor migration

`202612090002_editor_sources.cjs` adds quotation idempotency, internal notes and quotation PO
association. This additive migration preserves current records; startup applies
pending migrations. See [editor report](EDITOR-REDESIGN.md).

## Line-item attribute removal

The fresh schema omits item type, measurement unit and field-source storage.
Migration `202612090003_remove_line_attributes.cjs` removes existing columns/table
and JSON metadata without resetting records or recalculating historical totals.
Raw OCR evidence and PO/quotation relationships are retained.

Due Date and Reference / Project were subsequently removed throughout the
application. Fresh migrations omit them; `202612090004_remove_due_project.cjs`
cleans existing columns and saved metadata without resetting business records.

## Tax defaults and total storage

The per-firm default tax percentage is `defaultTaxRate` in
`uts_firm_settings.data`, validated by the settings API. Defaults do not mutate
historical line rates. Grand total is subtotal plus tax.
`202612100001_remove_adjustments.cjs` drops obsolete financial-offset storage and
cleans saved JSON and versions, recalculating typed and linked totals. Fresh
schema migrations omit the obsolete tables and column entirely.
