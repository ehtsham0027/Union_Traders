# Security Requirements

## 1. Critical action: rotate the OCR token

The supplied `purchase_order.php` source contains a hard-coded
64-character OCR API token in a PHP constant. The token value is
intentionally not reproduced in this document.

**Before production integration:** 1. Revoke/rotate the current token at
the OCR service. 2. Configure the replacement token as a cPanel
environment variable or private server-side configuration outside the
public web root. 3. Update the PHP review page to read the secret from
private configuration rather than source code. 4. Configure the same
replacement secret for the Node backend. 5. Ensure no token is committed
to Git, bundled into React, returned by an API or written to logs. 6. If
the source file has been published or shared beyond the intended private
environment, treat the token as exposed and rotate it immediately.

## 2. Authentication

-   Use secure password hashing with a maintained password-hashing
    library.
-   Never store plaintext passwords.
-   Use HTTPS-only, HttpOnly, Secure and appropriately SameSite session
    cookies.
-   Use server-side session storage; avoid relying on in-memory sessions
    on a restart-prone shared host.
-   Protect state-changing requests against CSRF.
-   Rate-limit login, password reset and sensitive endpoints.
-   Provide logout/session invalidation.
-   Do not expose whether an arbitrary email address has an account
    during password reset.

## 3. Authorization and firm isolation

-   Enforce permissions in backend middleware/service logic.
-   Every firm-scoped request must verify the current user's access to
    the requested firm.
-   Do not trust a `firm_id` supplied by the browser.
-   All Firms access requires explicit permission.
-   Restrict installation, database settings, numbering reset, user
    management and permanent deletion to Super Admin or specifically
    authorized roles.
-   Test cross-firm IDOR attempts.

## 4. Database credentials and installation

-   User selects an existing cPanel database and database user.
-   Credentials are stored server-side, outside the public web root or
    as protected environment variables.
-   Never send credentials to the frontend.
-   Do not hard-code database name, user or password.
-   Installer locks after successful installation.
-   Database switching requires backup, connection verification and
    explicit authorization.
-   Use least-privilege database grants; do not use a global/root
    database account.

## 5. OCR and file uploads

-   Node backend calls OCR over HTTPS with certificate verification
    enabled.
-   Send `X-OCR-Token` only server-to-server.
-   Validate extension, MIME type, PDF signature, file size and upload
    error state.
-   Apply the 25 MiB OCR service limit unless the service configuration
    changes.
-   Store uploads outside the public web root with generated storage
    names.
-   Never trust original filenames as filesystem paths.
-   Use random IDs/checksums and safe download headers.
-   Scan or quarantine files if the hosting provides a suitable malware
    scanning facility.
-   Handle OCR 401/413/415/422/429/503/504 responses safely.
-   Never automatically post OCR results; human review is mandatory.

## 6. Application security

-   Use parameterized SQL through the query builder.
-   Validate and normalize all input server-side.
-   Escape user content in HTML/PDF templates.
-   Use a restrictive Content Security Policy where practical.
-   Set secure HTTP headers.
-   Restrict CORS to the actual application origin.
-   Avoid exposing stack traces, server paths and SQL errors.
-   Keep dependencies updated and audit them before release.
-   Protect against mass assignment by explicitly validating allowed
    fields.

## 7. Audit and recovery

Log security-relevant events: - Login success/failure and logout. -
User/role/firm permission changes. - Document creation and editing. -
Number overrides and sequence resets. - Delete, restore and permanent
delete. - Database configuration changes. - OCR request outcome (never
the token or full sensitive payload in routine logs).

Keep document versions and backups. Restrict access to audit logs.

## 8. Operational security

-   Enforce HTTPS.
-   Back up the database and private uploads.
-   Test restoration, not only backup creation.
-   Keep secrets out of source control and zip distributions.
-   Set file/directory permissions conservatively.
-   Avoid exposing private upload directories through direct URLs.
-   Monitor disk usage and application errors within the capabilities of
    cPanel.
