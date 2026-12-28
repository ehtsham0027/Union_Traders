# Local bill designs installed on live

Date: 2026-12-28. Target: https://firms.mzpospro.com.
Result: **PASS — three firm-specific bill templates published and assigned**.

Assignments activated at **14:51:37 UTC / 19:51:37 PKT**. Normal assignment-based
render verification completed at 14:53:15 UTC. Existing application build remains
`01a2bd18-60cd-7147-94e4-6b59dd321c8c`; no code deployment or restart was needed.

| Live firm | Live ID | Local design | Published live version |
| --- | --- | --- | --- |
| Umer Traders & General Order Suppliers | FIR-000002 | Heritage Green Bill | f5bf334d-7815-42bb-84f0-a81152768ecc |
| M/S Four Star and Company | FIR-000003 | Four Star Sidebar Bill | db837015-857f-425c-83f8-258ef81be36d |
| M/S A.K. Associates | FIR-000001 | A.K Corporate Ledger Bill | e9904fa0-f923-4797-aea7-8218dbba7167 |

## Scope and method

The user authorized installing the existing local bill designs on the live firms.
Local and live IDs differ. Explicit name/ID mappings were checked rather than
copying local firm IDs. Three active live firms and no prior live bill templates
or bill assignments were independently confirmed before installation.

The exact currently assigned, render-validated local bill versions and their
three background PDF assets were exported read-only. Only template layouts and
artwork were transferred; no local customer, bank, financial or transaction
records were copied. Background bytes were SHA-256 checked before upload.

The deployed `DocumentStudioLibrary` performed authorized asset upload, template
creation, publication and assignment using an existing active Super Admin actor.
Existing server ownership checks, background inspection, render limits,
idempotency and transactional audit functions remained in force. No direct SQL
template insertion or permission bypass was used. Asset IDs were remapped to
their newly allocated live identities; normalized layout hashes were checked.

All three publications passed before a single SQL transaction activated all
three assignments. Before-assignment state and recovery metadata were retained
privately. Portrait A4 was verified for every preview.

The new assignments apply to newly created bills and ordinary new-bill previews.
Previously saved documents retain their pinned print snapshots and PDFs. Existing
bill paper preferences remain `designed`; the full templates therefore appear
in normal new-bill output. If a user later selects physical letter-pad mode,
details-only output remains available. Invoice/DC/Quotation template assignments
were not changed.

## Verification

- Production code preflight: all **527 files** matched the deployed release.
  Existing backup checksums, ZIP integrity and isolated restore PASS evidence
  passed. Production remained at **55 tables / 15 applied migrations**, zero
  pending migrations, unlocked. No migration was run.
- Each of three templates passed the existing publication service's **short,
  100-item multipage and tall-row** render scenarios: nine production-renderer
  validation cases in total. No synthetic business records were saved.
- Three short previews were downloaded, rendered locally to PNG and visually
  inspected. They show the matching live firm names in the green, purple sidebar
  and blue corporate layouts. All previews are one-page portrait A4 and retain
  the synthetic 20.00 subtotal, 2.00 tax and 22.00 total.
- Normal `currentPrintContext(..., resolveAssignment=true)` resolved each firm to
  its expected live version and template hash. The deployed print dispatcher
  successfully rendered each resulting context.
- All **47 non-template/audit tables** had identical before/after row
  fingerprints. This includes financial records, transactions, masters, firm
  settings, original print snapshots, print heads, PDF artifacts and migrations.
- Exactly eight table fingerprints changed: templates, versions, assets, asset
  refs, draft asset refs, assignments, request idempotency and audit events.
  These are the intended template installation tables. Three background files
  were added; all five preexisting files under the private data directory,
  including the four durable upload files and encrypted connection file, were
  checked unchanged.
- Production environment and encrypted database configuration hashes remained
  unchanged. Application encryption key, OCR configuration, upload contents and
  source files were preserved. No new database, website or business transaction
  was created; no service restart occurred.
- Final `/api/v1/health`: HTTP 200, `ok`, installed true.

An initial operator import omitted the `.service` filename segment and failed
before accessing/writing application data. The import path was corrected. A
normal-assignment probe initially used the deliberately verbose number
`SYNTHETIC-ASSIGNMENT-CHECK`, which correctly failed the unchanged fixed-box
height validation. The synthetic probe was rerun with `SYNTHETIC-VERIFY` and
passed for all firms. Template geometry, timeouts and validation assertions were
not weakened. Very long user-selected document numbers still require an
appropriately sized template number box.

No authenticated production browser session was available. Production evidence
is from the actual deployed library, publishing checks and normal assignment
resolver/renderer; a production browser save is not claimed. No full server suite
was rerun because this task installed data through existing services without
changing application code.

## Commands and evidence

Local export, run from `server/`:

```powershell
node --import tsx ../artifacts/live-bill-templates/local-inspect.ts
```

Read-only inspection and preflight, from repository root:

```powershell
node artifacts/live-bill-templates/remote-inspect.mjs
node artifacts/live-bill-templates/deploy-preflight.mjs preflight
```

Payload transfer used SSH/scp port 65002, BatchMode and the existing host key.
The private directory is:

`/home/u963318110/uts-live-bill-templates-IRr8ZLK4`

It was created using `umask 077; mktemp -d`, mode 0700; payload files were set to
0600. Existing Node 22 ran the following sequentially from that directory:

```sh
/opt/alt/alt-nodejs22/root/usr/bin/node --max-old-space-size=192 install-live.mjs prepare
/opt/alt/alt-nodejs22/root/usr/bin/node --max-old-space-size=192 install-live.mjs apply
/opt/alt/alt-nodejs22/root/usr/bin/node --max-old-space-size=192 install-live.mjs verify
```

Final local checks:

```powershell
BuildTrack_OCR_V2_4_FINAL/.venv/Scripts/python.exe artifacts/live-bill-templates/render-previews.py
node artifacts/live-bill-templates/final-check.mjs
node artifacts/live-bill-templates/deploy-preflight.mjs preflight predeploy
```

All final commands passed. Evidence, source payload, asset bytes, previews and
state fingerprints are retained in `artifacts/live-bill-templates/`.

## Rollback

The remote private `state.json` retains the original empty bill-assignment state,
published IDs, template hashes and preservation evidence. To restore the prior
default behavior, use the same `install-live.mjs rollback` command from that
private directory. It checks that these versions remain assigned and changes all
three back to `legacy` atomically through the audited library. Published versions
and assets remain available; original/saved bill PDFs and financial records are
never reset or rewritten. Rollback was not needed.
