import {rendererForSchema} from '../shared/document-studio/stationery.js';
import {captureCustomFields} from './studio-custom-fields.service.js';
import { randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync,readdirSync } from 'node:fs';
import { dirname,resolve } from 'node:path';
import { unlink } from 'node:fs/promises';
import type { Knex } from 'knex';
import {Decimal} from 'decimal.js';
import { canonicalSerialize, validatePrintContext, validateRevisionInheritance, validateTemplate, kinds, type PrintContext, type PrintKind } from '../shared/document-studio/index.js';
import { hashPrintContext, hashTemplate } from './document-studio-hash.service.js';
import { assetIds } from './document-studio-library.service.js';
import { assetPath, byteHash, writeAsset } from './document-studio-storage.service.js';
import { WorkflowError, admin, permit, audit, type Actor, type Data } from './workflow-policy.service.js';
import {lockMasters} from './master-registration.service.js';

type DB=Knex|Knex.Transaction;
const require=createRequire(import.meta.url),pdfkitRoot=dirname(require.resolve('pdfkit'));
const fontHashes=new Map<string,string>();
export function fontHash(font:string){if(!['Helvetica','Courier','Times-Roman'].includes(font))throw new WorkflowError('Unsupported pinned font.',422);let hash=fontHashes.get(font);if(!hash){const root=resolve(pdfkitRoot,'standard-fonts'),digest=createHash('sha256').update(font);for(const name of (readdirSync(root,{recursive:true}) as string[]).filter(n=>n.endsWith('.cjs')).sort())digest.update(name.replaceAll('\\','/')).update(readFileSync(resolve(root,name)));hash=digest.digest('hex');fontHashes.set(font,hash);}return hash;}
export function builtinHash(layout:string,renderer='legacy-pdfkit-v1'):string{if(renderer==='legacy-pdfkit-v2')return byteHash(canonicalSerialize({renderer,layout,prior:builtinHash(layout),geometry:'A4-44-507-cursor-reset-v2'}));return byteHash(canonicalSerialize({renderer:'legacy-pdfkit-v1',layout,pdfkitVersion:JSON.parse(readFileSync(resolve(pdfkitRoot,'../package.json'),'utf8')).version,geometry:'A4-44-507-v1',sourceSha256:'45ab926ae89539daf4aaf109b3d78433332cb1fdb727d0b9678a06c1c5024395'}));}
export const titles:Record<PrintKind,string>={bills:'Bill',invoices:'Invoice','delivery-challans':'Delivery Challan',quotations:'Quotation'};

/** Every commercial create/edit takes this before numbering, transaction or
 * document locks. It is the same actor -> registry -> typed-firm mutex as Studio. */
export async function lockPrintFirm(trx:Knex.Transaction,actor:Actor,firmId:string,action='read'){
  const current=await trx('uts_users').where({id:actor.id,active:true}).forUpdate().first();if(!current)throw new WorkflowError('Please sign in again.',401);
  await permit(trx,current,firmId,action);
  // Existing directory writes acquire the master mutex before scanning firm
  // rows. Take it before the firm mutex too, avoiding master/firm lock inversion.
  await lockMasters(trx);
  if(!await trx('uts_business_records').where({id:firmId,kind:'firms'}).whereNull('deleted_at').forUpdate().first())throw new WorkflowError('Firm not found.',404);
  if(!await trx('uts_firms').where({id:firmId}).forUpdate().first())throw new WorkflowError('Firm not found.',404);
}
export function applyDocumentValues(base:PrintContext,kind:PrintKind,data:Data):PrintContext {
  const result=structuredClone(base);
  result.document={kind,title:titles[kind],number:data.number,date:data.date,status:data.status,remarks:data.documentRemarks??data.remarks??''};
  result.customer={name:data.customer};result.purchaseOrder={number:data.po||null,date:data.poDate||null};
  // Exact saved normalized strings. No multiplication, sum, master lookup or repair.
  const required=(v:unknown)=>{if(typeof v!=='string')throw new WorkflowError('Saved financial data is missing or inconsistent. Review the document; it was not repaired.',422);return v;};
  result.items=(data.items??[]).map((item:Data)=>({description:item.description,quantity:required(item.quantity),unitPrice:required(item.price),taxAmount:required(item.tax),taxRate:item.taxRate==null?null:required(String(item.taxRate)),lineTotal:required(item.lineTotal)}));
  result.totals={subtotal:required(data.subtotal),tax:required(data.taxTotal),grandTotal:required(data.amount)};
  return result;
}
async function logoAsset(trx:Knex.Transaction,firmId:string,logo:string,actor:Actor){
  if(!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logo)||logo.length>90000)throw new WorkflowError('Invalid firm logo. Upload a valid bounded PNG/JPEG.',422);
  const [prefix,encoded]=logo.split(','),bytes=Buffer.from(encoded,'base64'),hash=byteHash(bytes);
  const existing=await trx('uts_document_template_assets').where({owner_firm_id:firmId,sha256:hash,role:'logo'}).forUpdate().first();if(existing)return existing;
  const stored=await writeAsset(bytes,prefix.includes('png')?'image/png':'image/jpeg'),row={id:randomUUID(),owner_firm_id:firmId,role:'logo',created_by:actor.id,...stored};
  void trx.executionPromise.catch(()=>unlink(assetPath(stored.storage_key)).catch(()=>{}));
  await trx('uts_document_template_assets').insert(row);return row;
}
export async function currentPrintContext(trx:Knex.Transaction,actor:Actor,firmId:string,kind:PrintKind,data:Data,transientImages?:Record<string,Uint8Array>,resolveAssignment=true):Promise<PrintContext>{
  const firmRow=await trx('uts_business_records').where({id:firmId,kind:'firms'}).forUpdate().first();if(!firmRow)throw new WorkflowError('Firm not found.',404);
  const firm=JSON.parse(firmRow.data),saved=await trx('uts_firm_settings').where({firm_id:firmId}).forUpdate().first(),settings=saved?JSON.parse(saved.data):{},t=settings.templates?.[kind]??{};
  const legacy={layout:t.layout??'standard',fontFamily:t.fontFamily??settings.fontFamily??'Helvetica',accentColor:t.accentColor??settings.accentColor??'#c58b24',showPrice:t.showPrice===true,showTax:t.showTax===true,showTotals:t.showTotals===true,showQuantity:t.showQuantity!==false,showPo:t.showPo!==false,showRemarks:t.showRemarks!==false,showReceivedBy:t.showReceivedBy===true,showAuthorizedBy:t.showAuthorizedBy===true,header:t.header??'',footer:t.footer??'',receivedByLabel:t.receivedByLabel??'Received by',authorizedByLabel:t.authorizedByLabel??'Authorized by'} as Extract<PrintContext['rendering'],{mode:'legacy'}>['legacySettings'];
  let logo:Data|null=null;
  if(firm.logoDataUrl){
    if(transientImages){const bytes=Buffer.from(String(firm.logoDataUrl).split(',')[1]??'','base64');const id='preview-logo-'+byteHash(bytes).slice(0,32);transientImages[id]=bytes;logo={id,sha256:byteHash(bytes),media_type:String(firm.logoDataUrl).startsWith('data:image/png;')?'image/png':'image/jpeg'};}
    else logo=await logoAsset(trx,firmId,firm.logoDataUrl,actor);
  }
  let rendering:PrintContext['rendering']={mode:'legacy',legacySettings:legacy,builtinLayoutId:legacy.layout,layoutHash:builtinHash(legacy.layout,legacy.layout==='letterhead'?'legacy-pdfkit-v2':'legacy-pdfkit-v1'),rendererVersion:legacy.layout==='letterhead'?'legacy-pdfkit-v2':'legacy-pdfkit-v1',templateSchemaVersion:1};
  const dependencies:PrintContext['dependencies']=logo?[{identity:logo.id,sha256:logo.sha256,role:'logo',mediaType:logo.media_type,compatibilityVersion:'1'}]:[];
  const assignment=await trx('uts_document_template_assignments').where({owner_firm_id:firmId,document_kind:kind}).forUpdate().first();
  let selectedFont:string=legacy.fontFamily;let customFields:PrintContext['customFields'];let stationery:PrintContext['stationery'];
  const policy={showPrices:kind!=='delivery-challans'||legacy.showPrice,showTax:kind!=='delivery-challans'||legacy.showTax,showTotals:kind!=='delivery-challans'||legacy.showTotals};
  if(resolveAssignment&&assignment?.mode==='custom'){
    const version=await trx('uts_document_template_versions').where({id:assignment.version_id,owner_firm_id:firmId,document_kind:kind,validation_state:'render-validated'}).forUpdate().first();
    if(!version)throw new WorkflowError('Assigned custom template is unavailable. Correct the assignment; no layout fallback was used.',422);
    const layout=JSON.parse(version.canonical_json).content,validated=validateTemplate(layout,policy);
    if(!validated.success||hashTemplate(layout).sha256!==version.sha256)throw new WorkflowError('Assigned template integrity or visibility policy is invalid.',422);
    rendering={mode:'custom',publishedVersionId:version.id,publishedVersionOrdinal:version.ordinal,templateName:layout.name,templateHash:version.sha256,rendererVersion:rendererForSchema(layout.schemaVersion),templateSchemaVersion:layout.schemaVersion};selectedFont=layout.theme.fontFamily;stationery=layout.stationery?structuredClone(layout.stationery):undefined;customFields=captureCustomFields(layout,firm.customFields,data.customFields,(data.items??[]).map((i:Data)=>i.customFields));
    for(const id of assetIds(layout)){
      const asset=await trx('uts_document_template_assets').where({id,owner_firm_id:firmId}).forUpdate().first();if(!asset)throw new WorkflowError('Assigned template image is unavailable.',422);
      if(!dependencies.some(d=>d.identity===id))dependencies.push({identity:id,sha256:asset.sha256,role:asset.role,mediaType:asset.media_type,compatibilityVersion:'1'});
    }
  }
  dependencies.push({identity:selectedFont,sha256:fontHash(selectedFont),role:'builtin-font',mediaType:'application/x-pdfkit-builtin-font',compatibilityVersion:'1'});
  const base={contractVersion:1,fieldRegistryVersion:1,mode:'draft',provenance:{firmId,documentId:null,transactionId:null,recordSnapshotId:null,printSnapshotId:null,originalPrintSnapshotId:null,printRevision:null,capturedAt:new Date().toISOString(),historicalAppearanceUnknown:false,captureKind:'draft',parentPrintSnapshotId:null,reason:null},firm:{name:firm.name,address:firm.address||null,phone:firm.phone||null,email:firm.email||null,taxNumber:firm.taxNumber||null,...(firm.gstNumber?{gstNumber:firm.gstNumber}:{}),logo:logo?{assetId:logo.id,sha256:logo.sha256}:null},format:{currency:settings.currency??'PKR',moneyPlaces:settings.decimalPlaces??2,locale:'en-PK',timezone:settings.timezone??'Asia/Karachi'},policy,presentation:{header:legacy.header,footer:legacy.footer,receivedByLabel:legacy.receivedByLabel,authorizedByLabel:legacy.authorizedByLabel},dependencies,rendering,...(customFields?{customFields}:{}),...(stationery?{stationery}:{})} as PrintContext;
  return checkedContext(applyDocumentValues(base,kind,data));
}
export function checkedContext(input:unknown):PrintContext{const parsed=validatePrintContext(input);if(!parsed.success)throw new WorkflowError('Print context is invalid. Review the saved document data.',422,Object.fromEntries(parsed.errors.map(e=>[e.path,e.message])));return parsed.data;}
export async function loadPrintContext(db:DB,snapshotId:string){
  const row=await db('uts_document_print_snapshots').where({id:snapshotId}).forUpdate().first();if(!row)throw new WorkflowError('Print revision not found.',404);
  const context=checkedContext(JSON.parse(row.canonical_context).content);if(hashPrintContext(context).sha256!==row.context_hash)throw new WorkflowError('Print context integrity failure. Restore the exact snapshot.',409);
  if(context.provenance.printSnapshotId!==row.id||context.provenance.documentId!==row.document_id||context.provenance.firmId!==row.owner_firm_id||context.provenance.printRevision!==row.print_revision||context.document.kind!==row.document_kind||context.rendering.rendererVersion!==row.renderer_version)throw new WorkflowError('Print snapshot identity or renderer mismatch. Restore the exact snapshot.',409);
  return context;
}
export async function persistPrintContext(trx:Knex.Transaction,actor:Actor,context:PrintContext,assignmentProvenance:unknown=null){
  context=checkedContext(context);const p=context.provenance,id=p.printSnapshotId!;
  await trx('uts_document_print_snapshots').insert({id,document_id:p.documentId,owner_firm_id:p.firmId,document_kind:context.document.kind,print_revision:p.printRevision,parent_snapshot_id:p.parentPrintSnapshotId,record_snapshot_id:p.recordSnapshotId,capture_kind:p.captureKind,render_mode:context.rendering.mode,template_version_id:context.rendering.mode==='custom'?context.rendering.publishedVersionId:null,canonical_context:canonicalSerialize({serializationVersion:1,contentType:'print-context',content:context}),context_hash:hashPrintContext(context).sha256,contract_version:1,renderer_version:context.rendering.rendererVersion,assignment_provenance:assignmentProvenance?canonicalSerialize(assignmentProvenance):null,historical_appearance_unknown:p.historicalAppearanceUnknown,captured_by:actor.id,captured_at:new Date(p.capturedAt),reason:p.reason});
  for(const dep of context.dependencies.filter(d=>d.role!=='builtin-font')){
    const asset=await trx('uts_document_template_assets').where({id:dep.identity,owner_firm_id:p.firmId,sha256:dep.sha256}).forUpdate().first();if(!asset)throw new WorkflowError('Pinned image dependency is missing or changed.',422);
    await trx('uts_document_print_snapshot_assets').insert({snapshot_id:id,asset_id:dep.identity,owner_firm_id:p.firmId});
  }
  const artifactId=randomUUID();await trx('uts_document_pdf_artifacts').insert({id:artifactId,snapshot_id:id,state:'pending',attempt_count:0,engine_version:context.rendering.rendererVersion});
  const previous=await trx('uts_document_print_heads').where({document_id:p.documentId}).forUpdate().first();
  if(previous)await trx('uts_document_print_heads').where({document_id:p.documentId}).update({latest_snapshot_id:id,revision:p.printRevision});
  else await trx('uts_document_print_heads').insert({document_id:p.documentId,owner_firm_id:p.firmId,original_snapshot_id:p.captureKind==='first-save'?id:null,baseline_snapshot_id:p.captureKind==='legacy-baseline'?id:null,latest_snapshot_id:id,revision:p.printRevision});
  await audit(trx,actor,'studio.print_context_captured',p.documentId!,{firmId:p.firmId,snapshotId:id,artifactId,printRevision:p.printRevision,captureKind:p.captureKind});
  return {snapshotId:id,artifactId,printRevision:p.printRevision};
}
export async function captureDocumentPrint(trx:Knex.Transaction,id:string,kind:PrintKind,data:Data,actor:Actor,action:string,recordSnapshotId:string){
  if(!['created','updated','presentation updated'].includes(action))return;
  const head=await trx('uts_document_print_heads').where({document_id:id}).forUpdate().first();
  if(!head&&action!=='created')return; // explicit compatibility; never invent an original on an old edit
  await verifySavedFinancials(trx,id,kind,data);
  const previous=head?await loadPrintContext(trx,head.latest_snapshot_id):null;
  let context=previous?applyDocumentValues(previous,kind,data):await currentPrintContext(trx,actor,data.firmId,kind,data);
  if(previous?.rendering.mode==='custom'&&previous.rendering.templateSchemaVersion>=2){const version=await trx('uts_document_template_versions').where({id:previous.rendering.publishedVersionId}).first();const layout=JSON.parse(version.canonical_json).content;context.customFields=captureCustomFields(layout,{},data.customFields,(data.items??[]).map((i:Data)=>i.customFields),previous.customFields);}
  const snapshotId=randomUUID();context.mode='saved';context.provenance={...context.provenance,documentId:id,transactionId:kind==='quotations'?null:data.transactionId,recordSnapshotId,printSnapshotId:snapshotId,originalPrintSnapshotId:head?.original_snapshot_id??(head?null:snapshotId),printRevision:(head?.revision??0)+1,capturedAt:new Date().toISOString(),historicalAppearanceUnknown:head?!head.original_snapshot_id:false,captureKind:head?'edit':'first-save',parentPrintSnapshotId:head?.latest_snapshot_id??null,reason:null};
  if(previous&&!validateRevisionInheritance(previous,context).success)throw new WorkflowError('Print revision inheritance failed.',422);
  const savedAssignments=previous?[]:await trx('uts_document_template_assignments').where({owner_firm_id:data.firmId}).forUpdate().select('document_kind','mode','version_id','revision');
  const assignments=previous?null:kinds.map(document_kind=>savedAssignments.find(a=>a.document_kind===document_kind)??{document_kind,mode:'legacy',version_id:null,revision:0});
  return persistPrintContext(trx,actor,context,assignments);
}

export async function verifySavedFinancials(db:DB,id:string,kind:PrintKind,data:Data){
  const quotation=kind==='quotations',owner=await db(quotation?'uts_quotations':'uts_transactions').where({id:quotation?id:data.transactionId}).forUpdate().first();
  if(!owner)throw new WorkflowError('Canonical financial record is missing.',422);
  const same=(a:unknown,b:unknown)=>{try{return typeof a==='string'&&b!=null&&new Decimal(a).eq(String(b));}catch{return false;}};
  const lines=await db(quotation?'uts_quotation_lines':'uts_transaction_lines').where(quotation?{quotation_id:id}:{transaction_id:data.transactionId}).orderBy('position').forUpdate();
  if(!same(data.amount,owner.grand_total)||(!quotation&&(!same(data.subtotal,owner.subtotal)||!same(data.taxTotal,owner.tax_total)))||lines.length!==data.items?.length)throw new WorkflowError('Saved financial projections are inconsistent. Review the record; no values were repaired.',422);
  for(const [index,line] of lines.entries()){
    const item=data.items[index];if(item.description!==line.description||!same(item.quantity,line.quantity)||!same(item.price,line.unit_price)||!same(item.tax,line.tax_amount)||(!quotation&&!same(item.lineTotal,line.line_total)))throw new WorkflowError('Saved line values differ from their canonical DECIMAL records.',422);
    if(!quotation&&((item.taxRate==null)!==(line.tax_rate==null)||(item.taxRate!=null&&!same(String(item.taxRate),line.tax_rate))))throw new WorkflowError('Saved tax rate differs from its canonical DECIMAL record.',422);
  }
}
