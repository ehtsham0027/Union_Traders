# Phase 4 targeted correction report

Date: 27 December 2026, Asia/Karachi.

## Scope

Corrected D1–D3 and the explicit Windows ACL weakness, and investigated the commercial PDF regression. Read the implementation report, independent closure verification and recovery runbook; reproduced the backup defects against the actual pre-correction source before modifying application code. The database-only architecture, archive format, financial formulas, commercial rendering, configuration, migrations and task generator remain unchanged. No production activation or subsequent phase was performed.

## Corrections and before-fix evidence

| Finding | Reproduction before correction | Root cause and correction |
|---|---|---|
| D1 — incorrect source-schema references, HIGH | An isolated restored `qualified_total()` procedure returned **300.00**, reading the changed source table, while the target table itself totaled **100.00**. Restore had reported success. | The relocation routine recognized only backtick-quoted qualifiers. Replaced it with a lexical scan of identifiers, strings, ordinary comments and executable MariaDB/MySQL comments. Both quoted and unquoted source qualifiers relocate; ordinary comments and string values remain untouched. Quote style is preserved for round-trip dump proofs. Unsupported dynamic SQL, incompatible quote/escape modes, malformed tokens and schema-selection/creation statements fail before import. |
| D2 — corrupt scheduled backup skipped, MEDIUM | A scheduled archive was corrupted and verification failed; retry still returned `{skipped:true}` with no additional job. | Slot idempotency trusted successful job metadata. It now reopens and fully authenticates each candidate under the existing exclusive runner lock. Only an available, authenticated package skips capture. Invalid/missing/key-unavailable packages retain verification evidence and lead to a separately journaled attempt. Healthy duplicate and overlap protection remain. |
| D3 — corruption marked healthy, HIGH | Corruption between publication and retention verification persisted as `succeeded` / `passed`, with `verifiedAt` present, and appeared as last success. The previous expired good archive remained present. | Retention's catch saved a stale successful job over the verification failure. Publication now remains `running` until published bytes authenticate. Integrity failure bypasses retention cleanup, reloads its persisted failure, clears verification time, persists `failed` and emits failure events. Retention cleanup has a separate error path and reloads journal metadata before saving. Last success and retention require positive verification. Success events follow verification/cleanup. |
| Explicit ACL weakness | A synthetic file with an explicit Everyone read ACE retained that ACE after the former hardener ran. | Disabling inheritance and replacing two named grants did not remove other explicit trustees. The hardener now installs a fresh protected DACL containing only the executing service identity and SYSTEM, with the appropriate directory inheritance flags; rereads and validates all rules; rejects reparse points; and fails closed on any enforcement/confirmation error. Backup destination, journal and staging directories use the helper. |

Implementation references: [backup state/scheduling/retention](../../server/src/services/database-backup.service.ts), [SQL relocation](../../server/src/services/database-backup.service.ts#L205), [ACL enforcement](../../server/src/services/database-backup-key.service.ts#L24), [UI status refresh and cleanup disclosure](../../src/pages/DatabaseBackups.tsx).

The existing ZIP/GCM implementation and native command execution were reused. No cryptographic algorithm, format, database grant, schema migration, scheduling policy or accounting calculation was changed.

## Permanent regressions

Added [database-backup-corrections.test.ts](../../server/tests/database-backup-corrections.test.ts):

- Lexical relocation preserves quoted values, escaped/doubled quotes and ordinary comments, including financial text that resembles schema references. Executable comment SQL relocates. Unsupported dynamic SQL/modes and malformed input reject safely.
- Healthy scheduled slot reauthentication and skip; corruption and missing archive produce new successful jobs; unavailable key produces a new failed attempt; restoring the synthetic key permits reauthentication. Earlier failed history remains.
- Post-publication corruption persists as failed with no verification timestamp, is excluded from last success, emits integrity/operation failure without success, and preserves the expired prior good archive. A **new Node process** reloads the same journal and confirms failure survives restart.
- Storage-induced retention cleanup failure leaves a genuinely authenticated replacement successful and separately records cleanup failure.
- Native dynamic-SQL object restoration fails before the first target table is imported.
- Native unquoted `SUM(amount)` procedure, quoted view/event and unquoted trigger relocate. Changing the source total to 300.00 leaves the target procedure at 100.00. After **dropping the generated source database**, the restored procedure and view still work; the trigger updates the target total to 101.00. Event definition references the target. Stored source-looking financial text remains exact.
- Windows file and directory ACL tests explicitly grant Everyone read first, then verify its removal, SYSTEM retention, the two intended trustees, idempotence and fail-closed missing-path handling. Only synthetic temporary files and keys are used.

Extended [backup browser acceptance](../../tests/database-backups-ui.mts) with a real generated archive corruption/verify/repair journey and API/journal/audit/UI consistency assertions. Added permanent failure-response and artifact diagnostics to [business integration PDF assertions](../../server/tests/business.test.ts#L356); the HTTP 200 and PDF-content assertions remain mandatory.

## PDF investigation

Normal isolated execution returned **HTTP 200**, combined request **5,764 ms**, with the entire business test passing. A controlled external preload then started **16 CPU-bound workers on 8 available processors** only for the combined Bill/Invoice/DC request. It left application source and renderer budgets unchanged and terminated the load workers afterward.

The request reproduced **HTTP 422 after 20,633 ms**. Actual response:

```json
{"error":{"code":"UNPROCESSABLE_DOCUMENT","message":"PDF rendering exceeded its time budget. Simplify the layout or document.","fields":{}}}
```

The renderer worker produced no successful result and was terminated at **20,189 ms**; the corresponding persisted artifact had `state=failed`, `attempt_count=1`, `error_code=RENDER_FAILED`, `engine_version=legacy-pdfkit-v1`. Successful unloaded workers completed in approximately 1.9–2.2 seconds. Worker exit code 1 also occurs after the runner's normal explicit termination and alone is not evidence of a crash.

This independently demonstrates the reported failure mode from **resource contention exhausting the existing 20-second worker budget**. The original verification did not retain its error body, so its precise historical cause cannot be proved retrospectively. No independent layout/content regression was confirmed. In the subsequent full suite without competing verification jobs, the same combined request returned **HTTP 200 in 6,128 ms**. No timeout, assertion, worker limit or commercial rendering code was weakened or changed. There is no confirmed separate application defect requiring an out-of-scope fix.

External evidence includes `before-probes.log`, `independent-probes.json`, `before-acl.log`, `pdf-alone.log`, `pdf-load.mjs`, `pdf-load-16.log` and `full-server.log`. The load-induced test failure is intentional diagnostic evidence, not a successful regression-suite result. An initial external-preload invocation failed before test execution because Windows `--import` requires a file URL; the corrected invocation used that URL.

## Changed files

Existing files changed for this task:

1. `server/src/services/database-backup.service.ts` — SQL relocation, slot reauthentication, integrity/retention state and protected journal directory.
2. `server/src/services/database-backup-key.service.ts` — replacement DACL and enforcement confirmation.
3. `src/pages/DatabaseBackups.tsx` — refresh after failed operations and display separate retention errors using existing UI elements.
4. `server/tests/business.test.ts` — retain actual combined-PDF response/artifact diagnostics.
5. `tests/database-backups-ui.mts` — permanent corruption/status/audit browser regression.

New files: `server/tests/database-backup-corrections.test.ts` and this report. No dependency, migration, environment, native-tool, scheduled-task or commercial-renderer change.

## Executed validation

Tests used an external execution copy with shared dependency junctions and isolated generated databases/private directories. Server commands below ran from that copy's `server` directory; browser/typecheck/build commands ran from its project root. The complete suite ran **without any competing verification, browser, stress or build job**. Its own test-file concurrency was two.

| Executed command/check | Actual result |
|---|---|
| `node --import tsx <evidence>/independent-probes.mts <evidence>` against the pre-correction copy | Exit 0: **D1–D3 reproduced**, including the false-healthy state and corrupt scheduled skip. Exit 0 means the old defects were asserted, not requirements passed. |
| `node --import tsx <evidence>/acl-probe.mts <evidence>` before correction | Exit 0: explicit Everyone read ACE survived the old helper. |
| `node --import tsx --test tests/database-backup-corrections.test.ts tests/database-backups.test.ts` | **15 passed, 0 failed, 0 skipped**, exit 0; **97,607.5585 ms** at the intermediate coverage stage. |
| `node --import tsx --test tests/database-backup-corrections.test.ts` after adding native fail-closed and new-process coverage | **8 passed, 0 failed, 0 skipped**, exit 0; **44,216.1975 ms**. Final corrected source and these cases also passed in the complete suite. |
| `node --import tsx --test tests/business.test.ts` without load | **1 passed, 0 failed**, exit 0; **59,008.2163 ms**. Combined request HTTP 200 / 5,764 ms. |
| `node --import tsx --import <file-URL-to-evidence/pdf-load.mjs> --test tests/business.test.ts` | Deliberate load probe: **1 failed**, exit 1; **74,277.6886 ms**. Captured HTTP 422 / time-budget error / `RENDER_FAILED`; load workers terminated. This is not counted as a passing test. |
| `node --import tsx --test --test-concurrency=2 tests/*.test.ts` | **242 passed, 0 failed, 0 skipped, 0 cancelled**, exit 0; **753,801.0333 ms**. Combined commercial request HTTP 200 / 6,128 ms. |
| Finance/payment/report/authorization/migration/concurrency/reconciliation regressions | **PASS in the complete suite**: Phase 1 finance and corrections; Phase 2 payments and corrections; Phase 3 reports and PDF layout; authorization; canonical document preservation; existing legacy recovery and all remaining server tests. |
| `node --import tsx tests/database-backups-ui.mts` | **PASS**, exit 0: Super Admin encrypted backup/download/restore, corruption/status/audit/repair assertions, restricted UI/direct API denial, no browser JavaScript errors. |
| `node --import tsx tests/ui-acceptance.mts` | **PASS**, exit 0: real-API transactions, OCR, editor, linked documents, quotations, PDFs, Studio, responsive layout, finance, permissions and recovery. |
| `node --import tsx tests/phase1-restricted-ui.mts` | **PASS**, exit 0: retained PO protection and least-privilege taxed-bill workflow with Settings/Studio denied. |
| `node --import tsx tests/phase3-ui-acceptance.mts` | **PASS**, exit 0: five reports, current/date semantics, portrait PDF/native XLSX, old outstanding bills, dishonour, mobile, firm exports and global observer isolation. |
| `npm run typecheck` | Initial and final runs **PASS**, exit 0. |
| `npm run build` | **PASS**, exit 0; existing Vite >500 kB chunk advisory. No assertion/limit was altered to suppress it. |
| Read-only active DB/private-file inspection; source hashes; task export; production path existence | Executed before and after. Results below. |

The first ACL implementation attempt failed its focused run (**1 passed / 6 failed**) because PowerShell `Set-Acl` attempted a security operation requiring `SeSecurityPrivilege`. It was replaced with a fresh DACL applied through the file/directory object's access-control API, modifying only discretionary access. The corrected Windows tests pass without introducing an elevation requirement. The intermediate corrected run had **7 passed / 0 failed**, before the final eighth test was added. Expected negative-API stderr is retained in logs; passing claims use actual assertions and process exit codes.

Evidence directory: `C:\Users\hp\AppData\Local\Temp\uts-phase4-correction-37da50fbe322466eb74b9d935b16c6be`. Logs and matching `.exit` files retain each executed result, including the intentionally failing load probe and superseded diagnostic attempts. Browser screenshots remain in the execution copy's `artifacts/phase4-backups`, including the integrity-failure view.

## Preservation evidence

- Independent read-only consistent-snapshot SQL inspections, followed by rollback, show **55 active tables before and after, with every row count/content hash identical**. Migration names/batches are identical. No raw active customer rows were written to evidence.
- **All 24 private/configuration files match byte-for-byte**, including active `.env`, encrypted connection configuration, uploads, Studio assets and existing encrypted legacy backups. Production keys/configuration were not provisioned, rotated or rewritten.
- The source baseline contains **1,137 original files**. **1,132 remain byte-identical**, exactly the five authorized existing files listed above changed, and **zero are missing**. The only additions are the permanent correction test and this report. Existing uncommitted work was preserved. All six changed/new executable source and test files match the tested execution copy exactly.
- The configured production DPAPI backup-key file and database-backup destination were **absent before and after**. No production backup, reset, restore, master-data edit, migration or application startup occurred.
- **204 readable Windows task definitions before and after; zero added or removed; zero Union/database-backup tasks before and after.** One Windows task changed: `\Microsoft\Windows\Flighting\OneSettings\RefreshCache`, whose time-trigger boundary moved from `2026-12-27T10:53:48+05:00` to `2026-12-27T11:16:41+05:00`; its four-hour repetition remained. No executed command registered/updated/deleted a task. The external cause of this Windows-maintenance-family change was not established, so whole-OS task byte preservation is **not** claimed. No unrelated task was reverted.

Evidence: `active-before.json`, `active-after.json`, `source-before.json`, `preservation.json`, `tasks-before.json`, `tasks-after.json`, `production-before.json` and `production-after.json`. Destructive SQL, archive corruption, interruption and ACL fixtures stayed in generated schemas/temporary paths; generated builds and commercial test artifacts stayed outside the original repository.

## Remaining limits and activation

- Dynamic SQL and incompatible SQL quote/escape modes are deliberately rejected before import because lexical relocation cannot safely reconstruct executable strings. The backup still captures these objects; an operator must resolve compatibility before relying on their restore. Ordinary stored strings/comments are preserved, never rewritten as a workaround.
- The demonstrated PDF timeout remains a deliberate resource bound under CPU saturation. Heavy verification or other workloads can exhaust it; this correction does not remove that bound. The original historical error body remains unavailable.
- ACL tests ran on this Windows host under the current identity, not an installed unattended service. SYSTEM and the executing identity retain full control. Local administrators/owners remain trusted OS principals.
- Existing database-only limits and recovery prerequisites remain: external files/configuration/keys are separate, InnoDB/native-tool compatibility, bounded archive/staging capacity, empty targets, event scheduler off, and maintenance revocation of copied sessions/tokens before exposure.
- No production key provisioning/rotation, backup activation, task registration, configuration change or cutover occurred. Logged-off/overnight scheduling, dedicated service identity, destination media/escrow and a clean-host timed recovery drill remain production activation work requiring separate authorization.

## Closure recommendation

**PASS for the targeted corrections and local Phase 4 technical closure.** D1–D3 and explicit ACL hardening have permanent passing regressions; complete server/browser/typecheck/build verification passed; the PDF observation was reproduced and diagnosed as resource-budget exhaustion under controlled contention. No remaining confirmed defect in the requested correction scope was found.

Production activation remains **conditional on the existing operational prerequisites and separate authorization**. No task or production backup was activated. No subsequent phase was started.
