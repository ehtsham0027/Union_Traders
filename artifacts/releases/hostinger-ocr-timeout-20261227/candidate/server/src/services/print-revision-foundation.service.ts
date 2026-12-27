import {rendererForSchema} from '../shared/document-studio/stationery.js';
import {randomUUID} from 'node:crypto';
import type {Knex} from 'knex';
import {canonicalSerialize,validateTemplate,validateRevisionInheritance,kindSchema,type PrintContext} from '../shared/document-studio/index.js';
import {assetIds} from './document-studio-library.service.js';
import {byteHash} from './document-studio-storage.service.js';
import {hashTemplate} from './document-studio-hash.service.js';
import {loadPrintContext,lockPrintFirm,currentPrintContext,persistPrintContext,verifySavedFinancials,fontHash} from './print-context.service.js';
import {renderPrintContext} from './print-dispatcher.service.js';
import {admin,permit,audit,WorkflowError,type Actor} from './workflow-policy.service.js';

const reasonCheck=(reason:string)=>{if(typeof reason!=='string'||!reason.trim()||reason.length>500)throw new WorkflowError('A reason of at most 500 characters is required.',422);};
export async function lockedDocument(trx:Knex.Transaction,actor:Actor,id:string){
  const candidate=await trx('uts_business_records').where({id}).first();if(!candidate)throw new WorkflowError('Document not found.',404);
  await lockPrintFirm(trx,actor,JSON.parse(candidate.data).firmId);const fresh=await trx('uts_users').where({id:actor.id,active:true}).first();admin(fresh);
  const record=await trx('uts_business_records').where({id}).whereNull('deleted_at').forUpdate().first();if(!record||!kindSchema.safeParse(record.kind).success)throw new WorkflowError('Document not found.',404);return record;
}
/** Backend foundation only: no bulk operation, automatic invocation or HTTP/UI.
 * Phase 4 must supply the separately authorized plan/confirm/batch workflow. */
export async function captureExplicitBaseline(db:Knex,actor:Actor,id:string,expectedRecordSnapshotId:string,reason:string){
  reasonCheck(reason);
  return db.transaction(async trx=>{
    const record=await lockedDocument(trx,actor,id),data=JSON.parse(record.data);
    if(await trx('uts_document_print_heads').where({document_id:id}).first())throw new WorkflowError('This document already has preserved print history. No baseline was created.',409);
    const latest=await trx('uts_record_versions').where({record_id:id}).orderBy('id','desc').first();if(String(latest?.id??'')!==expectedRecordSnapshotId)throw new WorkflowError('The baseline source changed. Replan before capture.',409);
    await verifySavedFinancials(trx,id,record.kind,data);
    const context=await currentPrintContext(trx,actor,data.firmId,record.kind,data,undefined,false),snapshotId=randomUUID();context.mode='saved';
    context.provenance={...context.provenance,documentId:id,transactionId:record.kind==='quotations'?null:data.transactionId,recordSnapshotId:expectedRecordSnapshotId||null,printSnapshotId:snapshotId,originalPrintSnapshotId:null,printRevision:1,historicalAppearanceUnknown:true,captureKind:'legacy-baseline',reason};
    const result=await persistPrintContext(trx,actor,context);await audit(trx,actor,'studio.explicit_baseline_captured',id,{module:'document-studio',firmId:data.firmId,reason,snapshotId,before:{head:null},after:{head:await trx('uts_document_print_heads').where({document_id:id}).first(),snapshotId}});return result;
  });
}
export async function reapplicationContext(trx:Knex.Transaction,actor:Actor,id:string,versionId:string,expectedRevision:number,reason:string){
  const record=await lockedDocument(trx,actor,id),head=await trx('uts_document_print_heads').where({document_id:id}).forUpdate().first();if(!head||head.revision!==expectedRevision)throw new WorkflowError('Print revision changed. Reload and preview again.',409);
  const previous=await loadPrintContext(trx,head.latest_snapshot_id),version=await trx('uts_document_template_versions as v').join('uts_document_templates as t','t.id','v.template_id').where({'v.id':versionId,'v.owner_firm_id':head.owner_firm_id,'v.document_kind':record.kind,'v.validation_state':'render-validated'}).whereNull('t.archived_at').select('v.*').first();
  if(!version)throw new WorkflowError('Select an operational unarchived version owned by this firm and kind.',422);
  const layout=JSON.parse(version.canonical_json).content;if(!validateTemplate(layout,previous.policy).success||hashTemplate(layout).sha256!==version.sha256)throw new WorkflowError('Template is incompatible with the preserved policy.',422);
  const context=structuredClone(previous),snapshotId=randomUUID();context.rendering={mode:'custom',publishedVersionId:version.id,publishedVersionOrdinal:version.ordinal,templateName:layout.name,templateHash:version.sha256,rendererVersion:rendererForSchema(layout.schemaVersion),templateSchemaVersion:layout.schemaVersion};
  if(layout.stationery)context.stationery=structuredClone(layout.stationery);else delete context.stationery;
  context.dependencies=context.dependencies.filter(d=>d.role==='logo');
  for(const assetId of assetIds(layout)){
    const asset=await trx('uts_document_template_assets').where({id:assetId,owner_firm_id:head.owner_firm_id}).forUpdate().first();if(!asset)throw new WorkflowError('A pinned template dependency is missing.',422);
    if(!context.dependencies.some(d=>d.identity===assetId))context.dependencies.push({identity:assetId,sha256:asset.sha256,role:asset.role,mediaType:asset.media_type,compatibilityVersion:'1'});
  }
  context.dependencies.push({identity:layout.theme.fontFamily,sha256:fontHash(layout.theme.fontFamily),role:'builtin-font',mediaType:'application/x-pdfkit-builtin-font',compatibilityVersion:'1'});
  context.provenance={...previous.provenance,printSnapshotId:snapshotId,parentPrintSnapshotId:head.latest_snapshot_id,printRevision:head.revision+1,capturedAt:new Date().toISOString(),captureKind:'reapply',reason};
  if(!validateRevisionInheritance(previous,context).success)throw new WorkflowError('Reapplication must preserve commercial values, firm branding and formatting.',422);
  const {provenance,...stable}=context;return {context,confirmationHash:byteHash(canonicalSerialize({parentId:head.latest_snapshot_id,reason,context:stable}))};
}
export async function previewReapplication(db:Knex,actor:Actor,id:string,versionId:string,expectedRevision:number,reason:string){
  reasonCheck(reason);const plan=await db.transaction(trx=>reapplicationContext(trx,actor,id,versionId,expectedRevision,reason));
  const preview=await renderPrintContext(db,plan.context);return {...plan,previewBytes:preview.bytes};
}
/** Internal foundation; intentionally not exposed before Phase 4's confirmation UX. */
export async function applyExplicitReapplication(db:Knex,actor:Actor,id:string,versionId:string,expectedRevision:number,reason:string,confirmationHash:string,confirmed:boolean){
  if(confirmed!==true)throw new WorkflowError('Explicit confirmation is required.',422);
  const verified=await previewReapplication(db,actor,id,versionId,expectedRevision,reason);if(verified.confirmationHash!==confirmationHash)throw new WorkflowError('Preview inputs changed. Preview and confirm again.',409);
  return db.transaction(async trx=>{
    const current=await reapplicationContext(trx,actor,id,versionId,expectedRevision,reason);if(current.confirmationHash!==confirmationHash)throw new WorkflowError('Preview inputs changed. Preview again.',409);
    const beforeHead=await trx('uts_document_print_heads').where({document_id:id}).first();
    const result=await persistPrintContext(trx,actor,current.context);await audit(trx,actor,'studio.template_reapplied',id,{module:'document-studio',firmId:current.context.provenance.firmId,reason,versionId,before:{head:beforeHead},after:{head:await trx('uts_document_print_heads').where({document_id:id}).first(),snapshotId:current.context.provenance.printSnapshotId}});return result;
  });
}
