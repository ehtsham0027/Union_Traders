# Hostinger OCR installation status

27 December 2026 — firms.mzpospro.com

## Installed and configured

- Tesseract 5.5.6 and Leptonica 1.87.0 installed in the hosting account, without root access or system package changes.
- Executable: `/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/tesseract/bin/tesseract`.
- Conda-forge package environment installed using micromamba 2.10.0. Official references: [micromamba installation](https://mamba.readthedocs.io/en/latest/installation/micromamba-installation.html), [Tesseract package](https://anaconda.org/channels/conda-forge/packages/tesseract).
- `--version` and `--list-langs` succeed. English data is present (125 language entries installed).
- Only `TESSERACT_CMD` was added to the existing private `app-private/production.env`; other settings were preserved. File remains mode 0600. A private mode-0600 `production.env.before-tesseract` backup was retained.
- Existing encrypted database configuration was preserved byte for byte. No application source, managed environment values, credentials, business records or database schema were modified.
- Database installation had been completed externally during this work. Before restarting, a read-only query of migration names confirmed 15 applied migrations and zero pending migration files. No migration runner was invoked manually.
- Application restarted using the Hostinger CLI. At `2026-12-27T08:07:28.812Z` its runtime log reported `Bundled BuildTrack OCR ready (private local service).`
- Subsequent HTTPS API health check: 200, `status: ok`, `installed: true`.

## Recognition evidence

A generated test image contained a synthetic purchase order with `UNION TRADERS`, quantity 25 and total `3000.00`. Tesseract recognized those values successfully.

The same image was saved as an image-only PDF. pdfplumber confirmed it contained no extractable text before OCR. The deployed application's `buildtrack_ocr.process_pdf` recognized the test text successfully in 1.31 seconds. `manual_review_required` remained true and `auto_post_allowed` remained false. Test documents were temporary and did not enter the application's database or upload storage.

## Unresolved local-connection issue

Installation and direct recognition pass, but end-to-end website scanning is not verified.

A temporary worker using the deployed `managed.py`, installed Python environment and new Tesseract emitted its readiness message, but HTTP requests to its announced `127.0.0.1` port failed with `ConnectionRefusedError: [Errno 111] Connection refused`. Requests were retried with HTTP proxies explicitly disabled and the worker was still running. Temporary test workers were stopped afterward.

Minimal probes independent of the OCR application reproduced the problem:

- Python: bind a TCP socket to `127.0.0.1`, listen, and connect to that same port within the same process — connection refused.
- Python: fixed loopback ports 8001 and 18001 — connection refused.
- Python: wildcard bind with a loopback connection — connection refused. Listener was closed immediately afterward; no service was left exposed.
- Node 22: create a loopback TCP server and connect to its assigned port — `ECONNREFUSED`.

These probes ran through SSH in this hosting account. They establish a local networking problem in that execution context; they do not replace an authenticated upload through the production UI. Access to `/proc/<pid>/net/tcp` was also denied, preventing discovery of the production worker's socket for a direct test. No production process was instrumented or altered to bypass that restriction.

The existing UI OCR-status projection uses the worker's startup readiness flag, not a successful HTTP health round trip. A displayed configured/ready status therefore does not independently prove uploads work here. HTTP OCR recognition and missing-token rejection checks could not proceed past the failed health connection and must not be reported as passes.

## Hostinger support request

Ask Hostinger to verify that this account's Node.js process can connect to a Python child process listening on an OS-assigned private IPv4 loopback port. Provide the minimal same-process Python and Node reproduction above and the `ECONNREFUSED` diagnostic. Check account network isolation, local firewall policy and execution-context restrictions. Keep the OCR service private and retain its token authentication.

After local connectivity is resolved, test an authenticated purchase-order upload through the website, verify extracted rows and amounts, and confirm unauthorized OCR requests are rejected. Until then, the correct status is **Tesseract installed; direct OCR recognition verified; website OCR integration not yet verified**.
