# Hostinger OCR final deployment report

Date: 2026-12-27. Target: https://firms.mzpospro.com. Account: `u963318110`.

**Final operational status: PASS — deployed, stdio OCR active, authenticated synthetic OCR acceptance passed.** No rollback was required. This is the execution record for the authorized timeout correction and production activation.

## Deployed release

| Item | Verified result |
| --- | --- |
| Managed build ID | `01a2b731-63b5-75ef-9331-f54a0699e58b` |
| Build completed | 2026-12-27 11:10:19 UTC / 16:10:19 PKT |
| Runtime / entry | Node.js 22; `server/hostinger.cjs` |
| Actual OCR transport | Local persistent Python worker over authenticated **stdio** |
| Backend OCR deadline | **90,000 ms** |
| Frontend OCR deadline | **105,000 ms** |
| Release ZIP | `artifacts/releases/hostinger-ocr-timeout-20261227/Union_Traders_OCR_90s_release_2026-12-27.zip` |
| Release SHA-256 | `2390d3622ce1bcf858311fddc7f69dca4b8f99f04f17f1777c7deab060de4138` |
| Release size / files | 3,637,632 bytes / 514 files |

Deployment used Hostinger's supported archive upload and managed `start-build` operation, followed by the supported `restart-application` operation after the authorized private environment update. No manual backend process, proxy adjustment, staging website or new database was introduced.

The archive was constructed from the previously verified immutable IPC release, with only the timeout changes and rebuilt artifacts overlaid. Unrelated working-tree changes were excluded. ZIP integrity, file manifests, upload SHA-256 and all 514 deployed release files were checked. No unexpected code files were found in the checked release paths. The served HTML and `/assets/index-D1J6FUQF.js` matched the new release.

## Implementation and permanent regression coverage

Application source changes:

- `server/src/services/ocr-ipc.service.ts`: default pending extraction timer changed from 180,000 to 90,000 ms. Existing timeout failure, owned-process termination, rejection and restart behavior retained.
- `server/src/services/ocr.service.ts`: HTTP/external OCR request timeout changed to 90,000 ms, keeping the transports aligned.
- `src/business.ts`: legacy OCR upload timeout changed to 105,000 ms. Also applied a 105,000 ms signal specifically to the active document-editor `POST purchase-orders/:id/retry` request. Ordinary business requests retain their existing behavior.

The active editor uses a staged upload followed by OCR retry; changing only the legacy upload function would not have updated that production path. The existing upload-only timeout was preserved.

Permanent tests:

- `server/tests/ocr-ipc.test.ts`: virtual-clock regression verifies the default deadline remains pending at 89,999 ms and fails/terminates at 90,000 ms.
- `server/tests/ocr-timeout.test.ts`: verifies the HTTP/external deadline, active editor retry deadline, unchanged ordinary requests, legacy upload deadline, authenticated contract and retained review/evidence values.

Compiled release changes are the two OCR service JavaScript files and source maps, the three application source files above, rebuilt frontend HTML and hashed JavaScript chunks. The DocumentStudio chunk changed its generated reference to the main bundle; its application source was unchanged. Full deltas and per-file hashes are in `artifacts/hostinger-ocr-final/package.json` and the adjacent release manifest.

IPC framing, authentication, matching, concurrency limits, worker cleanup, Python extraction code, decimal handling, API contracts, permissions and financial logic were unchanged. No dependency or migration changes were introduced.

## Tests and acceptance

| Execution | Actual result |
| --- | --- |
| `node --import tsx --test server/tests/ocr-ipc.test.ts server/tests/ocr-timeout.test.ts` | **23 passed, 0 failed, 0 skipped**, 5,969.9706 ms |
| `npm run build --prefix artifacts/releases/hostinger-ocr-timeout-20261227/candidate` | **Exit 0**; root TypeScript, Vite production build and backend TypeScript build passed |
| Managed Hostinger build | Completed successfully, build ID above |
| Production health after activation and after OCR | HTTP 200; `status: ok`, `installed: true` |
| Authenticated stdio handshake | Worker-ready messages at 11:10:54.166 UTC and 11:12:21.873 UTC; readiness requires the existing authenticated ping/pong |
| Served frontend | New HTML/main bundle hashes match release; 105-second constant present |
| Single authorized scanned-PDF request | **HTTP 200 in 1,518 ms; PASS** |
| Post-request preservation | Database hash unchanged; no OCR records or business transaction created |

The Vite build emitted its normal large-chunk advisory; it did not fail. Focused tests ran locally on Node.js 24.13; the deployed managed runtime and actual OCR acceptance used Node.js 22. The complete server suite and Python suite were not rerun for this narrow correction; no such pass is claimed.

The production test was executed **by the user in their existing signed-in authorized browser**, using the supplied one-shot script. No password, cookie or session token was supplied to the agent. The script checked the target origin and authenticated session, validated the synthetic fixture, and made one temporary extraction request without saving the result. There was no retry.

Synthetic PDF: `artifacts/hostinger-ocr-final/Union_Traders_SYNTHETIC_OCR_TEST.pdf`, 49,051 bytes, SHA-256 `6852263112189bdf195a422d7f314a2f2fe1de15e018bdcbede512c84cbc66c3`.

User-returned acceptance summary:

```json
{"test":"Union Traders one-shot synthetic scanned OCR","http_status":200,"elapsed_ms":1518,"temporary":true,"state":"Review Required","manual_review_required":true,"auto_post_allowed":false,"exact_120_01":true,"exact_3000_25":true,"error":null,"pass":true}
```

This verifies the exact synthetic financial values in OCR evidence, mandatory manual review and disabled automatic posting. It does not establish structured line-item accuracy for every supplier layout or performance for large multipage scans.

## Production configuration and runtime observations

Only the two authorized selectors were added to the existing private environment:

```dotenv
OCR_LOCAL_TRANSPORT=stdio
OPENCV_FOR_THREADS_NUM=1
```

Existing `OPENBLAS_NUM_THREADS=1`, `OMP_NUM_THREADS=1` and `OMP_THREAD_LIMIT=1` were retained. The private environment remains mode 0600. All other original environment values, including the application encryption key, were verified unchanged. `database-config.enc` and the Hostinger adapter were unchanged. Adapter SHA-256: `87448fb460b6216cfdd255c3e8b6a5d327dd9648c6787266ced2bf0ed99d678b`.

The existing Python 3.11.18 and Tesseract 5.5.6 executables were reused; no production Python environment or OCR engine installation was changed.

Post-OCR process inspection found two stdio workers, each parented by a live managed `lsnode` process using the exact new release. They were not orphaned workers. Their observations were:

| Worker PID | RSS | Threads | Scratch permissions / remaining entries | Remaining process-group children |
| --- | --- | --- | --- | --- |
| 715282 | 136,460 KiB | 2 | Private 0700 / 0 | 0 |
| 736514 | 65,748 KiB | 2 | Private 0700 / 0 | 0 |

All four thread caps above were `1` in both workers. Before OCR, worker 715282 used 65,728 KiB RSS. These are point-in-time resident-memory observations, not a peak-memory/load guarantee. The persistent workers correctly remain available after extraction; no Tesseract/process-group children or scratch documents remained.

Runtime logs through 11:15:37 UTC showed the managed lifecycle including a SIGTERM at 11:11:31 UTC and another API/stdio startup at 11:12:21 UTC. The later health and OCR checks passed. No IPC timeout/crash diagnostic or migration execution was observed. There were also two generic `API request failed ... Error` entries at 11:12:21 and a pre-existing-class `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` warning at 11:12:50. Their generic logs do not establish request causes; they are not represented as clean/error-free logs. The successful extraction is independently evidenced above. No proxy, WAF, authentication or commercial rendering change was made to address these out-of-scope diagnostics.

## Backup, database and private-file preservation

The existing verified recovery point remained available at:

`/home/u963318110/uts-backup-20261227T103015093Z-LkmVpX`

| File | SHA-256 |
| --- | --- |
| `database.sql` | `4066b74c8e6c7db47c5e8f296047dd6e2da58f072ceaffa679230bd940dfbca5` |
| `private-files.zip` | `ef51dc44b9d58d7115b86ea8a62e5fbe3594a35b53aca85a169249a8d1a710d1` |

Backup checksums and ZIP integrity were rechecked. The existing isolated-restore verification was PASS; restoration was not repeated against production.

Before deployment, after the managed build, and after the one-shot OCR request, normalized native database exports all had SHA-256:

`6d592d97719efaa0c49a311adca99d1f51dafb23d0514bc3328182f9902d1523`

All **55 tables**, **15 existing migration records**, schema and row contents were unchanged across this deployment and acceptance check. Pending migrations: **0**. Migration lock: **0**. No manual migrations ran. Existing automatic startup migration checking was retained and had nothing to apply.

The current database differs from the older recovery point only in pre-existing session/authentication audit state; that difference was already present at this deployment's initial preflight. All other table hashes match that backup. In particular, transaction, document, receipt, financial, purchase-order/OCR extraction, OCR-attempt and upload-identity tables remained empty. No synthetic customer, firm, transaction or saved purchase order was created.

No unrelated database, upload, Studio asset or production private data was changed by this operation.

## Rollback readiness

Previous deployed build: `01a2b721-6bfa-7a45-af9c-d833a6988fc2`.

Complete rollback code ZIP:

`artifacts/releases/hostinger-ocr-ipc-20261227/Union_Traders_Hostinger_OCR_IPC_release_2026-12-27.zip`

SHA-256: `e6bf4216c428f1aee3a9ea50df549bc10692f720f1861df7418943e56f5a624f`.

Original private environment bytes were preserved before activation in the restricted mode-0700 directory `/home/u963318110/uts-ocr-final-eNfqrO`, with `production.env.before` mode 0600 and a hash-only state journal. These files contain private configuration and must not be published or copied into release archives.

If rollback becomes necessary: verify current configuration still matches this operation's journal, atomically restore the original private environment using the prepared guarded rollback helper, deploy the verified previous code ZIP through Hostinger's managed archive build mechanism, and verify health. The original environment selects the default HTTP transport and lacks the newly added OpenCV selector. Preserve the database, key, encrypted connection file, uploads and other private files. Do not import SQL or reset data for a code/OCR rollback.

Rollback was prepared and verified but **not executed**, because deployment and OCR acceptance passed.

## Evidence and final status

Evidence is retained under `artifacts/hostinger-ocr-final/`: focused test/build logs; package and build metadata; preflight, post-build and final preservation results; configuration verification; frontend verification; authenticated user-returned acceptance; runtime log classifications; worker/parent observations; and final health response. These evidence files omit production passwords, encryption keys and session credentials.

**Production is operational with stdio OCR enabled, a 90-second backend deadline and a 105-second frontend OCR deadline.** The one small synthetic production test passed with review required, auto-post disabled, exact financial evidence retained and no business-data mutation. Broader load testing, every supplier layout and a new full regression-suite run were outside this narrow final execution; those outcomes are not claimed. No additional phase or infrastructure work was started.
