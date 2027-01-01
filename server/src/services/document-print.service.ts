import {commercialGridCopy} from './commercial-grid-print.service.js';
import type { Knex } from 'knex';
import {permitModule,recordModule,permitDeleted} from './module-permissions.service.js';
import { WorkflowError,permit,type Actor,type Data } from './workflow-policy.service.js';
import { loadPrintContext,currentPrintContext,applyDocumentValues,lockPrintFirm } from './print-context.service.js';
import { materializeArtifact } from './pdf-artifact.service.js';
import { renderPrintContext } from './print-dispatcher.service.js';
import { letterpadOptions, letterpadPdf } from './letterpad-print.service.js';
import {businessPdfFilename} from '../shared/pdf-filename.js';
import type { PrintKind,PrintContext,PrintHistoryResponse,PrintRevisionMetadata } from '../shared/document-studio/index.js';

export async function authorizedDocument(db:Knex,actor:Actor,id:string,action='read'){
  const fresh=await db('uts_users').where({id:actor.id,active:true}).first();if(!fresh)throw new WorkflowError('Please sign in again.',401);
  const row=await db('uts_business_records').where({id}).first();if(!row||!['bills','invoices','delivery-challans','quotations'].includes(row.kind))throw new WorkflowError('Document not found.',404);
  await permitModule(db,fresh,recordModule(row.kind));await permitDeleted(db,fresh,row);
  const data=JSON.parse(row.data);await permit(db,fresh,data.firmId,action);return {row,data};
}
export async function selectPrintSnapshot(db:Knex,id:string,selection='latest',snapshotId?:string){
  const head=await db('uts_document_print_heads').where({document_id:id}).first();
  if(!head){if(selection==='original'||snapshotId)throw new WorkflowError('No captured original exists for this pre-Studio test record. Compatibility output is not a recovered original.',409);return null;}
  if(!['latest','original'].includes(selection))throw new WorkflowError('Select original or latest, or an exact snapshot ID.',422);
  if(selection==='original'&&(!head.original_snapshot_id||(snapshotId&&snapshotId!==head.original_snapshot_id)))throw new WorkflowError('Original selection cannot be replaced by a latest, baseline or different revision.',409);
  const selected=snapshotId??(selection==='original'?head.original_snapshot_id:head.latest_snapshot_id);if(!selected)throw new WorkflowError('An original first-save revision is unavailable.',409);
  const snapshot=await db('uts_document_print_snapshots').where({id:selected,document_id:id,owner_firm_id:head.owner_firm_id}).first();if(!snapshot)throw new WorkflowError('Print revision not found.',404);return snapshot;
}
export async function savedDocumentPdf(db:Knex,actor:Actor,id:string,action='print',selection='latest',snapshotId?:string){
  const {row,data}=await authorizedDocument(db,actor,id,action);if(row.deleted_at)throw new WorkflowError('Restore this document before printing.',409);
  const selected=await selectPrintSnapshot(db,id,selection,snapshotId);
  const selectedContext=selected?await loadPrintContext(db,selected.id):null;
  const fileName=businessPdfFilename(row.kind,selectedContext?.document.number??data.number,selectedContext?.firm.name??data.firm);
  if(selection==='latest'&&!snapshotId&&selectedContext){const grid=await commercialGridCopy(db,actor,selectedContext,{transactionId:data.transactionId});if(grid)return {state:'ready' as const,bytes:grid.bytes,preservation:'layout-copy' as const,snapshotId:selected!.id,fileName};}
  // Original/exact-revision requests always retain their original designed PDF.
  const paper=selection==='latest'&&!snapshotId?await letterpadOptions(db,data.firmId,row.kind):null;
  if(paper&&selectedContext&&selected){const result=await letterpadPdf(selectedContext,paper);return {state:'ready' as const,bytes:result.bytes,preservation:'letterpad-copy' as const,snapshotId:selected.id,fileName};}
  if(selected){const artifact=await materializeArtifact(db,selected.id,actor,false,action);return {...artifact,preservation:'preserved' as const,snapshotId:selected.id,fileName};}
  const images:Record<string,Uint8Array>={};
  const context=await db.transaction(async trx=>{await lockPrintFirm(trx,actor,data.firmId);return currentPrintContext(trx,actor,data.firmId,row.kind,data,images,false);});
  const grid=await commercialGridCopy(db,actor,context,{transactionId:data.transactionId,rows:data.items});if(grid)return {state:'ready' as const,bytes:grid.bytes,preservation:'layout-copy' as const,snapshotId:null,fileName};
  const result=paper?await letterpadPdf(context,paper):await renderPrintContext(db,context,images);return {state:'ready' as const,bytes:result.bytes,preservation:paper?'letterpad-copy' as const:'compatibility-appearance-unknown' as const,snapshotId:null,fileName};
}
export async function previewDocumentPdf(db:Knex,actor:Actor,firmId:string,kind:PrintKind,data:Data,documentId?:string,previewBillNumber?:string){
  await permitModule(db,actor,kind==='quotations'?'quotations':'transactions');
  const images:Record<string,Uint8Array>={};let inherited:PrintContext|undefined,transactionId:string|undefined;
  if(documentId){
    const source=await authorizedDocument(db,actor,documentId,'print');if(source.data.firmId!==firmId)throw new WorkflowError('The saved document belongs to a different firm.',403);
    transactionId=source.data.transactionId;let targetId=documentId;
    if(source.row.kind!==kind){const link=source.data.transactionId?await db('uts_transaction_documents').where({transaction_id:source.data.transactionId,kind}).first():null;if(!link)throw new WorkflowError('Related document not found.',404);targetId=link.document_id;}
    const selected=await selectPrintSnapshot(db,targetId);if(selected){const previous=await loadPrintContext(db,selected.id);inherited=applyDocumentValues(previous,kind,{...data,number:previous.document.number,status:previous.document.status});inherited.mode='draft';inherited.provenance={...previous.provenance,documentId:null,transactionId:null,recordSnapshotId:null,printSnapshotId:null,originalPrintSnapshotId:null,printRevision:null,capturedAt:new Date().toISOString(),historicalAppearanceUnknown:false,captureKind:'draft',parentPrintSnapshotId:null,reason:null};}
  }
  const context=inherited??await db.transaction(async trx=>{await lockPrintFirm(trx,actor,firmId);return currentPrintContext(trx,actor,firmId,kind,data,images,!documentId);});
  const grid=await commercialGridCopy(db,actor,context,{transactionId,previewBillNumber,allowTentativeBill:!documentId,rows:data.items});
  if(grid)return {...grid,fileName:businessPdfFilename(kind,context.document.number,context.firm.name)};
  const paper=await letterpadOptions(db,firmId,kind);
  const result=paper?await letterpadPdf(context,paper):await renderPrintContext(db,context,images);
  return {...result,printMedium:paper?'preprinted' as const:'designed' as const,fileName:businessPdfFilename(kind,context.document.number,context.firm.name),printLayout:'assigned' as const};
}
export async function printHistory(db:Knex,actor:Actor,id:string):Promise<PrintHistoryResponse>{
  await authorizedDocument(db,actor,id);
  const head=await db('uts_document_print_heads').where({document_id:id}).first();
  const rows=await db('uts_document_print_snapshots as s').join('uts_document_pdf_artifacts as a','a.snapshot_id','s.id').where('s.document_id',id).orderBy('s.print_revision').select('s.id as snapshotId','s.print_revision as printRevision','s.capture_kind as captureKind','s.template_version_id as templateVersionId','s.context_hash as contextHash','s.captured_at as capturedAt','s.historical_appearance_unknown as historicalAppearanceUnknown','a.id as artifactId','a.state','a.attempt_count as attempts','a.error_code as errorCode','a.pdf_sha256 as sha256','a.page_count as pages');
  const revisions:PrintRevisionMetadata[]=[];
  for(const row of rows){const context=await loadPrintContext(db,row.snapshotId),r=context.rendering;revisions.push({...row,capturedAt:context.provenance.capturedAt,historicalAppearanceUnknown:!!row.historicalAppearanceUnknown,rendererVersion:r.rendererVersion,templateName:r.mode==='custom'?r.templateName:r.builtinLayoutId,templateOrdinal:r.mode==='custom'?r.publishedVersionOrdinal:null,templateHash:r.mode==='custom'?r.templateHash:r.layoutHash});}
  return {documentId:id,originalSnapshotId:head?.original_snapshot_id??null,latestSnapshotId:head?.latest_snapshot_id??null,baselineSnapshotId:head?.baseline_snapshot_id??null,preservation:head?'preserved':'compatibility-appearance-unknown',revisions};
}
