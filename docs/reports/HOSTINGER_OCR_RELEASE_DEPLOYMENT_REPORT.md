# Union Traders OCR IPC release deployment

27 December 2026. Production: **https://firms.mzpospro.com**.

## Outcome

**Verified release deployed successfully. Acceptance is conditional on the limitations below; stdio OCR activation remains NO-GO and was not attempted.**

Managed build **`01a2b721-6bfa-7a45-af9c-d833a6988fc2`** completed at **15:52:50 Pakistan time / 10:52:50 UTC**. The active `hbuilds/current` link resolves to that build. All **514 deployed release files** match the verified manifest. The existing adapter, private environment, application key, encrypted database connection and business data were preserved.

`OCR_LOCAL_TRANSPORT` remains **unset, default HTTP**. `OPENCV_FOR_THREADS_NUM` remains **absent**. No OCR request, synthetic transaction, manual migration, reinstallation, environment replacement or unrelated-application change was performed.

Health/API/static checks passed. The user confirmed **“Login and listed screens work”** after checking dashboard, Transactions, Bill/Invoice/DC views and Reports. Automated Chrome acceptance did not pass because of HTTP 403; generic request errors and forwarded-header warnings also require follow-up. No blanket clean-browser or error-free-runtime pass is claimed.

## Target and release identity

| Item | Verified value |
|---|---|
| Domain | `firms.mzpospro.com` |
| Hosting account / order | `u963318110` / `1007948022` |
| Previous completed build | `01a2b681-109e-765a-a50f-db5e79e71763` |
| Deployed completed build | `01a2b721-6bfa-7a45-af9c-d833a6988fc2` |
| Runtime settings | Node 22, runtime node, Express, npm, entry `server/hostinger.cjs`; archive root; no build script/output directory |
| Build created / completed | 15:52:30 / 15:52:50 PKT, 27 December |
| Active release | `/home/u963318110/domains/firms.mzpospro.com/hbuilds/versions/01a2b721-6bfa-7a45-af9c-d833a6988fc2/nodejs` |

Reviewed the three requested reports. The later passing backup/restore evidence supersedes the older package report's recovery blocker. The user's explicit authorization covers this code deployment while retaining default HTTP; it does not authorize the separate stdio activation held by the compatibility report.

| Local package, under `artifacts/releases/hostinger-ocr-ipc-20261227/` | Bytes / files | SHA-256 |
|---|---:|---|
| `Union_Traders_Hostinger_OCR_IPC_release_2026-12-27.zip` | 3,637,539 / 514 | `e6bf4216c428f1aee3a9ea50df549bc10692f720f1861df7418943e56f5a624f` |
| `Union_Traders_Hostinger_OCR_IPC_rollback_2026-12-27.zip` | 3,618,118 / 505 | `c0929f6ee37484866da0595e71a63fe69fe6b307fbc78c3100743c065cfa0a56` |

Both archives were reopened with CRC checking; every member length/hash matched its manifest. Neither package was rebuilt or altered. The original Hostinger adapter hash is still:

```text
87448fb460b6216cfdd255c3e8b6a5d327dd9648c6787266ced2bf0ed99d678b
```

## Pre-deployment stop gates

Completed at approximately **15:51:08 PKT**, before deployment:

| Gate | Result |
|---|---|
| Exact website/account | Matched through authenticated website metadata. |
| Current build/settings | Expected previous build completed; settings matched the reviewed adapter/Node configuration. |
| Production code drift | All 505 allowlisted baseline files matched; no unexpected files in the checked code/asset trees. No pre-existing stdio worker. |
| Schema/migrations | 55 InnoDB tables; all 15 packaged migration filenames applied, batch 1; zero pending; lock 0. |
| Recovery materials | Existing `SHA256SUMS` passed, private ZIP CRC passed, retained isolated restore evidence still PASS. |
| Required private files | Both matched the verified backup hashes; no unexpected upload/Studio directories appeared. |
| Database currentness | Read-only native dump was byte-for-byte identical to the verified backup, including schema and all 22 rows. |
| OCR selectors | Neither new setting present in private configuration or managed environment keys. |

The database comparison used the existing saved credentials privately, a temporary 0600 native-client options file inside a new 0700 private temporary directory, and a consistent dump captured in memory. Temporary files were removed. No application bootstrap/migration function was imported by the inspection helper. Metadata queries ran in a read-only transaction and rolled back.

Verified recovery directory:

```text
/home/u963318110/uts-backup-20261227T103015093Z-LkmVpX
```

Recovery artifacts remained intact:

| Artifact | SHA-256 |
|---|---|
| `database.sql` | `4066b74c8e6c7db47c5e8f296047dd6e2da58f072ceaffa679230bd940dfbca5` |
| `private-files.zip` | `ef51dc44b9d58d7115b86ea8a62e5fbe3594a35b53aca85a169249a8d1a710d1` |

No stop gate detected unexpected pre-deployment code, schema or required-private-file drift, so deployment proceeded.

## Supported upload and managed deployment

1. Generated a short-lived Hostinger upload grant for this exact account/domain. Authentication stayed in memory; no grant/header secrets were saved or displayed.
2. Uploaded only the verified release ZIP using the CLI-documented TUS create POST/PATCH mechanism, unique destination, overwrite disabled. Responses: **201 / 204**, final offset **3,637,539**.
3. Read the uploaded file over SSH and verified its byte count and SHA-256 before starting a build.
4. Invoked the supported managed build with explicit backend settings and polled it to completion. No manual copying over live code or environment replacement was used.

Uploaded archive path relative to website storage:

```text
uts-ocr-ipc-release-1798368704001-654d8de4a89ed3a7.zip
```

Command executed:

```text
hostinger hosting nodejs start-build firms.mzpospro.com --username u963318110 --node-version 22 --runtime node --app-type express --package-manager npm --entry-file server/hostinger.cjs --source-type archive --source-options @artifacts/hostinger-ocr-release-deployment/source-options-release.json --no-input --format json
```

`source-options-release.json` contains only the uploaded relative path and a deployment message stating that HTTP remains default and private configuration/schema are unchanged. No `ocr:setup`, broad source rebuild, manual migration or second deployment/restart command was run. Hostinger's normal managed application start was part of the authorized deployment.

Build logs contained dependency installation activity, no detected fatal npm error and no detected explicit migration command. Actual schema/history comparisons below provide stronger preservation evidence than this bounded log scan alone.

## Preservation after deployment

At **15:53:14 PKT**, before the user's login acceptance, all 514 files matched the release manifest and a fresh native database dump still matched the backup exactly. No startup schema/data change was observed.

At **15:57:42 PKT**, after the user checked the application:

- All 514 deployed file hashes still matched; no unexpected checked code files.
- Normalized schema hash and **all 53 table row hashes outside sessions/audit** matched the captured backup. This includes users, installation metadata, migration history, all commercial/financial tables and their exact decimal/string content.
- Only `uts_sessions` and `uts_audit_events` differed, consistent with the user's login/logout acceptance. Audit events increased from 2 to 4, adding one `auth.login_succeeded` and one `auth.logout`; one current session remained. These are expected authentication side effects, not business-data changes made by the deployment or automated read-only checks.
- All 15 migration rows remained unchanged, none pending, lock 0, 55 InnoDB tables.
- Private environment and encrypted connection file still matched the pre-existing backup bytes. Thus the existing key/connection configuration was preserved without rewriting or exposing either.
- No retained uploads/Studio/PDF directories or records appeared. No OCR extraction/attempt, transaction, receipt or other business record was created.

The final whole-dump hash differs because of those expected authentication events/session bytes; it is **not** represented as a byte-identical whole database after user login. The final in-memory dump hash was `6d592d97719efaa0c49a311adca99d1f51dafb23d0514bc3328182f9902d1523`; no additional SQL backup was written over the verified recovery point.

Managed environment key set remained unchanged: the existing masked `DATABASE_URL` key only. Its value was neither fetched nor replaced. The authoritative application connection continues to use its unchanged encrypted private file. Neither `OCR_LOCAL_TRANSPORT` nor `OPENCV_FOR_THREADS_NUM` is configured through managed keys; both also remain absent from the private file. Effective transport is HTTP by the released schema default and observed HTTP-worker startup messages.

## Acceptance results

| Check | Result / scope |
|---|---|
| Managed build completion/active link | PASS; completed build and active current link both identify the deployed UUID. |
| `/api/v1/health` | PASS, repeated HTTP 200, `status=ok`, `installed=true`. Final health was checked separately and recorded in `final-health.json`. |
| `/api/v1/installation/status` | PASS, installed true. No installer/reset action performed. |
| `/api/v1/auth/status` | PASS, administrator setup already complete. Also passed with the actual HTTPS Origin and JSON content-type used for a browser-equivalent status request. |
| Anonymous `/auth/me`, bill listing, PDF route, financial-report route | PASS: HTTP 401, no authenticated data exposed. The invalid placeholder PDF ID was not a document render test. |
| Served root HTML | PASS: HTTP 200 and exact release bytes. |
| Main JS/CSS/favicon | PASS: HTTP 200, exact release hashes. |
| PDF.js worker and standard-font sample | PASS: HTTP 200, exact release hashes. |
| Login/authenticated navigation | **USER-VERIFIED PASS**: user confirmed login, dashboard, Transactions, Bill/Invoice/DC views and Reports work. No password supplied to the agent. |
| Existing records | PASS for preservation: all rows outside sessions/audit retained exactly. This installation currently has no firms, customers, bills, transactions or receipts to open as populated examples; existing user/setup remain available. |
| Actual commercial PDF download/render | NOT EXERCISED: no existing commercial documents. No synthetic transaction/preview/storage mutation was used to manufacture a pass. Rendering code/assets remain identical to the reviewed baseline. |
| Automated Chrome UI acceptance | **NOT PASSED**: later automated root navigations returned HTTP 403, while direct HTTPS requests and the user's authenticated browser worked. See diagnostics below. |
| OCR processing | NOT RUN; explicitly outside this code-only authorization. Neither working HTTP extraction nor managed stdio extraction is claimed. |

Automated HTTP checks used no login submission, production cookie extraction, record mutation or upload. Browser automation used a fresh local Chrome context, not the user's browser profile/session. Authenticated acceptance was performed by the user through the normal UI.

## Runtime findings and limitations

Final inspected log window: deployment completion through approximately **15:59:07 PKT**. Eleven new-deployment entries were returned. Raw logs were reduced to known messages/codes/timestamps; no arbitrary document text or private configuration was copied to evidence.

| Finding | Evidence / interpretation |
|---|---|
| API start / old HTTP OCR readiness | Two listening messages and two HTTP-worker-ready messages; zero stdio-ready messages. Two start sequences were observed; this alone does not distinguish manager warmup/instances from process replacement. |
| Fatal startup/OCR start failure | Zero matching startup-failed, could-not-start, startup-timeout or Traceback messages. |
| Retry/shutdown loop | Zero worker-stop/retry messages and zero SIGTERM/SIGINT shutdown messages in the inspected new-build window. No loop observed; this is a short observation window, not a long-term lifecycle guarantee. |
| Generic request errors | Four `API request failed` messages with class `Error`: UTC 10:52:52.669, 10:52:52.674, 10:54:50.957 and 10:54:50.959. Two were immediately after startup; two occurred during browser testing. The existing logger omits route/stack/cause, so their root cause is **unresolved**. No later matching generic errors appeared in the final sample. |
| Forwarded-header/rate-limit diagnostic | Two `ValidationError` entries with **`ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`**, UTC 10:53:48.531 and 10:55:17.623. The unchanged application lacks an explicit trusted-proxy configuration while its rate limiter sees the proxy header. This can affect client-IP attribution/rate limiting and needs separately scoped review. Do not solve it by blindly trusting arbitrary proxy headers. |
| Automated browser HTTP 403 | A diagnostic fresh Chrome navigation and the corrected final acceptance run received root HTTP 403. Direct Node HTTPS requests returned 200, including an actual-Origin status check; the user confirmed login/navigation. Source of the browser-specific response is not established; no WAF/proxy setting was weakened or bypassed. |

The first browser harness also checked the sign-in label before correctly accounting for the account-status/loading state. Its assertion failed and is not a browser pass. The selector/readiness check was corrected against the unchanged Login source; the final run still recorded HTTP 403 as **NOT_PASSED**, not success. Direct HTTP/asset results were saved independently of that browser outcome.

These findings limit acceptance. The release build itself completed, active bytes/private data checks passed, direct health remained good and the user reported the authenticated screens working. No confirmed new startup/schema/business-data failure required rollback. Existing application code/configuration was not expanded to fix the rate-limit warning or improve logging under this release-only scope. If users encounter actual login/document errors or an increasing error rate, use the code rollback below while preserving the evidence.

## Rollback readiness

**Verified and available; not invoked.** The separate complete rollback ZIP and manifest remain local at the package path above, with CRC/member/hash verification passed. The production SQL/ZIP recovery materials remain intact and separately restore-verified. Code rollback does not entail resetting the database or restoring old authentication/business rows.

If required:

1. Use `upload-package.mjs rollback` for the verified rollback ZIP through the same supported upload mechanism; keep grants private and verify server-side SHA-256 before use.
2. Deploy it to this same explicit account/domain with the same Node 22/Express/npm/adapter settings, using the generated `source-options-rollback.json`.
3. Poll the returned build and repeat health/install/login/data/private-file checks. Retain HTTP default and existing private files; do not restore an old database merely for an OCR code rollback.

The original `source-options-release.json` must not be reused as rollback input. No rollback ZIP was deployed, no database restore was performed and no private file was replaced.

## Evidence and commands

Local operational evidence is under `artifacts/hostinger-ocr-release-deployment/`:

- `preflight-result.json`, `package-verification.json`.
- `upload-release.json`, `upload-server-verification.json`, `source-options-release.json`.
- `start-build.json`, `build-state.json`, `final-build-settings.json`, `active-paths.json`.
- `postflight-result.json`, `final-preservation-result.json`.
- `managed-environment-before.json`, `managed-environment-after.json`.
- `build-log-summary.json`, `runtime-logs-first-summary.json`, `runtime-logs-final-summary.json`.
- `read-only-acceptance.json`, `final-health.json` and an unauthenticated browser diagnostic screenshot.

One-off local helpers: `remote-preflight.mjs`, `remote-postflight.mjs`, `remote-final-preservation.mjs`, `upload-package.mjs`, `read-only-acceptance.mjs`. Remote inspection helpers were streamed over known-host-verified SSH to installed Node/Python; no helper was installed into application code. The upload and browser helpers ran locally. Package manifests were supplied as non-secret inspection data. No production secrets or raw business rows were saved locally.

Commands/checks actually executed included package CRC/member/SHA validation, explicit-domain CLI metadata/log/build calls, server-side uploaded ZIP hashing, supported TUS upload, one managed release build, native read-only DB comparisons, private-file checksum verification, HTTPS GET checks and the disclosed browser attempts. No full server suite or OCR acceptance suite was run as part of this deployment; the task deployed the previously verified immutable package rather than changing application source.

## OCR activation decision

**NO-GO.** Activation was neither authorized nor attempted. The code is installed, but the following remain open:

- Account-specific supported persistent Python stdio behavior and actual managed binary IPC acceptance.
- Current 180-second OCR deadline versus the documented 120-second managed request limit.
- Future application of the required OpenCV one-thread cap together with the existing OMP/OpenBLAS controls, after separate authorization.
- Synthetic managed OCR/manual-review/lifecycle/resource validation and the runtime/browser diagnostic follow-up above.

The prior HTTP OCR localhost issue is not fixed or retested by this default-HTTP deployment. Preserve manual-entry functionality and do not interpret HTTP-worker readiness as successful extraction. Stop here: no stdio activation, configuration correction or additional phase was undertaken.
