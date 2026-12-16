import {runPdfWorker} from './studio-render-runner.service.js';
import {inspectFont} from './studio-font.service.js';
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import type { Knex } from "knex";
import { env } from "../config/env.js";
import { privateDataDirectory } from "./database-config.service.js";
import {templateStructureSchema} from '../shared/document-studio/template-schema.js';
import { assetKeyPattern, byteHash, decodeAsset } from './document-studio-storage.service.js';
import { validateTemplate, canonicalSerialize } from '../shared/document-studio/index.js';
import { assetIds } from './document-studio-library.service.js';
import {pdfKeyPattern} from './pdf-artifact.service.js';
import {validatePrintContext} from '../shared/document-studio/print-contract.js';
import {hashPrintContext} from './document-studio-hash.service.js';

type Snapshot = { format: string; createdAt: string; tables: { name: string; schema: string; columns: Record<string, any>; rows: Record<string, any>[] }[]; files: { name: string; data: string }[] };
const safeTable = (name: string) => /^uts_[a-zA-Z0-9_]+$/.test(name);
const safeFile = (name: string) => /^uploads\/[a-f0-9]{48}\.pdf$/.test(name) || assetKeyPattern.test(name)||pdfKeyPattern.test(name);
function key() { if (!env.APP_ENCRYPTION_KEY) throw new Error("APP_ENCRYPTION_KEY is required."); return Buffer.from(env.APP_ENCRYPTION_KEY, "hex"); }

export async function createBackup(db: Knex, destination?: string) {
  const snapshot = await db.transaction(async trx => {
    // Lock asset identities before the consistent table snapshot. Deletion and
    // dependency writes cannot unlink a captured asset during backup.
    if(await trx.schema.hasTable('uts_document_template_assets'))await trx('uts_document_template_assets').orderBy('id').forUpdate();
    if(await trx.schema.hasTable('uts_document_pdf_artifacts'))await trx('uts_document_pdf_artifacts').orderBy('id').forUpdate();
    const [tables] = await trx.raw("SHOW TABLES LIKE 'uts\\_%'");
    const saved: Snapshot = { format: "uts-full-backup-v4", createdAt: new Date().toISOString(), tables: [], files: [] };
    for (const entry of tables) {
      const name = String(Object.values(entry)[0]);
      if (!safeTable(name)) throw new Error("Unexpected table identifier.");
      const [schema] = await trx.raw("SHOW CREATE TABLE ??", [name]);
      const columns = await trx(name).columnInfo();
      const query = trx(name).select("*");
      for (const [column, info] of Object.entries(columns)) if (info.type === "date") query.select(trx.raw("DATE_FORMAT(??, '%Y-%m-%d') AS ??", [column, column]));
      saved.tables.push({ name, schema: String(Object.values(schema[0])[1]), columns, rows: await query });
    }
    const files = saved.tables.find(table => table.name === "uts_ocr_extractions")?.rows.map(row => row.file_path).filter(Boolean) || [];
    files.push(...(saved.tables.find(table=>table.name==='uts_document_template_assets')?.rows.map(row=>row.storage_key)||[]));
    files.push(...(saved.tables.find(table=>table.name==='uts_document_pdf_artifacts')?.rows.filter(row=>row.state==='ready').map(row=>row.storage_key)||[]));
    for (const name of new Set<string>(files)) {
      if (!safeFile(name)) throw new Error("Unexpected upload storage identifier.");
      saved.files.push({ name, data: (await readFile(resolve(privateDataDirectory(), name))).toString("base64") });
    }
    await verifyStudioBackup(saved);verifyPrintBackup(saved);verifyPlanBackup(saved);return saved;
  });
  const directory = resolve(privateDataDirectory(), "backups"); await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = destination ? resolve(destination) : resolve(directory, `full-${Date.now()}-${randomBytes(4).toString("hex")}.enc`);
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(snapshot)))), cipher.final()]);
  await writeFile(file, JSON.stringify({ format: "uts-encrypted-backup-v4", algorithm: "aes-256-gcm", iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") }), { flag: "wx", mode: 0o600 });
  return { file, tables: snapshot.tables.length, files: snapshot.files.length };
}
export async function readBackup(file: string): Promise<Snapshot> {
  const envelope = JSON.parse(await readFile(resolve(file), "utf8"));
  if (!["uts-encrypted-backup-v2","uts-encrypted-backup-v3","uts-encrypted-backup-v4"].includes(envelope.format) || envelope.algorithm !== "aes-256-gcm") throw new Error("Unsupported backup format.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(envelope.iv, "base64"));
  decipher.setAuthTag(Buffer.from(envelope.authTag, "base64"));
  const saved = JSON.parse(gunzipSync(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()])).toString("utf8")) as Snapshot;
  if (!["uts-full-backup-v2","uts-full-backup-v3","uts-full-backup-v4"].includes(saved.format) || !Array.isArray(saved.tables) || !Array.isArray(saved.files) || saved.tables.some(table => !safeTable(table.name)) || saved.files.some(file => !safeFile(file.name))) throw new Error("Invalid backup content.");
  await verifyStudioBackup(saved);
  verifyPrintBackup(saved);verifyPlanBackup(saved);
  return saved;
}
export async function restoreBackup(target: Knex, file: string, uploadDirectory: string) {
  const saved = await readBackup(file);
  const [existing] = await target.raw("SHOW TABLES");
  if (existing.length) throw new Error("Restore target must be an existing, completely empty database. Nothing was overwritten.");
  // Pin one connection for FK checks. MySQL DDL is not transactional; an
  // interrupted restore must be retried into another empty target database.
  const connection = await target.client.acquireConnection();
  try {
    await target.raw("SET FOREIGN_KEY_CHECKS = 0").connection(connection);
    for (const table of saved.tables) await target.raw(table.schema).connection(connection);
    for (const table of saved.tables) {
      if (["uts_sessions", "uts_password_resets"].includes(table.name)) continue;
      for (let i = 0; i < table.rows.length; i += 100) {
        const rows = table.rows.slice(i, i + 100).map(row => Object.fromEntries(Object.entries(row).map(([name, value]) => {
          const type = table.columns[name]?.type || "";
          return [name, type === "json" && value != null && typeof value === "object" ? JSON.stringify(value) : value != null && /timestamp|datetime/.test(type) ? new Date(String(value)) : value && typeof value === "object" && value.type === "Buffer" ? Buffer.from(value.data) : value];
        })));
        await target(table.name).connection(connection).insert(rows);
      }
    }
  } finally { try { await target.raw("SET FOREIGN_KEY_CHECKS = 1").connection(connection); } finally { await target.client.releaseConnection(connection); } }
  if (saved.tables.some(table => table.name === "uts_knex_migrations_lock")) await target("uts_knex_migrations_lock").update({ is_locked: 0 });
  if(saved.tables.some(table=>table.name==='uts_document_pdf_artifacts')){
    const recovered=await target('uts_document_pdf_artifacts').whereNot({state:'ready'}).whereNotNull('lease_token').update({lease_token:null,lease_expires_at:null});
    if(recovered)await target('uts_audit_events').insert({event_type:'studio.restore_leases_cleared',actor_type:'system',summary:'Restored materialization leases cleared',metadata:JSON.stringify({count:recovered})});
  }
  if(saved.tables.some(table=>table.name==='uts_studio_plans')){
    const expired=await target('uts_studio_plans').update({expires_at:new Date(Date.now()-86400000)});
    if(expired)await target('uts_audit_events').insert({event_type:'studio.restore_plans_expired',actor_type:'system',summary:'Restored confirmation plans require new review',metadata:JSON.stringify({count:expired})});
    await target('uts_studio_plan_items').whereNot({state:'confirmed'}).update({preview_reviewed:false});
  }
  for (const upload of saved.files) {
    const destination = resolve(uploadDirectory, upload.name);
    await mkdir(resolve(destination, ".."), { recursive: true, mode: 0o700 });
    await writeFile(destination, Buffer.from(upload.data, "base64"), { flag: "wx", mode: 0o600 });
    if(byteHash(await readFile(destination))!==byteHash(Buffer.from(upload.data,'base64')))throw new Error('Restored file integrity failure.');
  }
  return { tables: saved.tables.length, files: saved.files.length, sessionsRevoked: true };
}

async function verifyStudioBackup(saved:Snapshot) {
  const rows=(name:string)=>saved.tables.find(t=>t.name===name)?.rows??[];
  const assets=rows('uts_document_template_assets'),versions=rows('uts_document_template_versions'),templates=rows('uts_document_templates');
  if(new Set(saved.files.map(f=>f.name)).size!==saved.files.length)throw new Error('Duplicate backup file.');
  for(const asset of assets){
    if(!assetKeyPattern.test(asset.storage_key))throw new Error('Invalid Studio asset identity.');
    const file=saved.files.find(f=>f.name===asset.storage_key);if(!file)throw new Error('Missing Studio asset bytes.');
    const bytes=Buffer.from(file.data,'base64');if(bytes.length!==Number(asset.byte_count)||byteHash(bytes)!==asset.sha256)throw new Error('Studio asset integrity failure.');
    if(asset.media_type==='font/ttf'&&canonicalSerialize(inspectFont(bytes))!==canonicalSerialize(JSON.parse(asset.metadata_json??'null')))throw new Error('Font metadata integrity failure.');
    if(asset.role?.startsWith('background-')){const inspected=await runPdfWorker({type:'background-inspect',bytes,mediaType:asset.media_type});if(canonicalSerialize(inspected.metadata)!==canonicalSerialize(JSON.parse(asset.metadata_json??'null')))throw new Error('Background metadata integrity failure.');}
    const size=asset.media_type==='application/pdf'?{width:Math.ceil(JSON.parse(asset.metadata_json).pages[0].width),height:Math.ceil(JSON.parse(asset.metadata_json).pages[0].height)}:asset.media_type==='font/ttf'?{width:0,height:0}:decodeAsset(bytes,asset.media_type);if(size.width!==Number(asset.width)||size.height!==Number(asset.height))throw new Error('Studio image dimensions mismatch.');
  }
  for(const file of saved.files)if(assetKeyPattern.test(file.name)&&!assets.some(a=>a.storage_key===file.name))throw new Error('Unowned Studio backup asset.');
  for(const v of versions)if(byteHash(v.canonical_json)!==v.sha256||!templates.some(t=>t.id===v.template_id&&t.owner_firm_id===v.owner_firm_id&&t.document_kind===v.document_kind))throw new Error('Studio version integrity failure.');
  for(const [table,column,parent] of [['uts_document_template_asset_refs','version_id',versions],['uts_document_template_draft_asset_refs','template_id',templates]] as const)
    for(const ref of rows(table))if(!parent.some(p=>p.id===ref[column]&&p.owner_firm_id===ref.owner_firm_id)||!assets.some(a=>a.id===ref.asset_id&&a.owner_firm_id===ref.owner_firm_id))throw new Error('Broken Studio asset reference.');
  for(const assignment of rows('uts_document_template_assignments'))if(assignment.mode==='custom'&&!versions.some(v=>v.id===assignment.version_id&&v.owner_firm_id===assignment.owner_firm_id&&v.document_kind===assignment.document_kind))throw new Error('Broken Studio assignment.');
  const firms=rows('uts_firms');
  for(const item of [...templates,...assets,...rows('uts_document_template_assignments')])if(!firms.some(f=>f.id===item.owner_firm_id))throw new Error('Broken Studio firm ownership.');
  for(const [parents,table,column,isVersion] of [[templates,'uts_document_template_draft_asset_refs','template_id',false],[versions,'uts_document_template_asset_refs','version_id',true]] as const){
    for(const parent of parents){
      const raw=JSON.parse(isVersion?parent.canonical_json:parent.draft_json),layout=isVersion?raw.content:raw;
      const validated=!isVersion&&layout.schemaVersion>=2?templateStructureSchema.safeParse(layout):validateTemplate(layout,{showPrices:true,showTax:true,showTotals:true});if(!validated.success||validated.data.documentKind!==parent.document_kind)throw new Error('Invalid Studio backup layout.');
      const expected=assetIds(validated.data),actual=rows(table).filter(r=>r[column]===parent.id).map(r=>r.asset_id).sort();
      if(canonicalSerialize(expected)!==canonicalSerialize(actual))throw new Error('Incomplete Studio dependency manifest.');
    }
  }
}

function verifyPrintBackup(saved:Snapshot){
  const rows=(name:string)=>saved.tables.find(t=>t.name===name)?.rows??[],snapshots=rows('uts_document_print_snapshots'),assets=rows('uts_document_template_assets'),refs=rows('uts_document_print_snapshot_assets'),artifacts=rows('uts_document_pdf_artifacts'),versions=rows('uts_document_template_versions');
  for(const row of snapshots){
    const parsed=validatePrintContext(JSON.parse(row.canonical_context).content);if(!parsed.success||hashPrintContext(parsed.data).sha256!==row.context_hash)throw new Error('Print context integrity failure.');
    const c=parsed.data,p=c.provenance;
    if(p.documentId!==row.document_id||p.firmId!==row.owner_firm_id||p.printSnapshotId!==row.id||p.printRevision!==row.print_revision||p.parentPrintSnapshotId!==row.parent_snapshot_id||c.document.kind!==row.document_kind)throw new Error('Print snapshot identity mismatch.');
    if(!rows('uts_business_records').some(d=>d.id===row.document_id)||!rows('uts_firms').some(f=>f.id===p.firmId))throw new Error('Broken preserved document ownership.');
    if(row.parent_snapshot_id&&!snapshots.some(s=>s.id===row.parent_snapshot_id&&s.document_id===row.document_id&&s.print_revision===row.print_revision-1))throw new Error('Broken print revision parent.');
    if(c.rendering.mode==='custom'){const r=c.rendering;if(!versions.some(v=>v.id===r.publishedVersionId&&v.owner_firm_id===p.firmId&&v.document_kind===c.document.kind&&v.sha256===r.templateHash&&v.validation_state==='render-validated'))throw new Error('Broken pinned template version.');}
    for(const dep of c.dependencies.filter(d=>d.role!=='builtin-font'))if(!assets.some(a=>a.id===dep.identity&&a.owner_firm_id===p.firmId&&a.sha256===dep.sha256)||!refs.some(r=>r.snapshot_id===row.id&&r.asset_id===dep.identity&&r.owner_firm_id===p.firmId))throw new Error('Broken preserved image dependency.');
    const expected=c.dependencies.filter(d=>d.role!=='builtin-font').map(d=>d.identity).sort(),actual=refs.filter(r=>r.snapshot_id===row.id).map(r=>r.asset_id).sort();if(canonicalSerialize(expected)!==canonicalSerialize(actual))throw new Error('Unexpected preserved dependency reference.');
    const head=rows('uts_document_print_heads').find(h=>h.document_id===row.document_id);if(!head||p.originalPrintSnapshotId!==head.original_snapshot_id)throw new Error('Inconsistent preserved original pointer.');
    if(artifacts.filter(a=>a.snapshot_id===row.id).length!==1)throw new Error('Missing or duplicate durable artifact.');
  }
  for(const ref of refs)if(!snapshots.some(s=>s.id===ref.snapshot_id&&s.owner_firm_id===ref.owner_firm_id)||!assets.some(a=>a.id===ref.asset_id&&a.owner_firm_id===ref.owner_firm_id))throw new Error('Broken snapshot asset reference.');
  for(const head of rows('uts_document_print_heads')){
    const revisions=snapshots.filter(s=>s.document_id===head.document_id);const latest=revisions.find(s=>s.id===head.latest_snapshot_id&&s.print_revision===head.revision&&s.owner_firm_id===head.owner_firm_id);
    if(!latest||head.revision!==Math.max(...revisions.map(s=>s.print_revision)))throw new Error('Broken latest print head.');
    if(head.original_snapshot_id&&!revisions.some(s=>s.id===head.original_snapshot_id&&s.capture_kind==='first-save'&&s.print_revision===1&&!s.historical_appearance_unknown))throw new Error('Broken original print head.');
    if(head.baseline_snapshot_id&&!revisions.some(s=>s.id===head.baseline_snapshot_id&&s.capture_kind==='legacy-baseline'&&s.print_revision===1&&s.historical_appearance_unknown))throw new Error('Broken baseline print head.');
  }
  for(const row of artifacts){
    if(!snapshots.some(s=>s.id===row.snapshot_id)||!['pending','failed','ready'].includes(row.state))throw new Error('Invalid artifact state/reference.');
    if(row.state==='ready'){
      if(!pdfKeyPattern.test(row.storage_key))throw new Error('Invalid artifact storage key.');const file=saved.files.find(f=>f.name===row.storage_key);if(!file)throw new Error('Missing preserved PDF bytes.');
      const bytes=Buffer.from(file.data,'base64');if(bytes.length!==row.byte_count||byteHash(bytes)!==row.pdf_sha256||bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-100).toString().includes('%%EOF'))throw new Error('Preserved PDF integrity failure.');
    }
  }
  for(const file of saved.files)if(pdfKeyPattern.test(file.name)&&!artifacts.some(a=>a.state==='ready'&&a.storage_key===file.name))throw new Error('Unowned preserved PDF.');
}

function verifyPlanBackup(saved:Snapshot){
  const rows=(name:string)=>saved.tables.find(t=>t.name===name)?.rows??[];
  const plans=rows('uts_studio_plans'),items=rows('uts_studio_plan_items'),assets=rows('uts_document_template_assets'),refs=rows('uts_studio_plan_assets');
  for(const plan of plans)if(!rows('uts_firms').some(f=>f.id===plan.owner_firm_id)||!rows('uts_users').some(u=>u.id===plan.actor_id))throw new Error('Broken confirmation plan owner.');
  for(const item of items){
    const plan=plans.find(p=>p.id===item.plan_id),parsed=validatePrintContext(JSON.parse(item.context_json));
    if(!plan||!parsed.success||byteHash(item.context_json)!==item.context_sha256||byteHash(Buffer.from(item.preview_base64,'base64'))!==item.preview_sha256)throw new Error('Confirmation plan integrity failure.');
    const c=parsed.data;
    if(c.provenance.documentId!==item.document_id||c.provenance.firmId!==plan.owner_firm_id||!rows('uts_business_records').some(r=>r.id===item.document_id&&JSON.parse(r.data).firmId===plan.owner_firm_id))throw new Error('Broken confirmation document ownership.');
    const expected=c.dependencies.filter(d=>d.role!=='builtin-font').map(d=>d.identity).sort(),actual=refs.filter(r=>r.item_id===item.id).map(r=>r.asset_id).sort();
    if(canonicalSerialize(expected)!==canonicalSerialize(actual)||expected.some(id=>!assets.some(a=>a.id===id&&a.owner_firm_id===plan.owner_firm_id)))throw new Error('Broken confirmation plan dependencies.');
    if(item.state==='confirmed'&&!rows('uts_document_print_snapshots').some(s=>s.id===item.snapshot_id&&s.document_id===item.document_id))throw new Error('Broken confirmation result.');
  }
  if(refs.some(ref=>!items.some(item=>item.id===ref.item_id)||!assets.some(a=>a.id===ref.asset_id)))throw new Error('Broken confirmation asset reference.');
}
