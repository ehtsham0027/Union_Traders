# Hostinger OCR IPC implementation report

Date: 27 December 2026. Implementation is local only; Hostinger was not contacted or changed during this task.

## Outcome

Implemented the optional persistent stdin/stdout OCR transport described in `HOSTINGER_OCR_IPC_ASSESSMENT.md`. `OCR_LOCAL_TRANSPORT=http|stdio` defaults to `http`. Local HTTP and external authenticated HTTP remain available, with no automatic fallback or new public endpoint.

Final verification and deployment-readiness results are recorded below. No production deployment, service restart, configuration change, business-data access or production migration was performed.

## Implementation

### Transport and security

- The existing manager selects `managed.py` for local HTTP or `stdio_worker.py` for local stdio. External mode ignores the valid local selector and retains its HTTP path.
- Each stdio worker generation has a fresh 256-bit token and separate random generation ID. Startup checks the configured Tesseract executable and English data, then uses a versioned hello and authenticated ping/pong before setting readiness.
- Frames use a four-byte unsigned big-endian header length, bounded UTF-8 JSON header and an exact-length binary payload. Headers are capped at 8 KiB, PDFs at 25 MiB and encoded results at 10 MiB. Node validates declarations before payload allocation; Python validates request declarations before reading their payloads. JSON is decoded strictly and arbitrary chunk boundaries are supported.
- Node writes PDF chunks with backpressure instead of base64 or another whole-file copy. The response decoder retains only its bounded current frame. Python bounds incremental JSON serialization and preserves monetary strings and Unicode.
- Message types, lengths, version, request ID and worker generation are checked. Python compares command tokens in constant time. Node rejects unsolicited, duplicate, stale or mismatched responses. Authentication/protocol failures invalidate readiness and terminate the worker.
- Stdout is protocol-only. Python redirects normal and native-library stdout to stderr before importing the engine, using a separate binary descriptor for frames. Node continuously drains stderr but withholds its contents, so tokens, PDF data and extracted document text cannot be forwarded to application logs.
- Input filenames are metadata only, stripped to a bounded basename. No command accepts a filesystem path, shell command, database identity or tenant override. Spawning uses fixed argument arrays without a shell.

### Lifecycle and temporary storage

- One extraction is active per worker. Node reserves the slot before asynchronous I/O and immediately rejects another request with a busy error; Python independently rejects concurrent extraction requests. No unbounded queue or automatic replay was added.
- Startup timeout remains 30 seconds, request deadline 180 seconds, restart delay 15 seconds and the shutdown force-stop trigger seven seconds. The extraction deadline includes pipe writes, processing and response receipt.
- Timeouts, malformed frames, unexpected stdout EOF, EPIPE and child failures clear readiness and settle pending requests once. A replacement is started only after the old worker closes and its scratch cleanup runs. Old-generation callbacks cannot change a replacement's state.
- Each session gets a generated private scratch directory. PDF files use restrictive permissions and per-job directories. The wrapper also sets the Python temporary directory and child `TMPDIR`/`TEMP`/`TMP` to this session root, containing the unchanged engine's crop images and Tesseract list files as well as the uploaded processing copy.
- Linux uses a dedicated owned process group. Node force-stops that group; Python also handles parent EOF during processing. Windows uses a lightweight Python supervisor owning a kill-on-close Job Object. The processing child cannot load OCR or launch Tesseract until job assignment succeeds. The supervisor kills descendants and removes scratch after the processing child exits. Failed job assignment prevents startup.
- Normal completion removes job files before publishing the response. Parent EOF, failure and timeout clean session scratch; Node removes only its generated session directory after child close. No unrelated uploads or temporary directories are scanned or deleted.

### Preserved contracts and workflows

`buildtrack_ocr.py`, `native_financial_docs.py`, `api.py` and `managed.py` were not edited. Extraction algorithms, evidence, Decimal calculations, per-call Tesseract limits, supported document types and page/pixel policies remain in those files.

The existing authenticated Express endpoints, module/firm/source authorization, OCR normalization, temporary upload staging, reviewed-save retention and transaction/audit services remain unchanged. The stdio boundary returns the same engine result, including the original financial strings, and rejects results that do not explicitly require manual review and prohibit automatic posting. It does not save a purchase order, bill, receipt or financial record itself.

The new Python boundary translates pdfplumber's wrapped `PdfminerException` into the existing unreadable-PDF error category (422). This corrects an initial stdio-test failure without editing the engine or standalone HTTP API. Missing/wrong channel credentials remain private transport failures; public errors do not expose tokens, paths, frames or tracebacks.

No database schema, migration, financial formula, frontend component, document template or PDF renderer was changed. There are no new npm/Python dependencies. The Windows supervisor is an additional lightweight process; the Linux path remains one Python processing worker per Node process.

## Changed files

| File | Change |
|---|---|
| `server/src/config/env.ts` | Validated optional transport selector, default HTTP. |
| `server/src/services/local-ocr.service.ts` | Stdio lifecycle selection and internal extraction bridge, preserving HTTP branch. |
| `server/src/services/ocr.service.ts` | Local stdio dispatch and safe public error mapping. |
| `server/src/services/ocr-ipc-protocol.ts` — new | Binary framing, bounds, validation and transport error type. |
| `server/src/services/ocr-ipc.service.ts` — new | Persistent worker, matching, backpressure, deadlines, concurrency, restart and cleanup. Separate class keeps the existing manager small and permits deterministic testing. |
| `BuildTrack_OCR_V2_4_FINAL/stdio_worker.py` — new | Authenticated Python protocol boundary and Windows Job Object supervisor around unchanged extraction. |
| `server/.env.example` | Selector documentation only; existing settings retained. |
| `server/package.json` | Added `test:ocr:api` script; no dependency change. |
| `server/tests/local-ocr.integration.ts` | Runs real local HTTP and stdio checks in isolated child test processes. |
| `server/tests/ocr-ipc.test.ts` — new | Codec, maximum payload, matching, concurrency, fault, restart and owned-process-tree tests. |
| `server/tests/ocr-transport.test.ts` — new | Default/invalid selector and external HTTP compatibility tests. |
| `server/tests/fixtures/ocr-ipc-worker.mjs` — new | Streaming synthetic peer with deterministic fault injection. |
| `server/tests/ocr-ipc-api.integration.ts` — new | Native stdio plus real API authorization, review/retention, exact totals and audit checks in a generated local database. |
| `BuildTrack_OCR_V2_4_FINAL/test_stdio_worker.py` — new | Python framing, authentication, malformed-input, real-engine parity, busy and parent-EOF tests. |
| `BuildTrack_OCR_V2_4_FINAL/README.md` | Transport, protocol, lifecycle, platform and testing documentation. |
| `docs/DEPLOYMENT.md` | Future opt-in activation, acceptance and rollback instructions. |
| `HOSTINGER_OCR_IPC_IMPLEMENTATION_REPORT.md` — new | This report. |

Pre-existing unrelated working-tree changes were preserved. Build outputs and local test logs are generated verification artifacts, not production deployment files. The existing release ZIP was not replaced or uploaded.

## Permanent regression coverage

Node tests cover byte-by-byte and coalesced frames, UTF-8/binary payloads, header/result limits, invalid lengths/JSON/version/IDs, 25 MiB streaming, exact large monetary strings, unavailable/busy states, wrong tokens, duplicate/stale responses, unsafe review flags, crash/truncation/stdout contamination, bounded diagnostic handling, startup failure, timeout/restart, no replay, repeated start/stop and stopping during extraction. A descendant process is observed and required to terminate in the timeout test.

The native Node test retains the local HTTP token-rejection/PDF checks and exercises stdio with `fetch` disabled. Native child runners remove inherited `NODE_TEST_CONTEXT` and emit a verification marker; the parent requires this marker to prevent a nested test runner from appearing successful without executing extraction.

Python tests compare complete extraction results, excluding elapsed time and input filename, for an image-only synthetic scan, a synthetic supplier ledger, a blank PDF, the reference ten-row purchase order, a multi-page quoted-price sample and a comparative statement. Authentication, malformed framing, invalid PDFs and Unicode filenames are covered. The parent-EOF test waits until an actual owned Tesseract process is observed, verifies engine crop files are inside the session root, closes stdin and checks descendant termination and scratch removal.

The real-API test covers session denial, missing OCR/firm/module permission, cross-firm denial, another employee's hidden temporary source, native extraction, no persistent records before reviewed save, exact reviewed bill amount `205.02`, retained original PDF bytes, idempotent save and one retention audit event. Encrypted and 31-page PDFs are rejected through the stdio service. Existing regression suites continue to cover the unchanged retained-source failure/audit, finance, payment, report and document behavior.

## Executed verification

Tests use Windows, Node 24.13.0 and the existing local OCR Python/Tesseract installation. Database tests use generated names and temporary storage; the test host was confirmed to be loopback with no explicit remote test host configured. No application production bootstrap was used for native transport tests.

| Command | Result |
|---|---|
| `node --import tsx --test server/tests/ocr-ipc.test.ts server/tests/ocr-transport.test.ts` | PASS: final 21 tests, zero failures/cancellations/skips, 6,020.4512 ms. Includes unexpected clean EOF. |
| `npm run test:ocr` | PASS: final rerun after EOF change, 2 parent tests, both verified child extractions; HTTP 24,474.8288 ms, stdio 17,061.6913 ms, runner 42,164.445 ms. Earlier complete run also passed in 59,945.7049 ms. |
| From engine directory: `.venv/Scripts/python.exe -m unittest -v test_stdio_worker` | PASS: final containment/lifecycle run, 7 tests in 46.397 seconds, exit 0. |
| `npm run test:ocr:api --workspace server` | PASS: 1 native real-API test, 39,832.0283 ms test / 42,512.9028 ms runner. |
| Initial `npm test --workspace server` | FAIL: 260 tests, 259 passed, 1 failed, zero cancellations/skips; 580,806.2968 ms. See investigation below. |
| From server directory: `node --import tsx --test --test-concurrency=2 tests/*.test.ts` | PASS: 262 tests, zero failures/cancellations/skips; 809,491.0738 ms, exit 0. Includes finance, payment, report, authorization, backup, concurrency, migration and commercial-document preservation regressions. |
| `PLAYWRIGHT_CHANNEL=msedge node --import tsx tests/ui-acceptance.mts` (PowerShell environment variable) | PASS, exit 0: Phase 1 finance boundaries; Studio; manual/hybrid editing, mocked external OCR/review/recovery, attachments, linked documents, PDF downloads, responsive layouts and permissions. Native stdio is covered separately by the real-API test above. |
| `PLAYWRIGHT_CHANNEL=msedge node --import tsx tests/phase1-restricted-ui.mts` (PowerShell environment variable) | PASS, exit 0: retained PO association without disclosure and least-privilege itemized taxed bill creation; Settings/Studio denied. |
| `npm run typecheck` | PASS: frontend and server, exit 0. |
| `npm run build` | PASS: frontend and backend, exit 0. Compiled IPC service/protocol files present. Vite reports the existing >500 kB chunk advisory and a dependency-comment annotation warning; no limits or renderer settings were changed. |

### Investigated failures and corrections

1. Initial Python tests: 6 passed, 1 failed because an invalid PDF produced a wrapped pdfplumber exception and a generic 503. The new boundary now maps that wrapper to 422; the subsequent complete Python run passed. No engine or HTTP API change was made.
2. Initial full server run: only the new maximum-payload synthetic IPC test failed, with status 504 at its injected three-second deadline. Its fake peer accumulated the complete incoming PDF with repeated `Buffer.concat`, causing quadratic copying. The fixture now consumes/discards payload chunks incrementally. The same 25 MiB test, with the same deadline and assertions, subsequently passed in 218.947 ms in the focused run. No production timeout, input cap or assertion was weakened.
3. An early native-test wrapper invocation was discarded as evidence because nested Node test context could skip child execution. Removing the inherited context and requiring an explicit verified marker produced the genuine passing HTTP/stdio extraction run recorded above.
4. An added EOF fixture initially used Node stdout stream closure, which did not close the inherited Windows pipe and correctly reached its request deadline. The fixture now terminates cleanly to deliver actual OS EOF; the unchanged immediate-EOF assertion passes. The manager explicitly rejects unexpected EOF even without a partial frame.

The controlled full server run preceded that final EOF handler/test addition (262 tests). The final delta was verified by the complete 21-test focused run, typecheck, build and repeated native transport acceptance; the full suite was not rerun after that addition. Browser logs also contain generic API-error diagnostics from exercised denial/recovery paths; both scripts completed their assertions and exited zero, rather than being treated as passing merely because a PASS line appeared.

Logs are retained under `artifacts/ocr-ipc/`, including the initial failed full run and the corrected controlled run. PowerShell can label Python unittest stderr as `NativeCommandError` even when Python exits zero; results use the actual exit code and unittest summary, not that stream label.

## Preservation and remaining risks

- This task made no SSH, Hostinger CLI or production website/API requests. Production credentials, configuration, services, scheduled tasks, backup keys, business records and migrations were untouched. There is intentionally no production database dump/hash comparison, because accessing that data was prohibited.
- Existing finance, bill/document, permissions and audit services were not edited by this task. Local SHA-256 hashes match the preceding assessment evidence: `buildtrack_ocr.py` = `d1202257f65affc397155e1b764a814dbb41c0c0e59d6836bf934e4884d9774e`; `api.py` = `ddd3fa887a95133ab66bc55e6b43380694457e4c6cc21f6e98d3e5c6399ea472`; `managed.py` = `8f0029c7f307402537be6e0c0e857da55af321568281ed32767f87b2d4bf9434`; `server/src/index.ts` = `6e9873057b9d5fa6b80734d0f877af9f7d5fe5ff0763906d838ab8db86a3ee7d`. Existing acceptance scripts regenerate local Studio sample screenshots/PDF/JSON fixtures; these are test artifacts, not application source or production records. Targeted `git diff --check` passed.
- A Linux runtime is unavailable here: `wsl --list --quiet` reports WSL is not installed. Linux process-group/EOF behavior must still execute in a non-production Linux staging/CI environment. Prior Hostinger echo-pipe evidence establishes pipe capability, not acceptance of this new implementation.
- Hostinger Passenger process limits, memory, request-duration policy, slow scans, multiple Node workers and actual managed-runtime uploads remain deployment acceptance gates. Stdio removes loopback networking, not OCR resource requirements or existing per-Node temporary-upload limits.
- Windows Job Object assignment was exercised by native tests; hosts that prohibit job assignment fail closed. Private scratch must retain appropriate account permissions. Existing environment inheritance remains; private pipes are not a security boundary against another compromised process under the same OS identity.
- Concurrent operating-system/account termination can prevent both worker and manager cleanup. Ordinary completion, timeout and parent EOF are covered; no claim is made that abrupt whole-machine failure cannot leave private temporary files. Cleanup failures produce a generic diagnostic, without deleting unrelated paths.
- Node runtime readiness means a valid channel handshake after dependency checks, not proof that every subsequent document is readable. Manual entry and explicit retries remain available; no automatic external fallback or posting was introduced.

## Deployment readiness

Local verification PASS; deployment readiness CONDITIONAL on Linux staging lifecycle/resource acceptance. Production activation is not authorized by this task and has not occurred. A separate authorized Hostinger release remains required. A future release must include the new Python entry alongside the engine and the compiled Node IPC modules, explicitly select `OCR_LOCAL_TRANSPORT=stdio`, check existing startup migration effects, and verify authenticated scanned-PDF uploads and restricted-user denial. The rollback selector is `http`, which restores the previous behavior but does not fix Hostinger's loopback issue.
