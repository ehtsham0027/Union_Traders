# Phase 4 Independent Closure Verification

Date: 27 December 2026, Asia/Karachi. Verification only. The sole repository deliverable is this report; no correction, task registration, production key provisioning or backup activation was performed.

## 1. Overall verdict

**FAIL — Phase 4 closure is blocked by three independently reproduced defects.** The ordinary backup/restore and authorization paths work, but restoration is not reliably independent of the original schema, scheduled retries can skip a known-corrupt recovery point, and a detected post-publication integrity failure can be overwritten with healthy status.

Passing supplied regressions are useful evidence but do not cover these failures. No production activation is recommended until targeted corrections and permanent adversarial regressions are independently verified. Existing production data was not used for backup/restore probes.

Read the architecture assessment, implementation report and recovery runbook. Inspected actual format, native tool, runner/catalog/retention, DPAPI/ACL, task XML, CLI, routes, session/audit, UI and test sources. The current database-only instruction governs scope; the earlier assessment's source/private-file packaging recommendation is not a missing feature in this phase.

## 2. Independently verified functionality

| Requirement | Verification finding |
|---|---|
| Complete database scope | Generated application database restored all 55 tables exactly, including receipts, deduction/allocation history, reversals, migrations, security and audits. An additional probe covered ordinary tables, FK, and a stored routine. Supplied regressions also exercise views, trigger, routine, disabled event, non-uts table, binary/Unicode and large decimal values. D1 limits safe object recovery across schema names. |
| Consistent concurrent capture | Native `--single-transaction --quick` with InnoDB-only guard; MariaDB BACKUP STAGE excludes DDL without BLOCK_COMMIT. Re-executed counter regression verifies transactionally paired values during concurrent writes. No copying of live database files. |
| Financial preservation | Independent API-generated history included signed opening, advance, old bills, categorized deductions, excess cash, receipt edit/reversal and repeated cheque dishonour. CAB/OBB and all 55 table contents matched after restoration; numerical evidence below. |
| Database only | ZIP contains only header.json and database.gcm. No source/configuration/private files are traversed for capture. The external PDF sentinel regression remains absent. File-reference rows and any actual BLOB/base64 database values remain database data. |
| Ordinary failure/interruption | Wrong-key, corruption and truncation rejection, DB unavailable, disk-full simulation, live/dead job locks, stale running jobs, failed import and nonempty retry rejection tested. D3 breaks the later publication-integrity state transition. |
| Legacy compatibility | Existing legacy full-backup service and operations CLI are untouched; full-suite legacy recovery tests re-executed. New database-only ZIPs do not masquerade as legacy full backups. |
| Administration and authorization | Super Admin manual/verify/download/password-confirmed isolated restore browser workflow tested. Restricted employees denied in UI and direct API, including Backup/Restore/Reports/firm-export grants and alternative audit/activity routes. |
| Scheduling and retention | Karachi slot calculations, standalone listener-stopped runner, no migration, XML parsing without registration, overlap rejection, missed/failed journal entries, exact 180-day cutoff, actual expiry deletion and last-good retention checked. D2 prevents repair of an invalid successful slot. |

## 3. Confirmed defects and targeted corrections

### D1 — Restored routine retains unquoted source-schema references (HIGH)

**Sources:** [rebaseDatabaseSql](../../server/src/services/database-backup.service.ts#L190), specifically the backtick-only identifier branch at line 195; [restore import and validation](../../server/src/services/database-backup.service.ts#L217) and target re-dump comparison at line 223.

Independent generated source schema contained `parent(id, amount)` and an ordinary procedure whose body selected `SUM(amount)` from its own **unquoted schema-qualified** parent table. The native dump retained that body verbatim. Backup and separate-empty-target restore both returned success. The target's own table held **100.00**. After inserting an additional **200.00 only into the generated source**, calling the procedure in the restored target returned **300.00**, proving it still read the source rather than the restored data.

No active application schema was involved. The probe intentionally used SELECT only; it does not prove that the restore itself wrote to the source. It proves a successful recovery can depend on/read the original database; a similarly qualified mutating routine is a risk after activation, and loss of the source can break the recovered object. The currently active schema has no routines, so this is an applicable-object recovery defect, not evidence that existing financial data is already wrong.

**Cause:** only backtick-quoted qualifiers are rebased. Unquoted SQL identifiers survive. Reverse normalization during proof comparison preserves the same unresolved body, so validation accepts it.

**Targeted correction:** use a tested MariaDB-aware identifier/statement transformation or fail closed on source-dependent object bodies that cannot be safely relocated. Account for unquoted/quoted identifiers, comments, literals, SQL modes and routines/triggers/views/events; do not replace arbitrary text inside financial values. Verify recovered objects resolve to the intended target and that data access continues correctly after the source is unavailable. Add a permanent real-native-object round-trip regression for this exact case. No correction implemented.

### D2 — Scheduled retry skips a known-corrupt successful slot (MEDIUM)

**Source:** [scheduled-slot skip predicate](../../server/src/services/database-backup.service.ts#L131), compared with [integrity failure persistence](../../server/src/services/database-backup.service.ts#L95).

Independent probe attached the current due slot to a valid generated recovery point, damaged its archive, and ran explicit verification. Verification correctly persisted `verificationState: failed` and removed its verified timestamp. Calling `runScheduledDatabaseBackup` for the same slot returned **`{"skipped":true}`**; job count remained **3 before and 3 after**, with the recovery point still marked failed verification.

**Cause:** idempotency accepts `state === succeeded` and a matching slot without checking integrity state, verified timestamp, file existence or current recoverability. Verification failures do not change that success state.

**Impact:** retries can report success/no work while the slot has no usable package, extending the recovery gap until a later slot/manual intervention. A missing file can encounter the same predicate. Existing overlap/idempotency tests cover healthy success only.

**Targeted correction:** skip only when the slot has a currently verified, available valid recovery point. Reauthenticate an eligible package before skipping; create a new exclusive job/package when none qualifies, preserving prior failure history. Add tests for known-corrupt, missing, wrong-key/unavailable and healthy slot outcomes. No correction implemented.

### D3 — Failed replacement verification is overwritten with healthy success (HIGH)

**Sources:** [success publication and replacement verification](../../server/src/services/database-backup.service.ts#L137), [catch and stale job save](../../server/src/services/database-backup.service.ts#L145), [verified failure write](../../server/src/services/database-backup.service.ts#L95), and [last-success selection](../../server/src/services/database-backup.service.ts#L74).

Independent fault injection damaged a newly published generated ZIP immediately after its success event, before retention's required reauthentication. The reread detected the broken archive and saved a failed verification. The enclosing catch then saved its older in-memory `job`, restoring the previous passed fields. Returned and persisted evidence:

- state: **succeeded**;
- verificationState: **passed**;
- verifiedAt: **present**;
- lastSuccessfulBackup: **the corrupt package**;
- retentionError: **present**, but integrity failure mislabeled as cleanup failure.

The expired previous valid backup was **retained** in this experiment: the failed reread interrupted the deletion loop. This is a false-health/failed-integrity-reporting defect, not a reproduced unsafe deletion. It directly violates the requirement that corrupted/failed recovery points not appear successful.

**Targeted correction:** separate replacement integrity failure from deletion/cleanup failure. Preserve the persisted failed verification and mark the package unavailable; do not emit/return healthy success for a detected-invalid recovery point or select it as last successful. Save merged authoritative state rather than stale fields. Continue to prohibit retention deletion until replacement integrity succeeds. Add a permanent post-publication storage-failure regression covering API return, persisted job, audit, UI last success and survivor retention. No correction implemented.

## 4. Security and data-integrity findings

A genuine ZIP and AES-256-GCM payload were confirmed by code and executed tests. The independent archive did not expose SQL text; wrong-key and incomplete input were rejected. The supplied regression rerun additionally exercises altered archive bytes and rejects corrupted content before target SQL execution. Authentication completes before decompression/parsing/import. These are functional/security implementation checks, not an assessment of cryptographic hardness.

The public header contains format, key identifier, IV, tag and encrypted-payload hash. Secret key bytes and database credentials are not added to the archive. Native credentials use a restricted temporary option file and are not interpolated into process arguments. Native stderr is drained and public errors are fixed/sanitized. The detailed manifest and SQL are encrypted. No credential/key disclosure was observed in the executed API/download/log paths. This is a tested boundary, not a claim that arbitrary database values cannot themselves contain user-entered secrets.

Active-session Super Admin gating is server-side; download rechecks the session after verification. Independent API probes returned **403** for cross-site mutation, untrusted Origin and wrong restore password. Employee Backup/Restore checkboxes do not grant global access. New global backup events are explicitly denied in employee audit/activity projections. Existing permission boundaries remain in effect.

**ACL hardening observation (operator prerequisite):** on a synthetic temporary file with an explicit Everyone read ACE, `restrictBackupPath` removed inheritance and granted the current identity/SYSTEM but **retained the explicit Everyone ACE**. Source: [ACL command](../../server/src/services/database-backup-key.service.ts#L24). This is not proof that a newly provisioned production key is exposed; no production key was created. It shows that the helper is not a complete ACL allowlist reset for reused destinations. Before activation, inspect/deny unexpected explicit grants or strengthen the helper in a separately authorized correction, with Windows ACL regressions. The runbook's manual ACL review remains necessary.

No financial formula, canonical bill selection, deductions-first policy, allocation order, reconciliation or dishonour behavior was changed by verification.

## 5. Scheduling, retention and storage findings

Task definition targets **02:00 Asia/Karachi**, with an explicit UTC+05:00 StartBoundary, daily interval, password-logon principal, IgnoreNew, StartWhenAvailable, wake and bounded retries. Source: [task XML](../../server/src/services/database-backup-task.service.ts#L6). Tests assign XML to a new COM task definition and do not register it. A valid XML template does not prove logged-off operation, waking hardware or actual unattended production execution.

The standalone CLI does not import index.ts or call installation/migration startup. Listener-stopped execution and unchanged migration history are covered by the backup regression. Cross-process ownership lock rejects ordinary live overlaps and recovers a dead owner. Incomplete ownership remains fail-closed/operator-reviewed. This verification does not certify every possible lock race or power-loss interleaving.

Retention uses actual creation timestamps, protecting exactly 180 elapsed days and admitting older packages only after replacement reauthentication; it does not use a catch-up slot as creation age. Insufficient disk space and DB failure do not prune retained backups. The injected corrupt replacement preserved the expired previous survivor, but falsely restored healthy metadata (D3). Known-corrupt scheduled slots fail to regenerate (D2).

Missed slots are operational observations, bounded to 180 days; initial invocation marks yesterday as unobserved/missed. Catch-up cannot reconstruct a missed historical snapshot. The UI correctly says activation is operator-managed; next-run policy is not Windows registration status.

Current binary logging is OFF. No PITR is supplied or claimed. Daily backup loss can approach 24 hours plus failed/missed runs; clean-host RTO remains unmeasured. Same-disk partitions and mounted writable backup storage are not independent/ransomware-resistant recovery media.

## 6. Independent restoration and financial evidence

The independent financial harness used a generated application schema and generated empty target, installed only there. It created:

- opening CAB **1,000.00**, advance **200.00**;
- active old/current bills totaling **180.00**;
- actual active cash **120.00**, including a **10.00** deduction settling the 100.00 bill with 90.00 cash and preserving excess cash;
- a separate cheque with deductions, then dishonour and repeated dishonour;
- another receipt, edit and reversal, preserving reversal history.

Expected and restored **CAB = 1,000.00 + 200.00 - 120.00 = 1,080.00**; **OBB = 180.00 - 90.00 active allocated cash - 10.00 active deduction = 80.00**. Both authoritative service responses matched exactly, and **all 55 table row sets matched** independently using sorted row serialization hashes. Three receipt-reversal records survived. Dishonoured state remained Dishonoured. Audits, migrations and financial histories were included, not reconstructed.

Active/nonsystem and nonempty-target rejection, current-password confirmation, native FK orphan validation, failed import/partial-target retry rejection and corrupt-before-SQL rejection were re-executed. The new feature does not silently switch connection configuration or overwrite the active database. D1 is the exception to the stronger claim that every successfully restored object's later behavior is isolated from the original schema.

**Cutover security:** exact restoration copied a session row in the independent fixture. That is intentional current behavior, not automatic revocation. Before future production exposure the runbook requires explicit session/reset-token revocation, operational lease/migration-lock cleanup and review-plan expiration. The restore API does not perform those steps. Match source/migrations, disable premature event execution, recover referenced files separately, audit the controlled changes and validate before switching. Do not start a mismatched release against a restored schema; startup can apply migrations.

## 7. Executed commands and exact results

All commands below were executed during this verification, not copied from the implementation report. Server commands use the external execution copy's `server` directory; browser/typecheck/build commands use its project root.

| Command/check | Actual result |
|---|---|
| `node --import tsx --test tests/database-backups.test.ts` | **8 passed, 0 failed, 0 skipped**, exit 0; **204,852.4131 ms**. Includes listener-stopped scheduled CLI, exact retention boundary, Windows XML parse and generated restore/authorization/failure cases. |
| `node --import tsx --test --test-concurrency=2 tests/*.test.ts` | **234 tests: 233 passed, 1 failed, 0 skipped**, exit **1**; **1,055,750.7596 ms**. Full-suite pass is **not** claimed. |
| Finance/payment/report regressions within that full command | Phase 1 finance, Phase 2 payments/reconciliation, Phase 1/2 corrections and Phase 3 reports/export/authorization suites **passed**. Financial PDF layout assertions passed. |
| `node --import tsx --test tests/business.test.ts` (failure investigation, no concurrent verification jobs) | **1 passed, 0 failed**, exit 0; **57,821.1088 ms**. This isolated rerun does not erase the failed complete-suite result. |
| `node --import tsx tests/database-backups-ui.mts` | **PASS**, exit 0: Super Admin backup/verify/ZIP download/isolated restore, restricted navigation/API denial, no browser JavaScript errors. |
| `node --import tsx tests/ui-acceptance.mts` | **PASS**, exit 0: existing real-API transactions/OCR/quotations/PDF/Studio/responsive/permissions/recovery workflows. |
| `node --import tsx tests/phase1-restricted-ui.mts` | **PASS**, exit 0: restricted bill editing and least-privilege taxed-bill workflow. |
| `node --import tsx tests/phase3-ui-acceptance.mts` | **PASS**, exit 0: five reports, native PDF/XLSX, financial/date semantics, dishonour, mobile and employee/global-observer scope. |
| `npm run typecheck` | **PASS**, exit 0. |
| `npm run build` | **PASS**, exit 0; frontend large-chunk advisory, no build failure. |
| `node dist/cli/database-backup.js task-xml <external-file>` and COM task-definition XML assignment | **PASS**: compiled UTF-16 template parsed, StartBoundary `2026-12-27T02:00:00+05:00`, host Pakistan Standard Time, catch-up/wake enabled, IgnoreNew. **No registration**. |
| `node --import tsx <evidence>/independent-probes.mts <evidence>` | Exit 0, **D1-D3 reproduced**. Wrong-key/truncation checks also rejected correctly; corrupt replacement left expired previous survivor present. |
| `node --import tsx <evidence>/independent-financial.mts <evidence>` | Exit 0, **55 tables identical**, CAB/OBB 1,080.00 / 80.00, three reversals retained, API request guards 403. |
| `node --import tsx <evidence>/acl-probe.mts <evidence>` | Exit 0, explicit synthetic Everyone read ACE remained after ACL helper; operator-hardening observation above. |

### Full-suite failure investigation

The failed complete-suite assertion was [business integration PDF expectation](../../server/tests/business.test.ts#L357): combined Bill/Invoice/DC download returned **HTTP 422 instead of 200**. The isolated unchanged test then passed. The full run overlapped generated backup/browser verification work; the PDF worker has a 20-second render budget and can emit 422 for exceeded time or invalid render output ([runner](../../server/src/services/studio-render-runner.service.ts#L27)). The original assertion did not preserve the response body or renderer diagnostic, so **resource contention is a plausible inference, not a proven root cause**.

This is an unresolved load-sensitive regression observation, not an independently confirmed fourth backup defect. Do not label the full suite clean or silently waive it. A targeted follow-up should retain the error response/artifact diagnostic and reproduce under controlled load before deciding on a correction. No assertion, timeout, worker limit or application code was changed. Other finance/payment/report, commercial rendering and legacy recovery tests passed; all requested browser runs passed.

All destructive/generated-fixture operations occurred in isolated schemas and temporary directories. Full tests and browser runs used an external execution copy; no application source, fixtures or generated commercial samples in the original repository were rewritten. Negative authorization/synthetic native failure stderr is expected when asserted; process results are recorded separately.

External evidence: `C:\Users\hp\AppData\Local\Temp\uts-phase4-closure-e739972b364d44acb744df9296537d3a`. Independent scripts and JSON are outside the repository. `independent-probes-final.log` and `independent-probes.json` proves D1-D3; the harness exits 0 because it asserts the observed defects, **not** because those requirements passed. `independent-financial.json` records the 55-table comparison and numerical balances. Logs and matching `.exit` files are retained. Supplied test results were re-executed, not taken from the implementation report.

## 8. Preservation evidence

Before/after independent read-only SQL transactions used consistent snapshots, sorted logical row-content hashes and rollback. **All 55 active table counts/content hashes match**, including migration bookkeeping. **All 24 inventoried private/configuration files match byte-for-byte**, covering active .env, encrypted connection configuration, retained uploads/Studio assets and existing encrypted backups. No active-data backup was created; existing archives were read only for byte hashes, not decrypted.

The source baseline contains **1,136 original files** (including environment-file hashes, excluding dependency/generated/private/cache trees). Every original hash matches, with no missing original file. Source, migrations and tests also match the external execution copy. The final repository scan permits only this new Markdown report; generated test outputs stayed outside the original tree.

Configured production key and destination paths were inspected read-only: both were absent when recorded during verification and remained absent after all tests. There were **zero Union Traders backup tasks before and after**; the XML generator and COM validation did not register anything.

**Windows-wide task inventory was not identical:** 200 definitions before, 204 after; **6 added, 2 removed, 1 modified** across nine names. Added/removed entries were in the Windows SoftLanding family. The modified `\Microsoft\Windows\Flighting\OneSettings\RefreshCache` changed its time-trigger boundary/repetition. These are observed Windows-maintenance-family changes during the session; their external cause was not controlled or proved by this audit. They were not Union backup tasks, and no verification command registered/updated/deleted tasks. This is an explicit OS-level preservation limitation, not a claimed whole-task-inventory PASS. No attempt was made to reverse unrelated Windows maintenance tasks.

Evidence files: `source-before.json`, `active-before.json`, `active-after.json`, `preservation.json`, `tasks-before.json`, `tasks-after.json`, `task-delta-summary.json`, `production-state-observed.json`, `production-before-final.json`, `production-after.json` and `independent-task-validation.json`. Table preservation and source parity were checked after the final isolated business rerun.

No active application startup, migration, database backup, restore, master mutation, service/task installation or production key provisioning occurred. Typecheck/build and generated artifacts were confined to the execution copy. The only original-repository addition is this report.

## 9. Remaining activation requirements

Do not activate production scheduling yet. After D1-D3 corrections and adversarial re-verification:

1. Provision independent private local storage and an offline/independently protected rotation policy; confirm capacity and the 256 MiB format/1 GiB staging limits.
2. Provision reviewed least-privileged MariaDB/native-tool/Windows identities and NTFS ACLs, including explicit grants. Preserve offline escrow outside the backup destination; prove a replacement identity can recover it. No production key was created here.
3. With explicit authorization, review/install the task under the intended DPAPI identity, verify 02:00 Pakistan next run, logged-off access, wake, database autostart, destination mounting, retries and monitored failure reporting. No task was registered here.
4. Rehearse a timed clean-host recovery with matching tools/source/migrations, an authorized recovery/control installation, an empty target and separately recovered external files. Revoke copied sessions/tokens and clear operational state before controlled exposure/cutover. Prove rollback before reopening writes.
5. Establish acceptable daily RPO, measured RTO and periodic restore drills. Current binlog-off deployment cannot provide arbitrary PITR.

These are production prerequisites, not substitutes for correcting the confirmed defects.

## 10. Final recommendation

**FAIL / do not close Phase 4 or activate unattended production backups.** Preserve the implemented architecture and business formulas; make the narrow D1-D3 corrections above and add permanent reproductions before another independent closure check. Recheck the explicit-ACL hardening boundary during authorized provisioning/correction. No fixes were applied during this verification, and no subsequent phase was started.
