# Hostinger OCR stdin/stdout IPC assessment

Date: 27 December 2026. Target: `firms.mzpospro.com`.

## Recommendation

**Proceed with a small, explicitly selected local stdio transport implementation and isolated verification.** The existing Python extraction engine can remain unchanged. Node already owns the Python process and its stdin, stdout and stderr pipes; only the local request/response transport and its lifecycle handling need to change.

For the first release, add `OCR_LOCAL_TRANSPORT=http|stdio`, defaulting to `http`, and select `stdio` explicitly for Hostinger after tests. Retain `OCR_MODE=external` and its current authenticated HTTP behavior. Do not automatically send failed local jobs to an external service. This preserves existing deployments while allowing a transport that requires no listening port.

This is an assessment, not an implemented or production-verified IPC solution. Only this report was created. No application code or configuration was changed, services restarted, packages installed, database queried, migration run or deployment performed during this assessment. Temporary diagnostic processes ran and exited without creating service or source files.

## 1. Evidence and limits of the diagnosis

The previous installation investigation is recorded in [HOSTINGER_OCR_INSTALLATION_STATUS.md](HOSTINGER_OCR_INSTALLATION_STATUS.md): Tesseract 5.5.6 and English data work, and the deployed `process_pdf` recognized an image-only synthetic PDF in 1.31 seconds. Those are prior results, not recognition tests rerun for this assessment.

Fresh checks during this assessment:

| Check | Actual result |
|---|---|
| Deployed source compared with local source | SHA-256 matches for `local-ocr.service.ts`, `ocr.service.ts`, `env.ts`, `index.ts`, `managed.py`, `api.py` and `buildtrack_ocr.py` |
| Temporary Python socket binds/listens on an OS-assigned `127.0.0.1` port, then connects to itself | Failed: errno 111, connection refused |
| Temporary Node 22 process spawns the installed Python through private pipes | Passed |
| Two separate synthetic pipe messages, each 262,145 bytes | All 524,290 bytes returned exactly; both responses received before stdin EOF |
| Separate stdout/stderr and child completion | Passed; diagnostic arrived on stderr, child exit code 0 |
| Hostinger runtime logs, read only | Last deployment remains `2026-12-27T07:57:36Z`; historical worker-ready message at `08:07:28.812Z` |

The runtime log also contains a later SIGTERM at `08:08:48.777Z`. Its cause was not established here; cached readiness logs are not proof of current worker availability. No restart was requested during this assessment.

The fresh pipe probe exercised an ephemeral echo child, not a modified OCR worker. It confirms usable bidirectional pipes in the SSH execution context. It does not prove maximum-size OCR throughput, process cleanup or identical behavior under Passenger; those require implementation acceptance tests. It read no private environment file or credentials.

The socket failure reproduces outside OCR, so an OCR parser defect is not needed to explain it. A Hostinger networking/isolation restriction or fault is plausible, but the exact firewall, kernel or account-policy cause remains unconfirmed. Do not claim a verified Node-to-production-worker packet trace or a confirmed Hostinger policy. Prior tests also found Node self-connections refused and `/proc/<pid>/net/tcp` inaccessible.

## 2. Current source flow

1. [server/src/index.ts:6](../../server/src/index.ts#L6) migrates an installed application at startup, starts the local OCR manager, then listens for web requests. This file needs no transport change; a future restart must still account for pending migrations.
2. [server/src/services/local-ocr.service.ts:20](../../server/src/services/local-ocr.service.ts#L20) starts `python -u managed.py`, supplies a fresh random token, configures Python/Tesseract paths and creates three pipes. It currently reserves stdout for a port-bearing readiness line. Startup timeout is 30 seconds, unexpected-exit retry is 15 seconds and shutdown has a seven-second forced-stop timer.
3. [BuildTrack_OCR_V2_4_FINAL/managed.py:23](../../BuildTrack_OCR_V2_4_FINAL/managed.py#L23) checks the token, executable and English language data, then starts Uvicorn on an OS-assigned IPv4 loopback socket. Its separate stdin watcher reads until EOF to detect parent shutdown.
4. [server/src/services/ocr.service.ts:8](../../server/src/services/ocr.service.ts#L8) validates the PDF, posts multipart data using `fetch` and the server-only token, applies a 180-second timeout, parses JSON and returns the existing result object.
5. [BuildTrack_OCR_V2_4_FINAL/api.py:24](../../BuildTrack_OCR_V2_4_FINAL/api.py#L24) authenticates using constant-time token comparison, permits one active job, checks file size/signature, uses a temporary directory and calls `process_pdf`.
6. [BuildTrack_OCR_V2_4_FINAL/buildtrack_ocr.py:1010](../../BuildTrack_OCR_V2_4_FINAL/buildtrack_ocr.py#L1010) owns extraction. It also delegates supported native financial documents to `native_financial_docs.py`. Both paths retain manual review and prohibit automatic posting.
7. `ocr-intake.service.ts` and `temporary-purchase-order.service.ts` own permissions, processing states, retry behavior, retention and audit effects. Switching transport below `extractPurchaseOrder` need not alter them.

The status endpoint at [server/src/routes/business.routes.ts:354](../../server/src/routes/business.routes.ts#L354) uses `ocrAvailable()`. The current local readiness flag proves a startup message was received, not that an HTTP request succeeds. An IPC handshake must establish actual request/response readiness.

## 3. Minimal proposed design

Keep a persistent Python worker per Node process. This preserves current startup cost and concurrency behavior. Avoid a new Python process per upload, an additional public HTTP service, path-only commands or base64-encoded whole PDFs.

For `OCR_MODE=local` and `OCR_LOCAL_TRANSPORT=stdio`:

- Node starts a new `stdio_worker.py` entry with the existing configured interpreter and Tesseract path. It imports and calls the same `process_pdf`; it does not import or start Uvicorn.
- Node calls an internal extraction method on the manager instead of `fetch`. The browser continues using the same authenticated Express endpoints and receives the same result shape and errors.
- Keep a fresh random token per worker generation. Private inherited pipe handles are the primary channel boundary; require the token on protocol commands as an additional retained authentication control. Compare it in constant time in Python. Never send it to the browser or logs.
- Python repeats the existing executable/English-data startup checks. A versioned hello followed by an authenticated ping/pong within the existing startup budget establishes readiness. No application-wide startup wait or database dependency is needed.
- Keep the existing local HTTP entry `managed.py` and standalone `api.py` available for the other transport modes. Explicitly ignore external URLs/tokens in both local transports as today; do not silently fall back.

### Wire contract

Use a small, documented binary frame rather than unbounded JSON lines:

| Part | Proposed contract |
|---|---|
| Header length | Four-byte unsigned big-endian length; reject zero or more than 8 KiB before allocating a header |
| Header | UTF-8 JSON: protocol version, allowlisted message type, request ID, payload byte length; request commands also carry the private token |
| Extract request payload | Exact raw PDF bytes, at most 25 MiB; filename is bounded metadata, never an input filesystem path |
| Result payload | UTF-8 JSON in the existing engine shape, capped at 10 MiB of encoded bytes |
| Control messages | Hello, authenticated ping/pong, extract, result/error and orderly shutdown; bounded payloads |

Use `Buffer`/`sys.stdin.buffer` and `sys.stdout.buffer`, not text-mode pipe framing. Byte lengths must be integers in range and match received bytes exactly. Handle arbitrary chunk splits and multiple frames in one read. Never assume a `data` event or `read` supplies a complete frame. Include worker-generation and request-ID matching; unknown, duplicate, stale or unsolicited results must not resolve another request.

Reserve stdout exclusively for protocol frames, including during module imports and OCR execution. Route ordinary Python diagnostics to stderr and keep a dedicated binary handle for protocol writes. Drain both streams continuously; bound/redact diagnostics and never dump PDFs, extracted text, tokens or complete frames to logs. Tesseract output is currently captured by the engine and must remain captured.

The response cap is a proposal for the new transport: the current Node HTTP code checks character length only after reading the full response. Enforce the IPC cap before full buffering and on Python serialization; do not present the existing HTTP implementation as already providing this byte-level protection.

### Limits, lifecycle and failures

- Keep one active extraction per worker. Reserve the Node busy slot synchronously before any asynchronous write; reject another job immediately with the existing 429-style busy error. Run `process_pdf` serially in Python, with no unbounded request queue. Readiness and busy are distinct: a busy, healthy worker should produce a busy error rather than an unavailable error.
- Preserve Node's PDF checks and repeat the size/signature checks in the Python boundary. Reject oversized declared lengths before allocation or file creation. Observe write backpressure and cancellation; do not concatenate unlimited incoming chunks.
- Preserve the 180-second request budget, including sending and receiving. A client-side timeout alone is insufficient: stop/reap the owned job and worker, invalidate readiness and reject its pending promise exactly once before replacement. Keep the existing safe error messages for 413/415/422/429/503/504; map protocol/authentication faults to generic server errors without revealing internals.
- Retain engine page/pixel policies, all existing per-subprocess timeouts and native-document behavior. The engine has 180-, 120- and 45-second Tesseract calls; transport cancellation must not leave those subprocesses running or extend the whole-request budget silently.
- Do not reuse the current stdin EOF watcher unchanged: its `read()` would consume protocol messages. A single bounded reader must own frame parsing and report EOF to lifecycle handling, including while extraction is active. Coordinate shutdown separately from request parsing.
- Handle startup errors, EPIPE, malformed/partial frames, premature EOF and child exit immediately. Clear timers, listeners and pending state; use generation guards so an old child cannot clear a replacement's state. Restart only according to the existing policy; do not automatically replay an extraction or duplicate application audit events.
- Preserve parent-exit cleanup and the existing shutdown deadline. Terminate only the owned worker/process tree, with tested Linux and Windows handling; do not use broad process-name kills. Killing Python alone may leave Tesseract descendants. This needs an explicit implementation and tests, not reliance on pipe EOF alone.
- Keep temporary PDF storage private and ephemeral. Use generated names, restrictive permissions and `finally` cleanup. Forced termination skips Python `finally`: the manager must track a private worker-session scratch root and clean only that root after exit. Do not accept arbitrary cleanup paths from frames or scan/delete unrelated uploads.

## 4. Security and business invariants

| Existing control or behavior | Required preservation |
|---|---|
| Session, module and firm permissions | Keep checks in Express/business services before extraction. Python is an extraction engine, not a source of tenant authorization. |
| Retained-source and deleted-record protection | Keep `authorizeRetainedSource` and existing ownership/firm checks; IPC accepts neither database IDs nor authorization overrides. |
| Request limits | Keep the purchase-order rate limiter, raw PDF limit and filename validation; transport limits are additional controls. |
| No persistent PO merely for OCR | Continue temporary staging; retain PDFs only through the existing save/conversion transaction. Scratch files are temporary processing material, not retained purchase orders. |
| Human review | Preserve `manual_review_required: true`, `auto_post_allowed: false`, confidence/evidence, issues and `Review Required` transitions. Reject a local protocol result that contradicts these safety flags. |
| Financial values and document types | Preserve Decimal handling, original monetary strings, reconciliation/evidence markers, PO/ledger/native-document paths and existing normalization. No JSON numeric coercion or formula changes. |
| Audits and retries | Let existing services record success/failure and explicit retries once. Transport code must not create records, transactions or audit events. |
| Data confidentiality | No public listener, shell interpolation, filename-based commands, external fallback or document logging. Keep external HTTP token authentication unchanged. |

Private pipes do not isolate a compromised process running under the same hosting identity. This is also a limitation of the present worker environment, not a claim that the token creates a separate OS security boundary.

## 5. Exact proposed file scope

The following are future changes, not edits performed for this assessment:

| File | Minimal change |
|---|---|
| `server/src/config/env.ts` | Add validated `OCR_LOCAL_TRANSPORT` enum, default `http`; meaningful only in local mode. |
| `server/src/services/local-ocr.service.ts` | Select worker entry, maintain IPC readiness/busy/generation state, expose local extraction, manage pipes, deadlines and process/scratch cleanup. Preserve local HTTP branch. |
| `server/src/services/ocr.service.ts` | Dispatch local stdio requests to the manager; preserve validation, return shape, error mapping and HTTP paths. Avoid a circular dependency by keeping transport errors separate from `OcrError`. |
| `server/src/services/ocr-ipc-protocol.ts` — new | Bounded binary codec, protocol types/validation and transport error type; no database or business logic. |
| `BuildTrack_OCR_V2_4_FINAL/stdio_worker.py` — new | Bounded authenticated frame loop, dependency checks, temporary-file handling and call to existing `process_pdf`; protocol-only stdout. |
| `server/.env.example` | Document the transport selector and explain that URL settings apply to HTTP; no secret values. |
| `server/tests/local-ocr.integration.ts` | Exercise actual native local HTTP and stdio transports separately; preserve extraction/normalization/review/shutdown assertions. Current test assumes an HTTP URL and must not simply be removed. |
| `server/tests/ocr-ipc.test.ts` — new | Permanent codec, failure, backpressure, concurrency and lifecycle regressions. Included by the existing `tests/*.test.ts` command. |
| `server/tests/fixtures/ocr-ipc-worker.mjs` — new | Deterministic fake worker for partial writes, hangs, malformed output, crashes and restart-generation tests without native OCR dependencies. |
| `BuildTrack_OCR_V2_4_FINAL/test_stdio_worker.py` — new | Python boundary/token/limit/error tests and native extraction parity. |
| `BuildTrack_OCR_V2_4_FINAL/README.md`, `docs/DEPLOYMENT.md` | Document protocol lifecycle, transport selection, Hostinger activation/rollback and platform limits. Respect applicable `docs/AGENTS.md` during future edits. |

No change is needed to `buildtrack_ocr.py`, `native_financial_docs.py`, `api.py`, `managed.py`, `ocr-intake.service.ts`, `temporary-purchase-order.service.ts`, shared normalizers, routes, frontend, financial services, schema or migrations. Inspect those unchanged boundaries in regression tests. No new npm or Python dependency is needed for the stdio transport.

`server/src/index.ts` can retain its existing `startLocalOcr`/`stopLocalOcr` calls. Existing release packaging must include the new Python entry and compiled codec; rebuilding artifacts is a future deployment step, not a source-code shortcut.

## 6. Principal risks and acceptance gates

| Risk | Required mitigation or evidence |
|---|---|
| Hostinger process/thread/memory limits | Test in Passenger as well as SSH. One Python worker exists per Node process, not globally; preserve thread limits and bound memory. |
| Memory multiplication | Raw bytes avoid base64 expansion, but staging already stores buffers and results under a 128 MiB per-process budget. Avoid additional whole-file copies and test 25 MiB inputs/near-limit responses. |
| Deadlock or protocol contamination | Test fragmented/coalesced frames, UTF-8, binary bytes, stdout noise, blocked writes and simultaneous stderr output. Fail closed on desynchronization. |
| Busy worker/orphan after timeout | Verify worker and Tesseract descendants terminate, promises settle once, scratch files disappear and subsequent extraction succeeds. Include parent crash and EOF during processing. |
| Worker restart loses/duplicates requests | No silent replay; generation-aware responses, bounded restart and explicit user retry through existing services. |
| HTTP/IPC validation drift | Compare outcomes for invalid, encrypted, oversized and unsupported PDFs, missing/wrong tokens and all supplied document types. Keep engine unchanged. |
| Hosting web-request timeout | IPC removes loopback dependency, not proxy request-duration limits. Test slow scans through the real API without increasing timeouts arbitrarily. |
| Misleading ready state | Require an authenticated IPC round trip; clear ready on pipe failure and exit. Do not expose tokens or internal protocol details in status responses. |

Minimum permanent tests before activation:

1. Unit/fake-worker: frame limits before allocation; incomplete/invalid JSON and lengths; request-ID/generation mismatch; wrong/missing tokens; stdout contamination; stderr redaction; early exit and EPIPE; busy rejection; timeout/recovery; stop twice and start twice.
2. Native integration: real image-only PO, existing reference PO and supplier ledger, native quoted-price/comparative-statement samples, blank/unknown layouts, non-ASCII metadata, mandatory review and byte/string monetary parity. Exclude elapsed time and generated temp filenames from equality comparisons.
3. Isolation/lifecycle: disable socket use for stdio tests, verify no `fetch` or listener; parent crash during OCR; process-tree and scratch cleanup; multiple Node workers; Windows and Linux behavior. Startup ping must not count as a scanned-PDF test.
4. Application regression using generated isolated databases: authorized and restricted uploads/retries, cross-firm/source denial, unchanged temporary retention and conversion, one success/failure audit event, no auto-posting. Preserve the external-HTTP mocks used by existing finance/report/authorization suites.
5. Run `npm run test:ocr`, `npm test --workspace server`, Python stdio tests, relevant real-API/restricted browser acceptance, `npm run typecheck` and `npm run build`. Native HTTP checks may need a development host with working loopback; report Hostinger-specific restrictions explicitly rather than suppressing tests.
6. Only after approval of a future implementation: activate `OCR_LOCAL_TRANSPORT=stdio` on Hostinger, restart through the normal deployment process after checking pending migrations, then perform authenticated scanned-PDF acceptance. Never use real master-data mutations as transport probes.

## 7. Minimal implementation sequence and rollback

1. Specify and test the bounded protocol and fake worker first.
2. Add the separate Python stdio entry around the unchanged extraction function, including authentication, limits, errors, cleanup and EOF behavior.
3. Add manager transport selection and lifecycle handling, then route the local stdio branch from `extractPurchaseOrder`. Preserve existing defaults and API contracts.
4. Add native parity/security/resource tests, documentation and build/package checks. Review memory and process cleanup failures before release.
5. Stage and activate only with separate implementation/deployment authorization. Confirm genuine API upload success, permission denial and manual review in the managed runtime.

Rollback is an explicit selector change back to `http` and an authorized restart, or redeployment of the preserved release. On this Hostinger account, rollback restores the previous transport but is not expected to cure its loopback failure. Keep manual entry available and do not substitute an unapproved external provider. No database migration or data rollback is part of this transport change.

## 8. Assessment execution and preservation

Executed source reads used `rg` and PowerShell `Get-Content`; deployed hashes and the temporary diagnostics used SSH with `BatchMode=yes`, `StrictHostKeyChecking=yes` and `PYTHONDONTWRITEBYTECODE=1`. Hostinger CLI usage was limited to read-only runtime logs. No application bootstrap module was imported and no active database connection was made.

The temporary echo probe used Node `spawn` with `stdio: ['pipe', 'pipe', 'pipe']`, sent two 256 KiB-plus-newline synthetic payloads, compared returned bytes and waited for exit. The temporary socket probe closed its listener immediately. Neither probe installed or restarted a service or wrote remote source/configuration files.

Local before/after SHA-256 checks cover the seven source files listed in the deployed comparison plus `server/tests/local-ocr.integration.ts` and `server/.env.example`. All remain unchanged. No regression suite, build or full OCR benchmark was run: this is read-only assessment work, and those results must be established during implementation.

**Conclusion: stdio IPC is feasible and preferable for this managed local worker when loopback is unavailable. Hostinger pipe capability is demonstrated; safe OCR integration still requires the bounded protocol, lifecycle/security controls and acceptance gates above.**
