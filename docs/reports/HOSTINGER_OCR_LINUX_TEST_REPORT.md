# Hostinger OCR stdio IPC — isolated Linux validation

Date: 27 December 2026. Target account: `u963318110`, `firms.mzpospro.com`. This was an SSH-only isolated component test, not a website deployment or managed-runtime acceptance test.

## Verdict

**GO for the next deployment preparation stage, with the OpenCV thread cap carried into the proposed configuration. NO-GO for production activation until the remaining managed-runtime and release-preservation gates pass.**

Final validation passed **19 permanent Node IPC tests, three permanent Python protocol tests and seven native Linux acceptance checks**. The actual unchanged Python worker processed a synthetic scanned PDF and a synthetic ledger through Node 22. Timeout, worker crash, stdin EOF, parent death, fresh-generation recovery and private scratch cleanup passed. The final audit required all 28 recorded native test PIDs to be absent, not merely non-executing zombies.

An important resource requirement was discovered: the existing OMP/OpenBLAS settings do not constrain OpenCV's own thread pool on this 64-CPU host. Native extraction initially failed under the test address-space cap. It passed after adding **`OPENCV_FOR_THREADS_NUM=1` to the isolated test environment only**. No application/engine correction or production configuration change was made. Do not interpret these results as validation of an uncapped production OpenCV pool.

## Isolation and staged contents

Unique test root: `/home/u963318110/uts-ocr-ipc-linux-8qmeo83r`, created with Python `tempfile.mkdtemp`, mode 0700, outside `public_html`, `hbuilds`, `app-private` and `ocr-runtime`. It was not served by the website. Initial upload contained 15 explicitly allowlisted files totaling 167,928 bytes; a small synthetic-only direct-engine diagnostic was added during investigation.

Staged executable code consisted only of:

- Existing compiled `ocr-ipc.service.js` and `ocr-ipc-protocol.js`.
- Unchanged `stdio_worker.py`, `buildtrack_ocr.py`, `purchase_postprocess.py`, `native_financial_docs.py` and `test_stdio_worker.py`.
- Permanent synthetic worker fixture and a JS-transpiled copy of `server/tests/ocr-ipc.test.ts`. Only TypeScript erasure and the staged import path (`../src/services/` to `../dist/services/`) changed; assertions, deadlines and fixture behavior were retained.
- Test-only generator, native harness, resource supervisor, network audit guard, Tesseract fault observer and ESM package marker. No npm/pip installation was performed.

No production environment was loaded. No application backend/bootstrap, adapter, routes, database client or migration runner was staged or started. The supervisor passed an allowlisted environment using `env -i` at entry and a newly constructed environment for children. Tests asserted the absence of `DATABASE_URL` and `APP_ENCRYPTION_KEY`. Node workers generated fresh random channel tokens/generations; the raw Python authentication test generated its own independent random credentials. No actual token was written to logs or files. Existing Python/Tesseract executables were reused read-only by absolute path.

Runtime: Linux x86_64, Node **22.24.0**, Python **3.11.18**, Tesseract **5.5.6**. No test used the running website's OCR process.

## Commands and execution

Local harness preparation and syntax check:

```text
node artifacts/ocr-linux-validation/prepare.mjs
node --check artifacts/ocr-linux-validation/payload/linux-harness.mjs
```

PowerShell/.NET created a test-only `stage.zip` from the allowlisted payload. SSH-created private root was used for upload; Python extracted only bounded regular entries with validated relative paths, no traversal and exclusive creation. All 15 initial staged file hashes matched the local manifest. Subsequent changes were to test-only harness/monitor files; the actual worker, compiled transport and engine files remained unchanged.

All SSH/scp calls used port 65002, `BatchMode=yes`, `StrictHostKeyChecking=yes`; SSH also used a 15-second connection timeout. Upload form:

```text
scp -P 65002 -o BatchMode=yes -o StrictHostKeyChecking=yes stage.zip u963318110@157.173.208.249:/home/u963318110/uts-ocr-ipc-linux-8qmeo83r/stage.zip
```

The actual execution command form was:

```sh
env -i PATH=/usr/bin:/bin HOME=/home/u963318110/uts-ocr-ipc-linux-8qmeo83r \
  PYTHONDONTWRITEBYTECODE=1 \
  /home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python -B \
  /home/u963318110/uts-ocr-ipc-linux-8qmeo83r/guard.py generate
```

The same entry command was executed with `protocol`, `native`, `direct` and `python-protocol` in place of `generate`. `direct` was diagnostic; native harness revisions and failed runs are disclosed below. The supervisor's exact final child commands were:

| Selection | Child command, cwd = private test root | Final result |
|---|---|---|
| `generate` | Existing Python `-B generate.py` | Exit 0; 0.553 s |
| `protocol` | Existing Node `--max-old-space-size=192 --test --test-concurrency=1 server/tests/ocr-ipc.test.mjs` | **19 passed**, zero failures/cancellations/skips; TAP 5,002.254473 ms; supervised 5.420 s |
| `python-protocol` | Existing Python `-B -m unittest -v test_stdio_worker.ProtocolTests` | **3 passed**, 0.001 s unittest time; supervised 0.402 s; exit 0 |
| `direct`, after thread cap | Existing Python `-B direct-diagnostic.py` | Exit 0; 1.516 s supervised; engine 1.014 s |
| `native`, final run | Existing Node `--max-old-space-size=192 linux-harness.mjs` | **7 passed**, exit 0; 10.751 s supervised |

No standard application test command that could start a backend, open a localhost HTTP mock or create/drop a database was run on Hostinger. Earlier Windows full-suite/API/browser results were not rerun or counted as Linux evidence.

## Native acceptance evidence

| Check | Actual final evidence |
|---|---|
| Authentication and handshake | Real Python hello; wrong test token returned 401; correct random token returned matching pong. EOF ended that standalone worker with exit 0 and removed its scratch. Separate real Node-manager readiness required the authenticated ping/pong handshake. Raw check: 254 ms. |
| Image-only scanned PDF | Synthetic 1-page PDF, 1,800,000 original pixels, 49,051 bytes. pdfplumber confirmed an empty text layer and one image before extraction. Real Tesseract recognized `Quantity: 25`, `Unit Price: 120.01`, `Total Amount: 3000.25`. Values were asserted as exact substrings of returned OCR evidence. |
| Structured decimal totals | Separate synthetic native ledger returned exact strings: debit `100.01`, credit `25.00`, net `75.01`. No floating-point coercion or database posting was involved. |
| Persistence and manual review | Scan and ledger ran through the same Python PID/generation. Both returned `manual_review_required: true`, `auto_post_allowed: false`. Session directory mode was 0700, and it was empty after jobs. Combined normal case: 1,211 ms. |
| Timeout with real descendant | Test-only Tesseract observer spawned the real executable, recorded its PID/group, then SIGSTOPped only that child. Harness positively observed state `T` in the worker's own process group before awaiting its injected 2,500 ms deadline. Received 504, old worker/wrapper/Tesseract PIDs disappeared, old scratch disappeared, fresh generation became ready and a real scan succeeded. Case: 4,097 ms. Production's 180-second deadline was not changed. |
| Worker crash with real descendant | After the same positive owned-child observation, harness SIGKILLed only the disposable Python worker. Received 503; entire owned tree and scratch disappeared; automatic fresh-generation restart and extraction passed. Case: 2,047 ms. |
| In-flight stdin EOF | `stop()` closed the real worker's stdin while the observed owned Tesseract was stopped. Pending request rejected 503; Python/wrapper/Tesseract PIDs and scratch disappeared. A separately created replacement worker successfully extracted a scan. Case: 1,852 ms. No automatic restart was expected after explicit stop. |
| Actual Node parent death | A separate disposable Node parent owned its Python worker. After positive Tesseract observation, the harness SIGKILLed that parent. Python received pipe EOF; Python, observer and Tesseract PIDs disappeared, and Python removed its scratch without a surviving Node manager. Case: 835 ms. |
| No HTTP/localhost dependency | Final native Node harness denied `net.connect`, `net.createConnection`, `Socket.connect` and server `listen`, and counted zero calls. Staged Python `sitecustomize` installed an audit hook rejecting connect/bind/getaddrinfo; guard-load records were present and zero blocked operations occurred. Actual scan and all lifecycle cases passed under these guards. No HTTP listener/service was started. This is component-level evidence, not a claim of OS-wide syscall sandboxing for every native library. |

The deliberately simple unruled scanned document was correctly returned as layout **`unknown`**, with recognized text and manual-extraction issues. It did **not** become a structured purchase-order line-item result. Structured decimal assertions came from the separate synthetic ledger. These tests prove transport, actual scanned recognition/evidence preservation and review controls; they do not claim every supplier PO layout is supported or that this simple scan produced ready-to-save bill rows.

The 19 permanent Node tests additionally exercised fragmented/coalesced frames, invalid bounds/UTF-8, exact large financial strings, full 25 MiB synthetic payload transmission, oversized-input rejection, busy handling, wrong IDs/generations, malformed/stdout-contaminated output, result limits, unsafe flags, token faults, crash/EOF/truncation, restart, redacted diagnostics, startup failure, process-tree termination and repeated stop/duplicate replies. Python tests exercised framing/truncation, bounds before payload allocation and bounded serialization with preserved decimal strings.

## Resource limits and observed cleanup

Tests ran sequentially, with only one real OCR worker at a time. Supervisor applied nice +15, 30-second per-process CPU limit, 1,536 MiB address-space limit, 16 MiB per-file size limit and 128 open-file limit. Node heap was capped at 192 MiB. Threads were limited through `OPENBLAS_NUM_THREADS=1`, `OMP_NUM_THREADS=1`, `OMP_THREAD_LIMIT=1` and, for successful native runs, **`OPENCV_FOR_THREADS_NUM=1`**. Direct diagnostic asserted `cv2.getNumThreads() == 1`.

The supervisor sampled only its own descendant PIDs at 50 ms intervals and tracked PID start times to avoid signaling reused identities. It would stop the run above 512 MiB aggregate sampled RSS or its wall deadline (45 s protocol, 100 s native, 30 s other selections). It did not scan or signal production processes.

| Run | Peak sampled child-tree RSS | Peak active child processes | Guard abort / active leftovers |
|---|---:|---:|---|
| Fixture generation | 55,880 KiB | 1 | None / none |
| Permanent Node IPC suite | 252,488 KiB | 4 | None / none |
| Direct native scan, capped | 312,620 KiB | 2 | None / none |
| Final native acceptance | **374,216 KiB (~365.45 MiB)** | 4 | None / none |
| Python protocol suite | 18,556 KiB | 1 | None / none |

These sampled values exclude the lightweight Python supervisor itself and are not a kernel-enforced shared cgroup memory guarantee. Kernel address-space/CPU/file limits and Node heap limits provided additional bounds. Brief peaks between samples and performance of other account workloads were not independently measured. No claim of zero production performance impact is made; jobs were small, short, low-priority and bounded, and no resource stop threshold fired.

Native final summary reported empty scratch. Independent final audit found both `scratch/` and `tmp/` empty and **all 28 recorded native test PIDs absent**, including those from the earlier monitor-interrupted run. No live or zombie test descendants remained among those IDs. Directory cleanup after evidence collection is recorded below.

## Failures investigated; no application fixes made

1. **Native harness initialization, three attempts:** Node's lazy HTTP/Undici initialization attempted WebAssembly memory reservation under the 1,536 MiB test address-space limit and exited before tests/OCR. Changing how `fetch` was guarded was insufficient. The final harness removed eager high-level HTTP/global instrumentation and instead guarded underlying Node socket connect/listen operations, while preserving Python socket auditing. Limits were not increased, and the same no-network assertion remained. Actual compiled transport imports no HTTP client. Failed logs are retained as `native-initial.log`, `native-second.log` and `native-third.log`.
2. **Native scan / direct-engine failure:** once the harness initialized, authentication passed but scanned extraction returned a safe 503. Direct unchanged-engine execution reproduced OpenCV thread-creation errors (`WorkerThread ... Can't spawn new thread: res = 11`) and `cv2.error ... Insufficient memory ... Failed to allocate 35001288 bytes`. OpenCV was attempting a host-sized pool, beyond the OMP/OpenBLAS controls. Adding the OpenCV-specific one-thread environment cap tightened resource usage; direct extraction and the native checks then passed without changing source or assertions. Initial direct failure is retained in `direct-initial.log`; the transport failure is in `native-fourth.log`.
3. **Monitor race:** a subsequent functional run completed all seven native checks, but the supervisor raised `ProcessLookupError: [Errno 3] No such process` while reading an exiting owned child's `/proc` entry. That run was **not** accepted as a complete bounded pass. The monitor now treats both ENOENT and ESRCH as normal disappearance. Cleanup checks were strengthened to require PID absence, rather than accepting zombie state as final. The complete rerun passed with the recorded resource summary. Earlier functional output is retained in `native-monitor-race.log`.

No permanent test assertion was weakened, no production timeout increased, no extraction code modified and no failed run was silently relabeled as passing.

## Preservation, evidence and cleanup

Evidence is retained locally under `artifacts/ocr-linux-validation/`, including the initial/final manifests, test-only harness source, failed-run logs and downloaded remote evidence. The remote evidence includes final TAP/unittest/native logs, synthetic PDFs/results, resource `runs.jsonl` and `final-audit.json`. These artifacts are **not** a deployment package and must not be shipped with the application.

Actual staged implementation hashes matched the readiness assessment throughout:

| File | SHA-256 |
|---|---|
| `stdio_worker.py` | `486417d8c4afe74e2417489c8066b9627549fe9c10798fa3f1242ecfd97a2d4a` |
| `ocr-ipc.service.js` | `42acd7e3eb2473b23629215ad30b1caba148edf89384fa959a2eae5446a62e06` |
| `ocr-ipc-protocol.js` | `a4e81d613b4ac50a7cb1f92c0cf5a55e12b04803cffea40d76e75d0ba8c4bd97` |

Read-only final hashes of the deployed adapter, extraction engine and original HTTP entries matched the preceding readiness evidence. The deployed release still lacked `stdio_worker.py`; this test did not install it. Production configuration was neither loaded nor hashed during this task. No production database query, application backend launch, business-data access, Hostinger setting mutation, deployment/restart, package installation or service/task activation occurred. Only positively identified test processes/groups were signaled. A stray read-only diagnostic SSH command was terminated locally after a quoting error left it waiting; it made no production change.

Remote temporary directory cleanup **completed** after downloading evidence and verifying every final staged source hash. The cleanup script required the exact resolved root `/home/u963318110/uts-ocr-ipc-linux-8qmeo83r`, owner UID match, mode 0700, no symlinks, empty scratch/temp directories and absence of every recorded test PID before deleting only that root. It confirmed the directory was gone. Confirmation is saved in `artifacts/ocr-linux-validation/cleanup-confirmation.json`. No production or shared-runtime directory was removed.

## Remaining risks and next-stage recommendation

**GO: prepare a reviewed deployment/rollback package and matching managed staging validation.** Carry forward the absolute Python/Tesseract paths, current thread limits and the newly demonstrated need for `OPENCV_FOR_THREADS_NUM=1`. This assessment does not authorize adding it to production now. Any future deployment should validate the effective OpenCV thread count in its managed runtime.

Before production activation:

- Verify managed/Passenger UID, temp directory access, child/session behavior, process count, memory/CPU quota and actual reverse-proxy upload/request limits. SSH component acceptance does not prove these properties or whole-website request handling.
- Preserve the deployed `server/hostinger.cjs` private-environment adapter. Prepare a minimal complete package with the new compiled modules/Python entry and a verified previous-release rollback artifact. Do not deploy the old ZIP or broad dirty working tree.
- Confirm recovery readiness, private-file durability and current migration state through separately authorized procedures. No schema change belongs to this OCR transport release; normal backend startup can still execute pre-existing migration logic.
- Run managed staging API/browser authorization, manual review, temporary retention and realistic synthetic supplier-layout acceptance with an isolated database. None of those database/API workflows was run on this host in this test.
- Keep one-worker/account resource multiplication in mind when Passenger starts multiple Node processes. No large multi-worker native OCR stress or maximum-size real scanned extraction was attempted against the live account. The 25 MiB test used the synthetic protocol peer.

**Final recommendation: GO for deployment preparation; production activation remains a separate NO-GO until these gates are satisfied.** Linux stdio lifecycle acceptance is now evidenced, with the explicit OpenCV resource-cap condition above.
