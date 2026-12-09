# Solution Architecture

## Current implementation (2026-12-09)

The existing React/TypeScript/Vite and Express/Knex architecture is retained.
Reusable custom components and CSS preserve the approved design; proposed UI
libraries in the original stack table were not introduced as a rewrite.
The sidebar has one Transactions workspace with three persistent internal tabs.
Canonical transaction services own all three creation paths and shared updates;
typed master/source relationships and DECIMAL lines enforce integrity.
Shared OCR normalization lives in server/src/shared/ocr.ts and is re-exported to
the frontend. PDFKit supplies one renderer for preview, print and real download,
without a runtime browser/native dependency. Old API/navigation aliases and
runtime repair were removed after the authorized fresh test reset. See
[current implementation](TRANSACTION-REDESIGN.md) for the exact scope and tests.

The latest main creation/editing workflows use a shared full-page two-column
DocumentEditor. OCR merge/evidence is separated into editor-model; calculation
and PDF preview remain backend services. See [editor delivery](EDITOR-REDESIGN.md).

## 1. Selected stack

  -----------------------------------------------------------------------
  Layer                   Technology              Status
  ----------------------- ----------------------- -----------------------
  Frontend                React + TypeScript +    Selected
                          Vite                    

  UI styling/components   Tailwind CSS +          Proposed implementation
                          shadcn/ui               

  Forms                   React Hook Form + Zod   Proposed

  Searchable dropdowns    Select2-style           Requirement confirmed;
                          searchable React        library to finalize
                          control (e.g. React     
                          Select or accessible    
                          shadcn Combobox)        

  Data tables             TanStack Table          Proposed

  Motion                  Motion for React/CSS    Proposed
                          transitions             

  Backend                 Node.js + Express +     Selected
                          TypeScript              

  Database                MySQL or MariaDB        Selected family; exact
                                                  engine/version to
                                                  verify

  SQL/migrations          Knex.js + mysql2        Proposed

  Financial arithmetic    Decimal-safe library    Required
                          and SQL DECIMAL columns 

  OCR                     Existing BuildTrack OCR Reuse; do not rewrite
                          V2.2 service            

  Hosting                 Existing cPanel shared  Selected
                          hosting                 

  Deployment runtime      cPanel Node.js selector Verify application
                          showed 24.22.3          runtime
                          recommended             
  -----------------------------------------------------------------------

## 2. High-level architecture

``` text
User's browser
   |
   | HTTPS
   v
React + TypeScript frontend (Vite build)
   |
   | HTTPS / same-origin API
   v
Node.js + Express API
   |              |                 |
   |              |                 +--> Private file storage
   |              |
   |              +--> MySQL / MariaDB
   |
   +--> Existing BuildTrack OCR API
          POST /ocr
          multipart PDF + X-OCR-Token
          JSON response
```

The browser must never call the OCR service directly and must never
receive the OCR token. The Node backend acts as the authenticated
server-to-server integration layer.

## 3. Frontend responsibilities

-   Login, password recovery and authenticated application shell.
-   Firm selector and navigation.
-   Dashboard and document list pages.
-   Modal-based create/edit workflows.
-   Searchable customer, firm, part, service and PO selectors.
-   OCR review and correction interface.
-   Live document preview.
-   Print-friendly document rendering.
-   Client-side validation for usability, with all authoritative
    validation repeated on the backend.

The frontend is not trusted for permissions, totals, numbering, firm
scoping or document integrity.

## 4. Backend responsibilities

-   Authentication and session management.
-   Role and firm permission enforcement.
-   Input validation and business rules.
-   Database transactions and migrations.
-   Number allocation.
-   OCR proxy/integration.
-   File upload validation and private storage.
-   Document synchronization and version/audit history.
-   Recycle Bin operations.
-   Dashboard data aggregation.
-   Secure document/PDF download and print views.

## 5. OCR integration architecture

The supplied `purchase_order.php` is a standalone HTML review tool.
It: - Accepts a PDF upload. - Checks the PDF signature and a 25 MiB size
limit. - Calls `https://ocr.mlkdevelopers.online/ocr`. - Sends multipart
field `file`. - Sends authentication header `X-OCR-Token`. - Requests
JSON. - Uses a 15-second connection timeout and a 180-second request
timeout. - Renders the JSON response as HTML. - States that it does not
save accounting records.

The Node backend should call the OCR service endpoint directly using the
server-side token. It should not scrape the HTML page at
`https://ak.mlkdevelopers.online/purchase_order.php`.

The OCR engine returns `auto_post_allowed: false`. The application must
preserve the manual-review gate.

## 6. Hosting architecture

-   React production assets can be served by the Node application or
    placed in an appropriate cPanel web directory; final routing depends
    on the selected application URL/subdomain.
-   Node API runs as a cPanel Setup Node.js App.
-   MySQL/MariaDB runs on the hosting provider's database service.
-   Uploaded PDFs and generated files are stored outside the public web
    root and streamed through authenticated endpoints.
-   Secrets are stored in cPanel environment variables or a private
    configuration file outside the public web root.
-   HTTPS is mandatory.

## 7. Node.js version note

The user's shell returned Node.js `v20.20.2` and npm `10.8.2`. The
cPanel Setup Node.js App selector displayed `24.22.3 (recommended)` and
also listed 22.23.5 and other versions.

**Deployment target:** use the cPanel-selected Node.js 24.22.3 if all
dependencies and the cPanel runtime are compatible. After creating a
test app, verify `node -v` inside that app's activated environment. Do
not assume the shell's default Node path is the same runtime used by the
cPanel application.

## 8. PDF strategy

Initial implementation should use firm-specific, print-optimized
HTML/CSS templates and browser print / Save as PDF. This avoids assuming
that Chromium/Playwright is installed or permitted on shared hosting.

If the user requires server-generated PDFs, test a compatible PDF
library and the hosting's process/resource limits before selecting it.
Do not make Playwright a hard dependency until verified.

## 9. Background processing and shared-host limits

The OCR API allows one OCR request at a time and can return HTTP 429
when busy. The PHP wrapper uses a 180-second timeout. cPanel shared
hosting may impose request, CPU, memory and process limits.

Before production, test: - OCR request duration through the Node app. -
Reverse proxy/application timeout behavior. - Concurrent user uploads. -
Memory use for 25 MiB PDFs. - Whether persistent workers/queues are
permitted.

Do not assume Redis, worker daemons, Docker, root access or unrestricted
background processes are available. If background processing is needed,
evaluate cPanel cron or another permitted mechanism.

## 10. Architecture principles

-   One canonical transaction record is the source of truth for linked
    Bill/Invoice/Delivery Challan data.
-   Firm identity and templates are configuration, not hard-coded
    frontend branches.
-   Database schema changes are versioned migrations.
-   Every firm-scoped query is permission-filtered on the server.
-   Financial values use decimal-safe arithmetic.
-   Uploaded documents are private by default.
-   OCR is evidence for review, not authority to post.
