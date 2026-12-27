import {backgrounds,upgradeV2ToV3,rendererForSchema} from '../shared/document-studio/stationery.js';
import {syntheticCustomFields,customValuesSchema,validCustomValue} from '../shared/document-studio/fixed-design.js';
import {FONT_LIMITS} from './studio-font.service.js';
import {upgradeV1ToV2} from '../shared/document-studio/fixed-design.js';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import type { Knex } from 'knex';
import { z } from 'zod';
import { admin, audit, permit, WorkflowError, type Actor } from './workflow-policy.service.js';
import { canonicalSerialize, inspectJson, validateTemplate, serializeTemplate, defaultPolicy, kindSchema, kinds, type TemplateLayout, type PrintKind, type TemplateMetadata } from '../shared/document-studio/index.js';
import { hashTemplate } from './document-studio-hash.service.js';
import { assetPath, byteHash, writeAsset, readAssetBytes } from './document-studio-storage.service.js';
import {currentPrintContext,fontHash} from './print-context.service.js';
import {runPdfWorker} from './studio-render-runner.service.js';
import {RENDER_LIMITS} from './studio-flow-renderer.service.js';
import {syntheticPrintContext,type PrintContext} from '../shared/document-studio/index.js';
import {lockMasters} from './master-registration.service.js';

const T='uts_document_templates',V='uts_document_template_versions',A='uts_document_template_assets',R='uts_document_template_asset_refs',D='uts_document_template_draft_asset_refs',S='uts_document_template_assignments',Q='uts_document_template_requests';
type DB=Knex|Knex.Transaction;
type Row=Record<string,any>;
export function parseLibraryInput<T>(schema:z.ZodType<T>,value:unknown):T {
  if(inspectJson(value).length)throw new WorkflowError('Unsafe or oversized JSON input.',422);
  const parsed=schema.safeParse(value);
  if(!parsed.success)throw new WorkflowError('Invalid Studio request.',422,Object.fromEntries(parsed.error.issues.slice(0,100).map(i=>[i.path.join('.'),'Invalid value.'])));
  return parsed.data;
}
async function currentActor(db:DB,actor:Actor,write=false) {
  const query=db('uts_users').where({id:actor.id,active:true});if(write)query.forUpdate();
  const fresh=await query.first();
  if(!fresh)throw new WorkflowError('Please sign in again.',401);
  if(write)admin(fresh);return fresh as Actor;
}
async function firm(db:DB,actor:Actor,id:string,lock=false) {
  await permit(db,actor,id);
  const query=db('uts_business_records').where({id,kind:'firms'}).whereNull('deleted_at');
  if(lock)query.forUpdate();
  if(!await query.first())throw new WorkflowError('Firm not found.',404);
  const typed=db('uts_firms').where({id});if(lock)typed.forUpdate();
  if(!await typed.first())throw new WorkflowError('Firm not found.',404);
}
async function lockedFirms(db:DB,actor:Actor,ids:string[]) {for(const id of [...new Set(ids)].sort())await firm(db,actor,id,true);}
async function policy(db:DB,firmId:string,kind:PrintKind) {
  if(kind!=='delivery-challans')return defaultPolicy(kind);
  const row=await db('uts_firm_settings').where({firm_id:firmId}).first();
  const options=row?JSON.parse(row.data).templates?.[kind]:null;
  return {showPrices:options?.showPrice===true,showTax:options?.showTax===true,showTotals:options?.showTotals===true};
}
async function layoutForFirm(db:DB,firmId:string,input:unknown) {
  const kind=kindSchema.safeParse((input as Row)?.documentKind);
  if(!kind.success)throw new WorkflowError('Invalid document kind.',422);
  if((input as Row)?.schemaVersion===3&&!await db.schema.hasColumn(A,'background_schema_version'))throw new WorkflowError('Phase 5B requires a separately authorized additive migration. V1/v2 remain available.',409);
  if((input as Row)?.schemaVersion===2&&!await db.schema.hasColumn(A,'metadata_json'))throw new WorkflowError('Phase 5A requires a separately authorized additive installation migration. V1 remains available.',409);
  const result=validateTemplate(input,await policy(db,firmId,kind.data));
  if(!result.success)throw new WorkflowError('Template validation failed.',422,Object.fromEntries(result.errors.map(e=>[e.path,e.message])));
  return result.data;
}
export function assetIds(layout:TemplateLayout):string[] {
  const ids=new Set<string>();
  const walk=(blocks:TemplateLayout['body'])=>{for(const b of blocks){if(b.type==='image'&&b.source.type==='asset')ids.add(b.source.assetId);if(b.type==='row')for(const c of b.columns)walk(c.blocks);}};
  walk(layout.body);walk(layout.bands.header.blocks);walk(layout.bands.footer.blocks);for(const e of [...(layout.design?.placements??[]),...(layout.design?.customElements??[])]){if(e.fontAssetId)ids.add(e.fontAssetId);if('boldFontAssetId' in e&&e.boldFontAssetId)ids.add(e.boldFontAssetId);}for(const b of backgrounds(layout.stationery))ids.add(b.assetId);return [...ids].sort();
}
function remap(layout:TemplateLayout,map:Record<string,string>) {
  const copy=structuredClone(layout);
  const walk=(blocks:TemplateLayout['body'])=>{for(const b of blocks){if(b.type==='image'&&b.source.type==='asset')b.source.assetId=map[b.source.assetId]??b.source.assetId;if(b.type==='row')for(const c of b.columns)walk(c.blocks);}};
  walk(copy.body);walk(copy.bands.header.blocks);walk(copy.bands.footer.blocks);for(const e of [...(copy.design?.placements??[]),...(copy.design?.customElements??[])]){if(e.fontAssetId)e.fontAssetId=map[e.fontAssetId]??e.fontAssetId;if('boldFontAssetId' in e&&e.boldFontAssetId)e.boldFontAssetId=map[e.boldFontAssetId]??e.boldFontAssetId;}for(const b of backgrounds(copy.stationery))b.assetId=map[b.assetId]??b.assetId;return copy;
}
async function dependencies(db:DB,firmId:string,layout:TemplateLayout) {
  const rows:Row[]=[],ids=assetIds(layout);let bytes=0,fontBytes=0,fontCount=0,backgroundBytes=0;
  if(ids.length>19)throw new WorkflowError('V1 print contexts support at most 19 image identities plus their font.',422);
  for(const id of ids) {
    const row=await db(A).where({id,owner_firm_id:firmId}).forUpdate().first();
    if(!row)throw new WorkflowError('A template image is missing or belongs to another firm. Upload or remap it.',422);
    if(row.role.startsWith('background-')){backgroundBytes+=row.byte_count;if(layout.schemaVersion!==3||backgroundBytes>16*1024*1024)throw new WorkflowError('Background dependency budget exceeded.',422);}else if(row.role==='font'){fontBytes+=row.byte_count;fontCount++;if(layout.schemaVersion<2||fontBytes>FONT_LIMITS.aggregateBytes||fontCount>FONT_LIMITS.perTemplate)throw new WorkflowError('Font dependency budget exceeded.',422);}else bytes+=row.byte_count;if(bytes>RENDER_LIMITS.imageBytes)throw new WorkflowError('Combined template images exceed 8 MiB.',422);rows.push(row);
  }
  for(const entry of [...(layout.design?.placements??[]),...(layout.design?.customElements??[])])for(const key of ['fontAssetId','boldFontAssetId'] as const){const id=key in entry?(entry as {fontAssetId?:string;boldFontAssetId?:string})[key]:undefined;if(id&&!rows.some(r=>r.id===id&&r.role==='font'&&r.media_type==='font/ttf'))throw new WorkflowError('Font reference must identify an owned inspected font.',422);}
  for(const b of backgrounds(layout.stationery)){const asset=rows.find(r=>r.id===b.assetId&&r.sha256===b.sha256&&r.role.startsWith('background-'));const metadata=asset?.metadata_json?JSON.parse(asset.metadata_json):null;if(!asset||!metadata?.pages?.[b.sourcePage-1])throw new WorkflowError('Background hash, ownership or source page mismatch.',422);}
  for(const row of rows)await readAssetBytes({storage_key:row.storage_key,sha256:row.sha256,byte_count:row.byte_count});return rows;
}
async function draftRefs(db:DB,template:Row,layout:TemplateLayout) {
  const assets=await dependencies(db,template.owner_firm_id,layout);
  await db(D).where({template_id:template.id}).delete();
  if(assets.length)await db(D).insert(assets.map(a=>({template_id:template.id,asset_id:a.id,owner_firm_id:template.owner_firm_id})));
}
function metadata(row:Row,author=true):TemplateMetadata{return {id:row.id,firmId:row.owner_firm_id,documentKind:row.document_kind,name:row.name,...(author?{draftRevision:row.draft_revision}:{}),metadataRevision:row.metadata_revision,archived:!!row.archived_at,...(row.updated_at?{updatedAt:new Date(row.updated_at).toISOString()}: {})};}
const conflict=()=>{throw new WorkflowError('The template or assignment changed. Reload before retrying.',409);};
export class DocumentStudioLibrary {
  constructor(private db:Knex){}
  async authoringContext(actor:Actor,firmId:string,kind:PrintKind){
    const a=await currentActor(this.db,actor,true);await firm(this.db,a,firmId);
    const columns=['id','role','sha256','media_type','width','height'];if(await this.db.schema.hasColumn(A,'metadata_json'))columns.push('metadata_json');
    const assets=await this.db(A).where({owner_firm_id:firmId}).orderBy('id').select(...columns);
    return {policy:await policy(this.db,firmId,kind),assets};
  }
  async getFirmFields(actor:Actor,id:string){const {row}=await this.owner(id,actor);const record=await this.db('uts_business_records').where({id:row.owner_firm_id}).first();return JSON.parse(record.data).customFields??{};}
  async setFirmFields(actor:Actor,id:string,values:unknown){
    const {row}=await this.owner(id,actor);return this.write(actor,[row.owner_firm_id],`firm-fields:${id}`,undefined,values,async(trx,a)=>{
      const layout=await layoutForFirm(trx,row.owner_firm_id,JSON.parse(row.draft_json)),parsed=parseLibraryInput(customValuesSchema,values),fields=layout.design?.fields.filter(f=>f.scope==='firm')??[];
      for(const [key,value] of Object.entries(parsed))if(!fields.some(f=>f.id===key&&validCustomValue(f,value)))throw new WorkflowError('Invalid firm custom field.',422);
      const record=await trx('uts_business_records').where({id:row.owner_firm_id}).forUpdate().first(),data=JSON.parse(record.data);data.customFields={...data.customFields,...parsed};await trx('uts_business_records').where({id:row.owner_firm_id}).update({data:JSON.stringify(data)});await audit(trx,a,'studio.firm_custom_fields_updated',row.owner_firm_id,{module:'document-studio',entity:'firm',before:JSON.parse(record.data),after:data});return {saved:true};
    });
  }
  async previewLayout(actor:Actor,firmId:string,input:unknown,profile='short'){
    const prepared=await this.write(actor,[firmId],'preview-layout',undefined,{},async(trx,a)=>{
      const layout=await layoutForFirm(trx,firmId,input),assets=await dependencies(trx,firmId,layout),images:Record<string,Uint8Array>={};
      const sample=syntheticPrintContext(layout.documentKind),item=sample.items[0];
      const data={number:'SYNTHETIC-PREVIEW',date:sample.document.date,status:'Draft',customer:'Synthetic preview customer',po:'SYNTHETIC-PO',items:[{description:item.description,quantity:item.quantity,price:item.unitPrice,tax:item.taxAmount,taxRate:item.taxRate,lineTotal:item.lineTotal}],subtotal:sample.totals.subtotal,taxTotal:sample.totals.tax,amount:sample.totals.grandTotal};
      const context=await currentPrintContext(trx,a,firmId,layout.documentKind,data,images,false);
      if(layout.stationery)context.stationery=structuredClone(layout.stationery);
      context.rendering={mode:'custom',publishedVersionId:'preview-only',publishedVersionOrdinal:1,templateName:layout.name,templateHash:hashTemplate(layout).sha256,rendererVersion:rendererForSchema(layout.schemaVersion),templateSchemaVersion:layout.schemaVersion};
      if(layout.design)context.customFields=syntheticCustomFields(layout.design,100);
      context.dependencies=context.dependencies.filter(d=>d.role==='logo');
      for(const asset of assets){images[asset.id]=await readAssetBytes({storage_key:asset.storage_key,sha256:asset.sha256,byte_count:asset.byte_count});if(!context.dependencies.some(d=>d.identity===asset.id))context.dependencies.push({identity:asset.id,sha256:asset.sha256,role:asset.role,mediaType:asset.media_type,compatibilityVersion:'1'});}
      context.dependencies.push({identity:layout.theme.fontFamily,sha256:fontHash(layout.theme.fontFamily),role:'builtin-font',mediaType:'application/x-pdfkit-builtin-font',compatibilityVersion:'1'});
      if(profile==='multipage')context.items=Array.from({length:100},(_,i)=>({...context.items[0],description:`Synthetic row ${i+1}: preview item`}));
      if(profile==='long-description')context.items=[{...context.items[0],description:'Synthetic long description '.repeat(80)}];
      return {layout,context,images};
    });return runPdfWorker({type:'custom',...prepared});
  }
  private async write<T>(actor:Actor,firmIds:string[],operation:string,key:string|undefined,payload:unknown,work:(trx:Knex.Transaction,a:Actor)=>Promise<T>):Promise<T> {
    if(key&&!/^[A-Za-z0-9_-]{16,80}$/.test(key))throw new WorkflowError('Use an opaque idempotency key of 16–80 characters.',422);
    return this.db.transaction(async trx=>{
      const a=await currentActor(trx,actor,true);await lockMasters(trx);await lockedFirms(trx,a,firmIds);
      const identity={actor_id:a.id,operation,key_hash:byteHash(key??'')},request_hash=byteHash(canonicalSerialize(payload));
      if(key){const previous=await trx(Q).where(identity).forUpdate().first();if(previous){if(previous.request_hash!==request_hash)conflict();return JSON.parse(previous.result_json) as T;}}
      const result=await work(trx,a);
      if(key)await trx(Q).insert({...identity,request_hash,result_json:canonicalSerialize(result)});
      return result;
    });
  }
  private async owner(id:string,actor:Actor,write=true) {
    const a=await currentActor(this.db,actor,write);
    const row=await this.db(T).where({id}).first();if(!row)throw new WorkflowError('Template not found.',404);
    await firm(this.db,a,row.owner_firm_id);return {row,actor:a};
  }
  async create(actor:Actor,firmId:string,input:unknown,key?:string,map:Record<string,string>={},manifest?:{assetId:string;sha256:string;role:string;mediaType:string;byteLength:number;width:number;height:number}[]) {
    return this.write(actor,[firmId],'create',key,{firmId,input,map,manifest:manifest??null},async(trx,a)=>{
      const sourceIds=assetIds(await layoutForFirm(trx,firmId,input));
      if(Object.keys(map).some(id=>!sourceIds.includes(id)))throw new WorkflowError('Asset remapping contains unused identities.',422);
      let layout=await layoutForFirm(trx,firmId,input);layout=remap(layout,map);layout=await layoutForFirm(trx,firmId,layout);
      if(manifest){
        if(manifest.length!==sourceIds.length||new Set(manifest.map(m=>m.assetId)).size!==sourceIds.length||manifest.some(m=>!sourceIds.includes(m.assetId)))throw new WorkflowError('Asset manifest does not match the template.',422);
        const assets=await dependencies(trx,firmId,layout);
        for(const entry of manifest){const asset=assets.find(a=>a.id===(map[entry.assetId]??entry.assetId));if(!asset||entry.sha256!==asset.sha256||entry.mediaType!==asset.media_type||entry.role!==asset.role||entry.byteLength!==asset.byte_count||entry.width!==asset.width||entry.height!==asset.height)throw new WorkflowError('Asset manifest integrity mismatch.',422);}
      }
      const row={id:randomUUID(),owner_firm_id:firmId,document_kind:layout.documentKind,name:layout.name,draft_json:canonicalSerialize(layout),draft_revision:1,metadata_revision:1,created_by:a.id,updated_by:a.id};
      await trx(T).insert(row);await draftRefs(trx,row,layout);await audit(trx,a,'studio.draft_created',row.id,{module:'document-studio',before:null,after:row,firmId});return metadata(row);
    });
  }
  async upgrade(actor:Actor,id:string,expectedRevision:number,key?:string,target:2|3=2){
    const {row}=await this.owner(id,actor);
    return this.write(actor,[row.owner_firm_id],`upgrade-v${target}:${id}`,key,{expectedRevision},async(trx,a)=>{
      const source=await trx(T).where({id}).forUpdate().first();if(source.draft_revision!==expectedRevision)conflict();
      const v1=await layoutForFirm(trx,row.owner_firm_id,JSON.parse(source.draft_json));if(target===2&&v1.schemaVersion!==1||target===3&&v1.schemaVersion!==2)throw new WorkflowError('Select the immediately preceding draft schema.',422);
      const layout=target===3?upgradeV2ToV3(v1):upgradeV1ToV2(v1);await layoutForFirm(trx,row.owner_firm_id,layout);layout.name=`${layout.name.slice(0,110)} v${target}`;
      const next={id:randomUUID(),owner_firm_id:row.owner_firm_id,document_kind:layout.documentKind,name:layout.name,draft_json:canonicalSerialize(layout),draft_revision:1,metadata_revision:1,created_by:a.id,updated_by:a.id};
      await trx(T).insert(next);await draftRefs(trx,next,layout);await audit(trx,a,`studio.v${target}_draft_upgraded`,next.id,{module:'document-studio',firmId:row.owner_firm_id,sourceId:id,sourceRevision:expectedRevision,before:null,after:next});return metadata(next);
    });
  }
  async list(actor:Actor,firmId:string,kind?:PrintKind,page=1,pageSize=25) {
    const a=await currentActor(this.db,actor);await firm(this.db,a,firmId);
    const query=this.db(T).where({owner_firm_id:firmId});if(kind)query.where({document_kind:kind});
    if(a.role!=='super_admin')query.whereExists(this.db(V).select('id').whereRaw('template_id = ??',[`${T}.id`]).where({validation_state:'render-validated'}));
    const count=await query.clone().count({count:'*'}).first();
    const rows=await query.orderBy('id').offset((page-1)*pageSize).limit(pageSize);
    const templates:TemplateMetadata[]=[];
    for(const row of rows){
      if(a.role==='super_admin')templates.push(metadata(row));
      else {const version=await this.db(V).where({template_id:row.id,validation_state:'render-validated'}).orderBy('ordinal','desc').first();templates.push(metadata({...row,name:JSON.parse(version.canonical_json).content.name},false));}
    }
    return {templates,total:Number(count?.count??0),page,pageSize};
  }
  async get(actor:Actor,id:string) {
    const {row,actor:a}=await this.owner(id,actor,false);
    const versions:Row[]=await this.db(V).where({template_id:id}).modify(q=>{if(a.role!=='super_admin')q.where({validation_state:'render-validated'});}).orderBy('ordinal');
    if(a.role!=='super_admin'&&!versions.length)throw new WorkflowError('Published template not found.',404);
    const visible=a.role==='super_admin'?row:{...row,name:JSON.parse(versions[versions.length-1].canonical_json).content.name};
    return {...metadata(visible,a.role==='super_admin'),...(a.role==='super_admin'?{layout:JSON.parse(row.draft_json)}:{}),versions:versions.map(v=>({id:v.id,ordinal:v.ordinal,sha256:v.sha256,validationState:v.validation_state,schemaVersion:v.schema_version,fieldRegistryVersion:v.registry_version}))};
  }
  async save(actor:Actor,id:string,expectedRevision:number,input:unknown,key?:string) {
    const {row}=await this.owner(id,actor);
    return this.write(actor,[row.owner_firm_id],`save:${id}`,key,{expectedRevision,input},async(trx,a)=>{
      const current=await trx(T).where({id}).forUpdate().first();if(current.archived_at)throw new WorkflowError('Archived templates cannot be edited. Copy the template.',409);
      if(current.draft_revision!==expectedRevision)conflict();
      const layout=await layoutForFirm(trx,row.owner_firm_id,input);if(layout.documentKind!==row.document_kind)throw new WorkflowError('Document kind cannot change.',422);
      await draftRefs(trx,current,layout);
      await trx(T).where({id}).update({draft_json:canonicalSerialize(layout),name:layout.name,draft_revision:expectedRevision+1,updated_by:a.id,updated_at:trx.fn.now()});
      await audit(trx,a,'studio.draft_updated',id,{module:'document-studio',before:{draft:JSON.parse(current.draft_json),revision:current.draft_revision},after:{draft:layout,revision:expectedRevision+1},firmId:row.owner_firm_id});return {draftRevision:expectedRevision+1};
    });
  }
  async validate(actor:Actor,id:string,expectedRevision:number) {
    const {row}=await this.owner(id,actor);
    return this.write(actor,[row.owner_firm_id],`validate:${id}`,undefined,{expectedRevision},async trx=>{
      const current=await trx(T).where({id}).forUpdate().first();if(current.draft_revision!==expectedRevision)conflict();
      const layout=await layoutForFirm(trx,row.owner_firm_id,JSON.parse(current.draft_json));await dependencies(trx,row.owner_firm_id,layout);
      return {valid:true,scope:'schema-policy-dependencies',renderValidated:false};
    });
  }
  /** Immutable persistence seam only. Candidates remain pending and cannot be activated.
   * Not mounted as an operational publishing API; Phase 3 must supply real PDF validation. */
  async stageVersion(actor:Actor,id:string,expectedRevision:number,reason:string,key?:string) {
    const {row}=await this.owner(id,actor);
    return this.write(actor,[row.owner_firm_id],`stage:${id}`,key,{expectedRevision,reason},async(trx,a)=>{
      if(!reason.trim()||reason.length>500)throw new WorkflowError('A reason is required.',422);
      const current=await trx(T).where({id}).forUpdate().first();if(current.archived_at)throw new WorkflowError('Archived templates cannot be published.',409);if(current.draft_revision!==expectedRevision)conflict();
      const layout=await layoutForFirm(trx,row.owner_firm_id,JSON.parse(current.draft_json)),assets=await dependencies(trx,row.owner_firm_id,layout);
      const last=await trx(V).where({template_id:id}).max({ordinal:'ordinal'}).first();
      const version={id:randomUUID(),template_id:id,owner_firm_id:row.owner_firm_id,document_kind:row.document_kind,ordinal:Number(last?.ordinal??0)+1,schema_version:layout.schemaVersion,registry_version:1,renderer_compatibility:rendererForSchema(layout.schemaVersion),validation_state:'pending',canonical_json:serializeTemplate(layout),sha256:hashTemplate(layout).sha256,published_by:a.id,reason};
      await trx(V).insert(version);if(assets.length)await trx(R).insert(assets.map(asset=>({version_id:version.id,asset_id:asset.id,owner_firm_id:row.owner_firm_id})));
      await audit(trx,a,'studio.version_staged',id,{module:'document-studio',firmId:row.owner_firm_id,versionId:version.id,reason,before:null,after:{...version,assetIds:assets.map(a=>a.id)}});return {id:version.id,ordinal:version.ordinal,sha256:version.sha256,validationState:'pending' as const};
    });
  }
  async publish(actor:Actor,id:string,expectedRevision:number,reason:string,key?:string) {
    const {row}=await this.owner(id,actor),operation=`publish:${id}`,payload={expectedRevision,reason};
    if(key&&await this.db(Q).where({actor_id:actor.id,operation,key_hash:byteHash(key)}).first())return this.write(actor,[row.owner_firm_id],operation,key,payload,async()=>{throw new WorkflowError('Publication retry changed.',409);});
    const fingerprint=async(trx:DB,current:Row,assets:Row[])=>byteHash(canonicalSerialize({draftRevision:current.draft_revision,layoutHash:hashTemplate(JSON.parse(current.draft_json)).sha256,policy:await policy(trx,row.owner_firm_id,row.document_kind),firm:(await trx('uts_business_records').where({id:row.owner_firm_id}).first()).data,settings:(await trx('uts_firm_settings').where({firm_id:row.owner_firm_id}).first())?.data??null,assets:assets.map(a=>({id:a.id,sha256:a.sha256,role:a.role,mediaType:a.media_type}))}));
    const prepared=await this.write(actor,[row.owner_firm_id],`prepare-publication:${id}`,undefined,payload,async(trx,a)=>{
      const current=await trx(T).where({id}).forUpdate().first();if(current.archived_at||current.draft_revision!==expectedRevision)conflict();
      const layout=await layoutForFirm(trx,row.owner_firm_id,JSON.parse(current.draft_json)),assets=await dependencies(trx,row.owner_firm_id,layout),images:Record<string,Uint8Array>={};
      const f=syntheticPrintContext(layout.documentKind),item=f.items[0];
      const data={number:'SYNTHETIC-VALIDATION',date:f.document.date,status:'Draft',customer:'Synthetic validation customer',po:'SYNTHETIC-PO',items:[{description:item.description,quantity:item.quantity,price:item.unitPrice,tax:item.taxAmount,taxRate:item.taxRate,lineTotal:item.lineTotal}],subtotal:f.totals.subtotal,taxTotal:f.totals.tax,amount:f.totals.grandTotal};
      const context=await currentPrintContext(trx,a,row.owner_firm_id,layout.documentKind,data,images,false);
      if(layout.stationery)context.stationery=structuredClone(layout.stationery);
      context.rendering={mode:'custom',publishedVersionId:'validation-only',publishedVersionOrdinal:1,templateName:layout.name,templateHash:hashTemplate(layout).sha256,rendererVersion:rendererForSchema(layout.schemaVersion),templateSchemaVersion:layout.schemaVersion};
      if(layout.design)context.customFields=syntheticCustomFields(layout.design,100);
      context.dependencies=context.dependencies.filter(d=>d.role==='logo');
      for(const asset of assets){images[asset.id]=await readAssetBytes({storage_key:asset.storage_key,sha256:asset.sha256,byte_count:asset.byte_count});if(!context.dependencies.some(d=>d.identity===asset.id))context.dependencies.push({identity:asset.id,sha256:asset.sha256,role:asset.role,mediaType:asset.media_type,compatibilityVersion:'1'});}
      context.dependencies.push({identity:layout.theme.fontFamily,sha256:fontHash(layout.theme.fontFamily),role:'builtin-font',mediaType:'application/x-pdfkit-builtin-font',compatibilityVersion:'1'});
      return {layout,context,images,fingerprint:await fingerprint(trx,current,assets)};
    });
    // Real PDF measurement/drawing/parsing outside all SQL locks, using the same
    // renderer and resource budgets as preview and preserved documents.
    await audit(this.db,actor,'studio.publication_validation_started',id,{firmId:row.owner_firm_id,draftRevision:expectedRevision,layoutHash:hashTemplate(prepared.layout).sha256});
    for(const scenario of ['short','multipage','tall'] as const){
      const context=structuredClone(prepared.context);
      if(scenario==='multipage')context.items=Array.from({length:100},(_,i)=>({...context.items[0],description:`Synthetic row ${i+1}: validated multipage text`}));
      if(scenario==='tall')context.items=[{...context.items[0],description:'Long synthetic description '.repeat(74)}];
      await runPdfWorker({type:'custom',layout:prepared.layout,context,images:prepared.images});
    }
    return this.write(actor,[row.owner_firm_id],operation,key,payload,async(trx,a)=>{
      const current=await trx(T).where({id}).forUpdate().first();if(current.archived_at||current.draft_revision!==expectedRevision)conflict();
      const layout=await layoutForFirm(trx,row.owner_firm_id,JSON.parse(current.draft_json)),assets=await dependencies(trx,row.owner_firm_id,layout);
      if(await fingerprint(trx,current,assets)!==prepared.fingerprint)conflict();
      const last=await trx(V).where({template_id:id}).max({ordinal:'ordinal'}).first();
      const version={id:randomUUID(),template_id:id,owner_firm_id:row.owner_firm_id,document_kind:row.document_kind,ordinal:Number(last?.ordinal??0)+1,schema_version:layout.schemaVersion,registry_version:1,renderer_compatibility:rendererForSchema(layout.schemaVersion),validation_state:'render-validated',canonical_json:serializeTemplate(layout),sha256:hashTemplate(layout).sha256,published_by:a.id,reason};
      await trx(V).insert(version);if(assets.length)await trx(R).insert(assets.map(asset=>({version_id:version.id,asset_id:asset.id,owner_firm_id:row.owner_firm_id})));
      await audit(trx,a,'studio.template_published',id,{module:'document-studio',firmId:row.owner_firm_id,versionId:version.id,reason,before:{latestPublished:await trx(V).where({template_id:id,validation_state:'render-validated'}).whereNot({id:version.id}).orderBy('ordinal','desc').first()??null},after:{...version,assetIds:assets.map(a=>a.id)},validationCases:['short','multipage','tall']});return {id:version.id,ordinal:version.ordinal,sha256:version.sha256,validationState:'render-validated'};
    });
  }
  async fromVersion(actor:Actor,id:string,versionId:string,expectedRevision:number,key?:string) {
    const {row}=await this.owner(id,actor);
    return this.write(actor,[row.owner_firm_id],`from-version:${id}`,key,{versionId,expectedRevision},async(trx,a)=>{
      const current=await trx(T).where({id}).forUpdate().first();if(current.archived_at||current.draft_revision!==expectedRevision)conflict();
      const version=await trx(V).where({id:versionId,template_id:id,owner_firm_id:row.owner_firm_id}).first();if(!version)throw new WorkflowError('Template version not found.',404);
      const layout=await layoutForFirm(trx,row.owner_firm_id,JSON.parse(version.canonical_json).content);await draftRefs(trx,current,layout);
      await trx(T).where({id}).update({draft_json:canonicalSerialize(layout),name:layout.name,draft_revision:expectedRevision+1,updated_by:a.id,updated_at:trx.fn.now()});
      await audit(trx,a,'studio.draft_from_version',id,{module:'document-studio',firmId:row.owner_firm_id,versionId,before:current,after:await trx(T).where({id}).first()});return {draftRevision:expectedRevision+1};
    });
  }
  async archive(actor:Actor,id:string,expectedMetadataRevision:number,reason:string,key?:string) {
    const {row}=await this.owner(id,actor);
    return this.write(actor,[row.owner_firm_id],`archive:${id}`,key,{expectedMetadataRevision,reason},async(trx,a)=>{
      const current=await trx(T).where({id}).forUpdate().first();if(current.metadata_revision!==expectedMetadataRevision||current.archived_at)conflict();
      const active=await trx(S).join(V,`${V}.id`,`${S}.version_id`).where({[`${V}.template_id`]:id}).first();
      if(active)throw new WorkflowError('Replace the active assignment before archiving.',409);
      await trx(T).where({id}).update({archived_at:trx.fn.now(),metadata_revision:expectedMetadataRevision+1,updated_by:a.id,updated_at:trx.fn.now()});
      await audit(trx,a,'studio.template_archived',id,{module:'document-studio',before:{archived:!!current.archived_at,revision:current.metadata_revision},after:{archived:true,revision:expectedMetadataRevision+1},firmId:row.owner_firm_id,reason});return {metadataRevision:expectedMetadataRevision+1,archived:true};
    });
  }
  async assignments(actor:Actor,firmId:string) {
    const a=await currentActor(this.db,actor);await firm(this.db,a,firmId);
    const rows=await this.db(S).where({owner_firm_id:firmId}).select('document_kind as documentKind','mode','version_id as publishedVersionId','revision','reason');
    return kinds.map(documentKind=>rows.find(r=>r.documentKind===documentKind)??{documentKind,mode:'legacy',publishedVersionId:null,revision:0,reason:null});
  }
  async assign(actor:Actor,firmId:string,kind:PrintKind,input:{mode:'legacy'|'custom';expectedRevision:number;reason:string;publishedVersionId?:string},key?:string) {
    return this.write(actor,[firmId],`assignment:${firmId}:${kind}`,key,input,async(trx,a)=>{
      const previous=await trx(S).where({owner_firm_id:firmId,document_kind:kind}).forUpdate().first();if((previous?.revision??0)!==input.expectedRevision)conflict();
      if(input.mode==='custom') {
        const version=await trx(V).join(T,`${T}.id`,`${V}.template_id`).where({[`${V}.id`]:input.publishedVersionId,[`${V}.owner_firm_id`]:firmId,[`${V}.document_kind`]:kind}).select(`${V}.*`,`${T}.archived_at`).first();
        if(!version||version.archived_at)throw new WorkflowError('Select an unarchived version owned by this firm and document kind.',422);
        if(version.validation_state!=='render-validated')throw new WorkflowError('Only an operational render-validated version can be assigned.',422);
        const layout=await layoutForFirm(trx,firmId,JSON.parse(version.canonical_json).content);
        if(hashTemplate(layout).sha256!==version.sha256)throw new WorkflowError('Published template integrity failure.',409);
        await dependencies(trx,firmId,layout);
      }
      const record={owner_firm_id:firmId,document_kind:kind,mode:input.mode,version_id:input.mode==='custom'?input.publishedVersionId!:null,revision:input.expectedRevision+1,updated_by:a.id,reason:input.reason};
      await trx(S).insert(record).onConflict(['owner_firm_id','document_kind']).merge({...record,updated_at:trx.fn.now()});
      await audit(trx,a,'studio.assignment_changed',firmId,{module:'document-studio',before:previous||null,after:record,firmId,kind,mode:input.mode,revision:record.revision,reason:input.reason});return {revision:record.revision,mode:record.mode};
    });
  }
  async upload(actor:Actor,firmId:string,role:string,bytes:Buffer,mediaType:string) {
    // Authorize before decoding or writing, then reauthorize under the ownership lock.
    const a=await currentActor(this.db,actor,true);await firm(this.db,a,firmId);
    if(!['logo','image','stamp','signature','font','background-pdf','background-image'].includes(role)||(role==='font')!==(mediaType==='font/ttf'))throw new WorkflowError('Invalid image role.',422);
    if(role==='font'&&!await this.db.schema.hasColumn(A,'metadata_json'))throw new WorkflowError('Font uploads require the explicitly authorized Phase 5A migration.',409);
    if((role==='background-pdf')!==(mediaType==='application/pdf')||role==='background-image'&&!['image/png','image/jpeg'].includes(mediaType))throw new WorkflowError('Background media and role mismatch.',422);
    if(role.startsWith('background-')&&!await this.db.schema.hasColumn(A,'background_schema_version'))throw new WorkflowError('Backgrounds require the separately authorized Phase 5B migration.',409);
    const inspected=role==='font'?await runPdfWorker({type:'font-inspect',bytes}):role.startsWith('background-')?await runPdfWorker({type:'background-inspect',bytes,mediaType}):null;
    const stored=await writeAsset(bytes,mediaType,inspected?.metadata);
    try{return await this.write(actor,[firmId],'asset-upload',undefined,{firmId,hash:stored.sha256},async(trx,user)=>{
      const row={id:randomUUID(),owner_firm_id:firmId,role,...stored,...(role.startsWith('background-')?{background_schema_version:1}:{}),created_by:user.id};await trx(A).insert(row);await audit(trx,user,'studio.asset_created',row.id,{module:'document-studio',firmId,before:null,after:row});
      return {id:row.id,role,mediaType,width:row.width,height:row.height,byteLength:row.byte_count,sha256:row.sha256};
    });}catch(error){await unlink(assetPath(stored.storage_key)).catch(()=>{});throw error;}
  }
  async asset(actor:Actor,id:string) {
    const a=await currentActor(this.db,actor);const row=await this.db(A).where({id}).first();if(!row)throw new WorkflowError('Asset not found.',404);
    await firm(this.db,a,row.owner_firm_id);
    if(a.role!=='super_admin'&&!await this.db(R).join(V,`${V}.id`,`${R}.version_id`).where({asset_id:id,validation_state:'render-validated'}).first())throw new WorkflowError('Published asset not found.',404);
    return {bytes:await readAssetBytes(row),mediaType:row.media_type};
  }
  async removeAsset(actor:Actor,id:string) {
    const a=await currentActor(this.db,actor,true);const row=await this.db(A).where({id}).first();if(!row)throw new WorkflowError('Asset not found.',404);
    // References take the same owner then asset locks; unlink only after commit.
    return this.write(a,[row.owner_firm_id],`asset-delete:${id}`,undefined,{id},async(trx,user)=>{
      const current=await trx(A).where({id}).forUpdate().first();if(!current)throw new WorkflowError('Asset not found.',404);
      if(await trx(R).where({asset_id:id}).first()||await trx(D).where({asset_id:id}).first()||await trx('uts_document_print_snapshot_assets').where({asset_id:id}).first())throw new WorkflowError('This asset is referenced. Replace draft references; published and saved print dependencies are retained.',409);
      if(await trx.schema.hasTable('uts_studio_plan_assets')&&await trx('uts_studio_plan_assets').where({asset_id:id}).first())throw new WorkflowError('This asset is retained by confirmation history.',409);
      // Delete row first, commit, and clean bytes afterward to avoid breaking data on rollback.
      await trx(A).where({id}).delete();await audit(trx,user,'studio.asset_deleted',id,{module:'document-studio',before:current,after:null,firmId:row.owner_firm_id});return {deleted:true,storageKey:row.storage_key};
    }).then(async result=>{await unlink(assetPath(result.storageKey)).catch(()=>{});return {deleted:true};});
  }
  async copy(actor:Actor,id:string,destinationFirmId:string,name:string,key?:string) {
    const {row}=await this.owner(id,actor);const createdFiles:string[]=[];
    try{return await this.write(actor,[row.owner_firm_id,destinationFirmId],`copy:${id}`,key,{destinationFirmId,name},async(trx,a)=>{
      const source=await trx(T).where({id}).forUpdate().first();let layout=JSON.parse(source.draft_json) as TemplateLayout;
      const assets=await dependencies(trx,row.owner_firm_id,layout),map:Record<string,string>={};
      for(const asset of assets) {
        const stored=await writeAsset(await readAssetBytes({storage_key:asset.storage_key,sha256:asset.sha256,byte_count:asset.byte_count}),asset.media_type,asset.metadata_json?JSON.parse(asset.metadata_json):undefined);createdFiles.push(stored.storage_key);const assetId=randomUUID();map[asset.id]=assetId;
        const copiedAsset={id:assetId,owner_firm_id:destinationFirmId,role:asset.role,...stored,created_by:a.id};await trx(A).insert(copiedAsset);await audit(trx,a,'studio.asset_copied',assetId,{module:'document-studio',firmId:destinationFirmId,sourceId:asset.id,before:null,after:copiedAsset});
      }
      layout=remap(layout,map);layout.name=name;layout=await layoutForFirm(trx,destinationFirmId,layout);
      const copy={id:randomUUID(),owner_firm_id:destinationFirmId,document_kind:layout.documentKind,name,draft_json:canonicalSerialize(layout),draft_revision:1,metadata_revision:1,created_by:a.id,updated_by:a.id};
      await trx(T).insert(copy);await draftRefs(trx,copy,layout);await audit(trx,a,'studio.template_copied',copy.id,{module:'document-studio',firmId:destinationFirmId,sourceId:id,before:null,after:{...copy,assetMap:map}});return metadata(copy);
    });}catch(error){await Promise.all(createdFiles.map(f=>unlink(assetPath(f)).catch(()=>{})));throw error;}
  }
  async export(actor:Actor,id:string,versionId?:string) {
    const {row}=await this.owner(id,actor);let layout=JSON.parse(row.draft_json) as TemplateLayout;
    if(versionId){const version=await this.db(V).where({id:versionId,template_id:id}).first();if(!version)throw new WorkflowError('Version not found.',404);layout=JSON.parse(version.canonical_json).content;}
    const assets=assetIds(layout).length?await this.db(A).whereIn('id',assetIds(layout)).where({owner_firm_id:row.owner_firm_id}):[];
    return {layout,assets:assets.map(a=>({assetId:a.id,role:a.role,mediaType:a.media_type,sha256:a.sha256,byteLength:a.byte_count,width:a.width,height:a.height}))};
  }
}
