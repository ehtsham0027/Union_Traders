# Hostinger managed Node.js / OCR IPC compatibility

27 December 2026. Target: `firms.mzpospro.com`, account `u963318110`.

## Recommendation

**NO-GO for unconditional production stdio activation today. GO for the minimal clarification/validation route below, without provisioning another hosting account.**

Managed Node has demonstrably launched the existing Python child and received its startup output. A blanket statement that Python subprocess creation is technically blocked is therefore unsupported. However, official Python support on this product, persistent stdio operation under the manager, and safe handling of long requests remain unresolved. The existing 180-second OCR deadline needs reconciliation with the provider's shorter response window before general production acceptance.

No deployment, restart, settings change, website/database creation or OCR execution against production occurred. Only this report was created locally. No production environment, credentials or business documents were loaded for this investigation.

## Answers to the five questions

| Question | Finding |
|---|---|
| 1. Can managed Node spawn Python over stdio? | **Spawning and receiving Python stdout: observed in managed logs. Full binary stdin/stdout exchange and sustained availability: not yet observed in the managed app. Official support: not established.** |
| 2. Are restrictions only about standalone Python web services? | **No documented subprocess exception was found.** The Node limits page discusses services/workers; a separate support matrix describes Python support more broadly. Neither explicitly defines an exception for an attached Python child. Do not convert ambiguous wording into either permission or a universal syscall ban. |
| 3. Does the request limit prevent OCR? | **Not all OCR.** Short jobs can fit. The unchanged synchronous workflow is not reliable for jobs exceeding the upstream window: the browser can lose its response before the worker's own deadline. Manual-review/no-auto-post controls still protect against automatic financial posting. |
| 4. Can we make a tiny managed check without another account? | **Passive compatibility evidence was collected now. A new active check is not available under today's no-deploy/no-restart constraints through the inspected CLI.** A provider-supported managed execution facility, if supplied, or a later narrowly authorized diagnostic deployment can avoid a new account/DB. Another SSH component test would not answer the managed-context question. |
| 5. Simplest route to production? | Seek account-specific provider clarification, align the request budget through a separately reviewed minimal correction, then perform a bounded manager-context probe and controlled release acceptance with the verified backup/rollback. A full new staging installation is not inherently required to establish subprocess compatibility. |

## Official documentation: support versus technical ability

The [Hostinger Node limits page](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/) specifies a 120-second request ceiling and excludes persistent worker/service features. It discusses Python under extra services and notes that deployment/restart ends workers. This is relevant to lifecycle expectations, but it does not document a `child_process.spawn` allow/deny rule or define an attached-child exemption.

The [Hostinger language support matrix](https://www.hostinger.com/support/which-programming-languages-and-frameworks-are-supported-at-hostinger/) places supported Python workloads on VPS hosting, rather than Web/Cloud, explaining this in terms of installation/control requirements. That broader statement prevents us from asserting that the restriction applies only to Python web servers. It is a support-policy statement, not proof that a user-installed interpreter cannot execute: the account evidence below shows execution has occurred.

Node itself supports subprocess creation with standard streams; see [official Node 22 documentation](https://nodejs.org/download/release/v22.8.0/docs/api/all.html#child_process). That establishes the API's behavior, not Hostinger's product policy or long-term runtime guarantees.

**Conclusion:** technical possibility is evidenced; supported persistent stdio operation needs explicit account-specific clarification. No public statement found during targeted official-site searches expressly approves or prohibits this exact no-listener, parent-owned implementation. Hostinger support was not contacted or messaged in this task.

Suggested question for an operator to submit:

> For our Node 22 Express application on account u963318110, is a user-space Python executable allowed as a Node-owned child using stdin/stdout only, with no listening port or separate daemon? The child stays alive between OCR calls and exits when its parent closes its pipe. Does your support policy permit this, and how do managed idle shutdown, deployment, process groups, memory/process limits and the request ceiling affect it? Is there a supported temporary managed-context execution facility to test a bounded echo/ping child without deploying or restarting the website?

Do not send passwords, environment contents or business documents with that question.

## Fresh deployment and managed-runtime evidence

Read `HOSTINGER_OCR_MANAGED_STAGING_PLAN.md`, the release/package and Linux test reports, and the passing backup/restore report. Inspected the exact packaged release/rollback sources rather than assuming the broad local working tree represents production.

Read-only CLI results:

```text
hostinger hosting nodejs build-settings firms.mzpospro.com --no-input --format json
hostinger hosting nodejs build firms.mzpospro.com 01a2b681-109e-765a-a50f-db5e79e71763 --no-input --format json
hostinger hosting nodejs runtime-logs firms.mzpospro.com --period 1d --limit 2000 --no-input --format json
```

| Item | Observed result |
|---|---|
| Managed configuration | Node 22 / runtime node / Express / npm / entry `server/hostinger.cjs`; no build script or output directory; archive root. |
| Build state | UUID `01a2b681-109e-765a-a50f-db5e79e71763`, completed; created 07:57:21Z and updated 07:57:36Z on 27 December. |
| Log scope | `last_deployed_at` 07:57:36Z; `started_at` 07:57:38Z. Full requested window returned 1,410 parsed entries / 1,410 raw lines, all after that deployment. Logged timestamps span 07:57:38.061Z–09:22:28.924Z. |
| Existing HTTP-worker readiness | Five known readiness messages at 08:07:28.812Z, 08:28:53.968Z, 09:01:03.607Z, 09:16:31.267Z and 09:17:11.975Z. |
| Historical worker stop/retry messages | 86; first 07:57:38.440Z, last 08:08:40.385Z. Later readiness occurred after this interval. These are not evidence of a current continuous crash loop. |
| Node termination notifications | Eight matching SIGTERM shutdown messages in the historical window. Their cause was not established; do not attribute them to a provider policy kill. |
| Stdio readiness | Zero matching stdio readiness messages. |
| Visible process lookup | No currently visible Python process with cwd matching the deployed engine. This is a point-in-time/visibility result, not evidence of a global Python prohibition or an outage. |
| Stdio worker deployed? | No: `stdio_worker.py` absent from the current production release. |

Logs were parsed in memory and reduced to fixed known message classes/counts/timestamps. No raw logs, arbitrary Python stderr, credentials or document text were emitted or saved into this report. A first 500-entry sample showed only 30 retry messages; the complete 1,410-entry query above supersedes that incomplete count. The absence of a diagnostic string in logs does not prove that error never occurred.

Read-only SSH checked code hashes and narrow process metadata without reading process environments, running OCR or importing application startup. Deployed hashes:

| File | SHA-256 |
|---|---|
| `server/hostinger.cjs` | `87448fb460b6216cfdd255c3e8b6a5d327dd9648c6787266ced2bf0ed99d678b` |
| `server/dist/services/local-ocr.service.js` | `994239579561170500730fd8cc96b26f705e1ae5a5d6c86bce979dc47dfb4940` |
| `BuildTrack_OCR_V2_4_FINAL/managed.py` | `8f0029c7f307402537be6e0c0e857da55af321568281ed32767f87b2d4bf9434` |

The deployed local-service hash matches the rollback package. That source calls `spawn(python, ['-u','managed.py'])` with piped stdin/stdout/stderr. It logs readiness only after receiving/parsing Python's startup marker. The matched Python source emits that marker after Tesseract language checking and server startup. Therefore these are meaningful **managed Python spawn/output** observations, not merely SSH availability or a Node-only health check.

They do not prove binary request framing, successful Node-to-Python TCP access, sustained idle survival, process-group cleanup or a particular OCR request succeeded. The old child uses stdin for parent-EOF monitoring and HTTP for requests; it does not exercise the new binary stdin request path. The prior localhost refusal is not evidence that stdio is blocked, nor does it establish the provider's reason for that TCP failure.

## Request timeout and safety assessment

The candidate's actual path is synchronous:

| Source reference in `artifacts/releases/hostinger-ocr-ipc-20261227/release/` | Behavior |
|---|---|
| `server/src/routes/business.routes.ts:356` | Raw-PDF upload handler waits for `intakePdf` before sending the response. |
| `server/src/services/temporary-purchase-order.service.ts:59` | In-memory source enters Processing; waits for extraction; then returns Review Required or records an error. |
| `server/src/services/ocr-ipc.service.ts:139` | Default request deadline 180,000 ms. Failure rejects pending work and kills its owned POSIX process group; restart is scheduled after close. |
| `src/business.ts:60` | Browser upload timeout 195,000 ms. |
| `server/src/services/local-ocr.service.ts:38` | Production constructor does not supply a shorter `requestMs`. |

There is no cancellation link from the Express response disconnect to this pending IPC request in the inspected path. A proxy timeout should not be assumed to stop Python: processing may continue, the worker may stay busy, and a completed result may remain only in Node memory. The initial response can be lost before the browser receives the temporary source ID. Re-uploading identical bytes may recover a cached result in the same surviving Node process, but this is not durable job recovery across process replacement.

This is primarily an availability/result-delivery defect, not evidence of automatic financial corruption. The IPC receiver requires `manual_review_required=true` and `auto_post_allowed=false`; extraction alone does not create a bill/payment. Retention/business saving still requires the existing explicit reviewed save. Those controls do not make a lost response acceptable UX.

Earlier isolated native one-page recognition took about a second; short jobs are plausible. That does not bound the worst case of all accepted 25 MiB/30-page PDFs, upload time or resource contention. The provider limit does not stop all OCR, but the current longer backend/browser deadlines cannot guarantee a usable response for slow jobs.

**Minimal future correction:** a validated, host-appropriate OCR request budget (for example 90 seconds initially), leaving margin for upload/response/cleanup, plus tests for timeout and disconnected clients. Inspect the actual upstream timing semantics in the eventual controlled check. `requestMs` is a manager option today, not a supported environment setting; simply adding an invented timeout variable would do nothing. No timeout/code change was made here. Extending the browser timeout or Node server timeout cannot extend an upstream limit. No queue, database job system or new infrastructure is proposed merely to address short synchronous OCR.

## Small compatibility check without a separate hosting account

### What is already possible and was done

Read managed settings/logs and verify deployed code identity: this provides passive evidence without new websites, accounts, databases or application changes. It does not inject new code into the managed process. No public OCR/health request was made to wake the app or initiate OCR.

The inspected `hosting nodejs` CLI has build/settings/log/restart operations, but no documented execute-in-running-app command. SSH and cron executions use their own launch context. Reusing the same Node binary, UID, cwd or environment through SSH does not prove equivalent manager restrictions, lifecycle or reverse-proxy behavior. Do not use debugger attachment, environment scraping, signal injection or private Unix-socket tricks to evade today's constraints.

### Smallest useful active probe — proposed, not run

If Hostinger supplies a supported managed-context execution facility, request/run a reviewed bounded probe there after authorization. Otherwise a temporary narrowly scoped managed diagnostic deployment would be needed; this is a future change requiring deployment/restart permission, not an action allowed now.

Probe specification:

- Fixed audited Node/Python code, no application adapter/bootstrap, dotenv, DB client, credentials, production uploads or document extraction. Python standard library only, `-I -B -u`, absolute interpreter path, sanitized child environment, private working directory, no listener/network access.
- Fresh random nonce; send two tiny framed ping/echo exchanges to the same Python PID across a brief idle interval; verify exact bytes/request matching and stderr bounds. Total wall budget approximately 10 seconds, low output/memory bounds, one child only.
- Close stdin and verify owned child exit. A separate fault variant may terminate only that probe's recorded PID/group and verify cleanup. Never restart/kill the production Node parent or its existing OCR worker for this check.
- Return only pass/fail, elapsed time, Python/Node versions and cleanup status. No token/environment/path listing or arbitrary command/filename input. If exposed through a future managed route, it needs one-use authorization, a strict time limit and subsequent removal; not a general shell endpoint.
- Such an echo check proves only basic managed spawning/pipes. The actual OCR-worker hello/ping and synthetic scanned acceptance remain subsequent bounded gates; a 10-second pass does not prove indefinite persistence or idle/redeploy behavior.

A trusted fixed diagnostic can avoid *reading or exposing* production data under the same hosting account. It cannot claim an OS-enforced guarantee that same-UID code is incapable of reading production files. The stricter separate-account requirement in the previous staging plan addressed that stronger guarantee for a full alternate backend, not a universal prerequisite for every compatibility observation. A separate account is therefore optional for the narrow diagnostic; isolation and its limits must be described honestly.

## Simplest safe route to production, with minimal infrastructure

1. **Resolve support first.** Submit the precise no-listener child question above through the operator/provider support channel. Existing execution is useful evidence, not a substitute for a supported deployment commitment. No need to buy/provision a staging account to ask this question.
2. **Make only the necessary timeout correction after authorization.** Add/test a supported request budget below the upstream window and disconnect/error handling as needed. Preserve extraction, financial strings, manual review and selected existing API contracts. If code changes, regenerate the release/manifest and rerun relevant tests; do not keep claiming the original tested ZIP hash applies to modified code.
3. **Use the smallest manager-context probe.** Prefer provider-supported execution with no deployment. If unavailable, choose between an explicitly approved temporary minimal diagnostic deployment on the existing site during a controlled window or a separate disposable managed app on the same account. The latter protects production availability but still requires creation authorization; neither requires a separate hosting account just to test pipes. Both options are outside this read-only task. Do not overwrite an unrelated existing app.
4. **Then deploy the reviewed release in one controlled change window.** Recheck release drift, migration state, current recoverable SQL/private-file backup and complete code rollback. Preserve the production adapter, existing key/configuration and durable data. Apply `OCR_LOCAL_TRANSPORT=stdio` and `OPENCV_FOR_THREADS_NUM=1` only in that later authorized activation, retaining all OMP/OpenBLAS caps. No installer/reset or new migrations belong to the OCR release.
5. **Run explicitly authorized synthetic acceptance and roll back on failure.** Authenticated API/UI upload, exact evidence/values, manual-review/no-auto-post, worker bounds/cleanup and a few representative short documents. Avoid saving synthetic commercial records unless separately permitted. This later step necessarily executes OCR on the deployed app and is not authorized now. Code/config rollback does not require restoring the database or resetting business data.

If Hostinger confirms this Python design is unsupported, do not disguise it as a non-service to bypass policy. Retain current manual entry and assess supported hosting for the existing architecture; another same-product staging account would not solve a product limitation. No migration/provider purchase is required or recommended before that answer.

## Decision and outstanding evidence

| Gate | Status |
|---|---|
| Managed Python process creation/stdout observed | **PASS, limited historical observation.** |
| Existing runtime/adapter/code identity | **Verified read-only.** |
| Supported persistent Python stdio use | **Unconfirmed; public support matrix is unfavorable.** |
| Actual managed binary stdin/stdout IPC | **Not tested.** |
| Safe request budget for all accepted slow inputs | **Current candidate requires correction/verification.** |
| Production backup/isolated restore | **Previously PASS; refresh as appropriate before a future change.** |
| New account/full staging installation required now | **No.** |
| Production activation now | **NO-GO.** |

Only the report was written. No new runtime probe, OCR job, support message, deployment, restart, setting, database operation or infrastructure creation was performed. The next useful action is provider clarification, followed by a narrowly authorized compatibility/timeout validation—not mandatory construction of a separate staging estate.
