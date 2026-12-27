import {randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import type {Knex} from 'knex';
import {env} from '../config/env.js';
import {canonicalSerialize,type PrintContext,type PlanRequest,type StudioPlan} from '../shared/document-studio/index.js';
import {lockedDocument,reapplicationContext} from './print-revision-foundation.service.js';
import {currentPrintContext,verifySavedFinancials,persistPrintContext} from './print-context.service.js';
import {renderPrintContext} from './print-dispatcher.service.js';
import {byteHash} from './document-studio-storage.service.js';
import {admin,audit,WorkflowError,type Actor} from './workflow-policy.service.js';

const P='uts_studio_plans',I='uts_studio_plan_items';
const stable=(context:PrintContext)=>{const {provenance,...rest}=context;return rest;};
const token=(item:{id:string;source_hash:string})=>createHmac('sha256',env.APP_ENCRYPTION_KEY!).update(`studio-plan-v1:${item.id}:${item.source_hash}`).digest('hex');
async function access(db:Knex|Knex.Transaction,actor:Actor,planId?:string,lock=false){
  const q=db('uts_users').where({id:actor.id,active:true});if(lock)q.forUpdate();const a=await q.first();if(!a)throw new WorkflowError('Please sign in again.',401);admin(a);
  if(!planId)return null;
  const plan=await db(P).where({id:planId,actor_id:a.id}).first();if(!plan)throw new WorkflowError('Confirmation plan not found.',404);
  if(!await db('uts_business_records').where({id:plan.owner_firm_id,kind:'firms'}).whereNull('deleted_at').first())throw new WorkflowError('Firm is unavailable.',404);return plan;
}
async function prepare(trx:Knex.Transaction,actor:Actor,documentId:string,operation:string,reason:string,versionId?:string){
  const record=await lockedDocument(trx,actor,documentId),data=JSON.parse(record.data),head=await trx('uts_document_print_heads').where({document_id:documentId}).forUpdate().first();
  if(operation==='reapply'){
    if(!head)throw new WorkflowError('Capture an explicit baseline before reapplication.',409);
    const result=await reapplicationContext(trx,actor,documentId,versionId!,head.revision,reason);
    return {context:result.context,sourceHash:result.confirmationHash,revision:head.revision,firmId:data.firmId};
  }
  if(head)throw new WorkflowError('Preserved history already exists. No baseline can replace it.',409);
  await verifySavedFinancials(trx,documentId,record.kind,data);
  const latest=await trx('uts_record_versions').where({record_id:documentId}).orderBy('id','desc').first();
  const context=await currentPrintContext(trx,actor,data.firmId,record.kind,data,undefined,false),snapshotId=randomUUID();context.mode='saved';
  context.provenance={...context.provenance,documentId,transactionId:record.kind==='quotations'?null:data.transactionId,recordSnapshotId:latest?String(latest.id):null,printSnapshotId:snapshotId,originalPrintSnapshotId:null,printRevision:1,historicalAppearanceUnknown:true,captureKind:'legacy-baseline',reason};
  return {context,sourceHash:byteHash(canonicalSerialize({record:record.data,recordSnapshotId:latest?String(latest.id):null,context:stable(context)})),revision:0,firmId:data.firmId};
}
export async function getStudioPlan(db:Knex,actor:Actor,id:string):Promise<StudioPlan>{
  const plan=(await access(db,actor,id))!,items=await db(I).where({plan_id:id}).orderBy('ordinal');
  return {id,firmId:plan.owner_firm_id,operation:plan.operation,reason:plan.reason,expiresAt:new Date(new Date(plan.expires_at).getTime()||0).toISOString(),items:items.map(item=>({id:item.id,documentId:item.document_id,state:item.state,pageCount:item.page_count,previewSha256:item.preview_sha256,confirmationToken:token(item),reviewed:!!item.preview_reviewed,snapshotId:item.snapshot_id,error:item.error}))};
}
export async function createStudioPlan(db:Knex,actor:Actor,input:PlanRequest,key:string){
  await access(db,actor);if(!/^[A-Za-z0-9_-]{16,80}$/.test(key))throw new WorkflowError('An idempotency key is required.',422);
  const requestHash=byteHash(canonicalSerialize(input)),previous=await db(P).where({actor_id:actor.id,request_key:key}).first();
  if(previous){if(previous.request_hash!==requestHash)throw new WorkflowError('Idempotency key payload changed.',409);return getStudioPlan(db,actor,previous.id);}
  const prepared:{id:string;document_id:string;ordinal:number;context_json:string;context_sha256:string;source_hash:string;source_revision:number;template_version_id:string|null;state:string;preview_base64:string;preview_sha256:string;page_count:number;token_hash:string}[]=[];let totalBytes=0;
  for(const document of input.documents){
    const p=await db.transaction(trx=>prepare(trx,actor,document.documentId,input.operation,input.reason,document.publishedVersionId));
    if(p.firmId!==input.firmId)throw new WorkflowError('Every document must belong to the selected firm.',403);
    const pdf=await renderPrintContext(db,p.context);totalBytes+=pdf.bytes.length;if(pdf.bytes.length>8*1024*1024||totalBytes>32*1024*1024)throw new WorkflowError('Confirmation preview budget exceeded. Use a smaller batch.',422);
    const id=randomUUID(),item={id,document_id:document.documentId,ordinal:prepared.length,context_json:canonicalSerialize(p.context),context_sha256:byteHash(canonicalSerialize(p.context)),source_hash:p.sourceHash,source_revision:p.revision,template_version_id:document.publishedVersionId??null,state:'pending',preview_base64:pdf.bytes.toString('base64'),preview_sha256:byteHash(pdf.bytes),page_count:pdf.pages,token_hash:''};item.token_hash=byteHash(token(item));prepared.push(item);
  }
  const id=await db.transaction(async trx=>{
    await access(trx,actor,undefined,true);
    const retry=await trx(P).where({actor_id:actor.id,request_key:key}).forUpdate().first();if(retry){if(retry.request_hash!==requestHash)throw new WorkflowError('Idempotency key payload changed.',409);return retry.id;}
    // Recheck each source after expensive validation; no PDF rendering under locks.
    for(const item of prepared){const fresh=await prepare(trx,actor,item.document_id,input.operation,input.reason,item.template_version_id??undefined);if(fresh.sourceHash!==item.source_hash)throw new WorkflowError('Preview inputs changed. Create a new plan.',409);}
    const planId=randomUUID();await trx(P).insert({id:planId,owner_firm_id:input.firmId,actor_id:actor.id,operation:input.operation,request_key:key,request_hash:requestHash,reason:input.reason,created_at:new Date(),expires_at:new Date(Date.now()+30*60*1000)});
    for(const item of prepared){await trx(I).insert({...item,plan_id:planId});const context=JSON.parse(item.context_json) as PrintContext;for(const dep of context.dependencies.filter(d=>d.role!=='builtin-font'))await trx('uts_studio_plan_assets').insert({item_id:item.id,asset_id:dep.identity});}
    await audit(trx,actor,'studio.plan_created',planId,{firmId:input.firmId,operation:input.operation,documents:prepared.length,reason:input.reason,module:'document-studio',before:null,after:{id:planId,firmId:input.firmId,operation:input.operation,reason:input.reason,items:prepared.map(i=>({id:i.id,documentId:i.document_id,sourceHash:i.source_hash,contextHash:i.context_sha256,state:i.state}))}});return planId;
  });return getStudioPlan(db,actor,id);
}
export async function previewStudioPlan(db:Knex,actor:Actor,planId:string,itemId:string){
  return db.transaction(async trx=>{
    const plan=(await access(trx,actor,planId,true))!;if(!(new Date(plan.expires_at).getTime()>Date.now()))throw new WorkflowError('Plan expired. Create and review a new plan.',409);
    const item=await trx(I).where({id:itemId,plan_id:planId}).forUpdate().first();if(!item)throw new WorkflowError('Preview not found.',404);
    const bytes=Buffer.from(item.preview_base64,'base64');if(byteHash(bytes)!==item.preview_sha256)throw new WorkflowError('Plan preview integrity failed. Create a new plan.',409);
    await trx(I).where({id:itemId}).update({preview_reviewed:true});return bytes;
  });
}
export async function confirmStudioPlan(db:Knex,actor:Actor,planId:string,itemId:string,confirmationToken:string){
  try{return await db.transaction(async trx=>{
    const plan=(await access(trx,actor,planId,true))!,item=await trx(I).where({id:itemId,plan_id:planId}).forUpdate().first();if(!item)throw new WorkflowError('Plan item not found.',404);
    if(!/^[a-f0-9]{64}$/.test(confirmationToken)||!timingSafeEqual(Buffer.from(byteHash(confirmationToken),'hex'),Buffer.from(item.token_hash,'hex')))throw new WorkflowError('Invalid confirmation token.',403);
    if(item.state==='confirmed')return {snapshotId:item.snapshot_id};
    if(!(new Date(plan.expires_at).getTime()>Date.now()))throw new WorkflowError('Plan expired. Create and review a new plan.',409);
    if(!item.preview_reviewed)throw new WorkflowError('Review this document preview before confirmation.',409);
    const fresh=await prepare(trx,actor,item.document_id,plan.operation,plan.reason,item.template_version_id??undefined);
    if(fresh.sourceHash!==item.source_hash||fresh.revision!==item.source_revision)throw new WorkflowError('Document, template or appearance inputs changed. Create a new plan.',409);
    const context=JSON.parse(item.context_json) as PrintContext;if(byteHash(item.context_json)!==item.context_sha256||canonicalSerialize(stable(context))!==canonicalSerialize(stable(fresh.context))||byteHash(Buffer.from(item.preview_base64,'base64'))!==item.preview_sha256)throw new WorkflowError('Plan integrity failed. Create a new plan.',409);context.provenance.capturedAt=new Date().toISOString();
    // persistPrintContext creates the same durable pending artifact as ordinary saves.
    const beforeHead=await trx('uts_document_print_heads').where({document_id:item.document_id}).first();
    const result=await persistPrintContext(trx,actor,context);
    await trx(I).where({id:itemId}).update({state:'confirmed',snapshot_id:context.provenance.printSnapshotId,confirmed_at:new Date(),error:null});
    await audit(trx,actor,plan.operation==='baseline'?'studio.explicit_baseline_captured':'studio.template_reapplied',item.document_id,{firmId:plan.owner_firm_id,planId,itemId,reason:plan.reason,snapshotId:context.provenance.printSnapshotId,module:'document-studio',before:{head:beforeHead??null},after:{head:await trx('uts_document_print_heads').where({document_id:item.document_id}).first(),snapshotId:context.provenance.printSnapshotId,contextHash:item.context_sha256}});return {snapshotId:context.provenance.printSnapshotId,result};
  });}catch(error){if(error instanceof WorkflowError&&error.status===409)await db(I).where({id:itemId,plan_id:planId}).whereNot({state:'confirmed'}).whereExists(db(P).select('id').where({id:planId,actor_id:actor.id})).update({state:'conflict',error:error.message});throw error;}
}
