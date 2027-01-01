import {auditVisibility} from '../services/audit-query.service.js';
import {pdfFilename,pdfDisposition} from '../shared/pdf-filename.js';
import {permitModule,recordModule,moduleGrants,permitDeleted} from '../services/module-permissions.service.js';
import {billFinancials} from '../services/payment-settlement.service.js';
import express,{ Router } from 'express';
import type { Request,Response,NextFunction } from 'express';
import { getDatabase } from '../database/knex.js';
import { permit, resolveFirm, WorkflowError, audit,transactionSchema,totals,lineSchema } from '../services/workflow-policy.service.js';
import { renderPdf } from '../services/pdf.service.js';
import { snapshot } from '../services/transaction.service.js';
import { allocateNumber } from '../services/numbering.service.js';
import {z} from 'zod';
import {validateEditorSource,authorizeRetainedSource} from '../services/editor-metadata.service.js';
import {intakePdf} from '../services/ocr-intake.service.js';
import {temporaryPurchaseOrder,temporaryResponse,discardTemporaryPurchaseOrder} from '../services/temporary-purchase-order.service.js';
import {stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {privateDataDirectory} from '../services/database-config.service.js';
import {previewDocumentPdf,savedDocumentPdf} from '../services/document-print.service.js';
import {lockPrintFirm} from '../services/print-context.service.js';
import {runPdfWorker} from '../services/studio-render-runner.service.js';
import {idSchema} from '../shared/document-studio/primitives.js';
import {editorDefaults} from '../services/editor-defaults.service.js';
import {customFieldDefinitions} from '../services/studio-custom-fields.service.js';
const router=Router();
const handle=(fn:(req:Request,res:Response)=>Promise<void>)=>(req:Request,res:Response,next:NextFunction)=>{void fn(req,res).catch(next);};
router.get('/editor/defaults/:firmId',handle(async(req,res)=>{
 res.json({settings:await editorDefaults(await getDatabase(),res.locals.actor,String(req.params.firmId),String(req.query.kind??'bills'))});
}));
router.get('/editor/custom-fields',handle(async(req,res)=>{
 const input=z.object({firmId:z.string().min(1).max(36),documentKind:z.enum(['bills','invoices','delivery-challans','quotations']),documentId:z.string().max(36).optional()}).parse(req.query);
 const result=await customFieldDefinitions(await getDatabase(),res.locals.actor,input.firmId,input.documentKind,input.documentId);
 res.json({fields:result.fields.filter(f=>f.scope==='document'||f.scope==='item')});
}));
router.post('/editor/upload',express.raw({type:'application/pdf',limit:'25mb'}),handle(async(req,res)=>{
 if(!Buffer.isBuffer(req.body))throw new WorkflowError('Upload a PDF using application/pdf.');
 let name:string;try{name=decodeURIComponent(String(req.headers['x-file-name']||'purchase-order.pdf')).replace(/^.*[\\/]/,'').slice(0,255);}catch{throw new WorkflowError('Invalid file name.');}
 if(!name.toLowerCase().endsWith('.pdf'))throw new WorkflowError('Choose a PDF file.');
 res.json(await intakePdf(await getDatabase(),req.body,name,res.locals.actor,String(req.headers['x-firm-id']||''),false));
}));
router.get('/editor/sources/:id',handle(async(req,res)=>{
 const temporary=await temporaryPurchaseOrder(await getDatabase(),String(req.params.id),res.locals.actor);if(temporary){res.json({source:temporaryResponse(temporary)});return;}
 const db=await getDatabase();await permitModule(db,res.locals.actor,'purchase-orders');const row=await db('uts_ocr_extractions').where({id:req.params.id}).first();if(!row)throw new WorkflowError('Purchase order not found.',404);
 await authorizeRetainedSource(db,row,res.locals.actor);
 const size=row.file_path?(await stat(resolve(privateDataDirectory(),row.file_path)).catch(()=>null))?.size:undefined;
 res.json({source:{id:row.id,fileName:row.file_name,firmId:row.firm_id,size,billId:row.bill_id,state:row.state,result:JSON.parse(row.result),review:row.review_data?JSON.parse(row.review_data):null}});
}));
router.delete('/editor/sources/:id',handle(async(req,res)=>{
 await discardTemporaryPurchaseOrder(await getDatabase(),String(req.params.id),res.locals.actor);res.json({discarded:true});
}));
router.post('/editor/calculate',handle(async(req,res)=>{
 // Unsaved rows may not have a selected description yet. Validate every
 // numeric/tax field as usual; saving and PDF preview still require lineSchema.
 const calculationLine=lineSchema.extend({description:z.string().trim().max(2000).default('')});
 const schema=z.object({items:z.array(calculationLine).max(1000)});
 const parsed=schema.safeParse(req.body);if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message,400,Object.fromEntries(parsed.error.issues.map(i=>[i.path.join('.'),i.message])));
 res.json(totals(parsed.data.items));
}));
router.post('/editor/preview',handle(async(req,res)=>{
 const parsed=transactionSchema.extend({previewNumber:z.string().trim().min(1).max(180).optional(),previewBillNumber:z.string().trim().min(1).max(180).optional()}).safeParse(req.body);if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message,400,Object.fromEntries(parsed.error.issues.map(i=>[i.path.join('.'),i.message])));
 const kind=z.enum(['bills','invoices','delivery-challans','quotations']).safeParse(req.query.kind);if(!kind.success)throw new WorkflowError('Select a document preview.');
 const db=await getDatabase(),firm=await resolveFirm(db,parsed.data);await permit(db,res.locals.actor,firm.id,'print');
 await validateEditorSource(db,{...parsed.data,firmId:firm.id},res.locals.actor);
 // Display numbers are never allocated/reserved by preview. A bill override
 // must not become the related Invoice/DC number when switching preview tabs.
 const primary=kind.data==='bills'||kind.data==='quotations';
 const displayed=primary?(parsed.data.previewNumber||parsed.data.numberOverride):undefined;
 const defaults=displayed?null:await editorDefaults(db,res.locals.actor,firm.id,kind.data);
 const number=displayed||defaults?.numbering.find(row=>row.kind===kind.data)?.nextNumber;
 if(!number)throw new WorkflowError('The next document number is unavailable. Refresh the editor.',409);
 const data={...parsed.data,...totals(parsed.data.items),number,status:'Draft preview',documentRemarks:parsed.data.documentNotes?.[kind.data]};
 const result=await previewDocumentPdf(db,res.locals.actor,firm.id,kind.data,data,typeof req.query.documentId==='string'?req.query.documentId:undefined,parsed.data.previewBillNumber);
 res.set({'Cache-Control':'no-store','X-Print-Medium':result.printMedium,'X-Document-Layout':result.printLayout,'Content-Disposition':pdfDisposition(result.fileName,true)}).type('application/pdf').send(result.bytes);
}));

router.get('/documents/pdf',handle(async(req,res)=>{
  const ids=String(req.query.ids||'').split(',').filter(Boolean);
  if(!ids.length||ids.length>4||new Set(ids).size!==ids.length)throw new WorkflowError('Select one to four documents.');
  if(req.query.snapshotId!=null&&ids.length!==1)throw new WorkflowError('Use one document for snapshotId, or matching snapshotIds for combined output.',422);
  const snapshotIds=typeof req.query.snapshotIds==='string'?req.query.snapshotIds.split(','):[];
  if(snapshotIds.length&&(snapshotIds.length!==ids.length||!z.array(idSchema).max(4).safeParse(snapshotIds).success))throw new WorkflowError('Provide one valid snapshot identity for each selected document.',422);
  const db=await getDatabase(),documents:Buffer[]=[],filenames:string[]=[];let preservation='preserved',firstFirmId='';
  for(const [index,id] of ids.entries()){
    const row=await db('uts_business_records').where({id}).whereNull('deleted_at').first();
    if(!row||!['bills','invoices','delivery-challans','quotations'].includes(row.kind))throw new WorkflowError('Document not found.',404);
    await permitModule(db,res.locals.actor,recordModule(row.kind));
    const data=JSON.parse(row.data),firm=await resolveFirm(db,data);
    await permit(db,res.locals.actor,firm.id,req.query.inline==='true'?'print':'export');
    if(!firstFirmId)firstFirmId=firm.id;
    const result=await savedDocumentPdf(db,res.locals.actor,id,req.query.inline==='true'?'print':'export',String(req.query.selection||'latest'),snapshotIds[index]??(ids.length===1&&typeof req.query.snapshotId==='string'?req.query.snapshotId:undefined));
    if(result.state==='failed')throw new WorkflowError('PDF generation previously failed. Retry materialization for this revision after correcting its dependencies.',422);
    if(result.state!=='ready'){res.setHeader('Retry-After','2');res.status(202).json({state:'pending',artifactId:result.artifactId,snapshotId:result.snapshotId,message:'PDF generation is in progress. Retry this output request; do not save the document again.'});return;}
    if(result.preservation!=='preserved')preservation=result.preservation;documents.push(result.bytes);filenames.push(result.fileName);
  }
  const buffer=documents.length===1?documents[0]:(await runPdfWorker({type:'compose',members:documents})).bytes;
  await audit(db,res.locals.actor,'documents.pdf',ids.join(','),{firmId:firstFirmId,count:ids.length});
  res.setHeader('X-Print-Preservation',preservation);
  res.setHeader('Content-Disposition',pdfDisposition(pdfFilename(filenames.map(name=>name.slice(0,-4)).join('__')),req.query.inline==='true'));
  res.type('application/pdf').send(buffer);
}));
router.get('/transactions/:id',handle(async(req,res)=>{
  const db=await getDatabase();
  const row=await db('uts_transactions').where({id:req.params.id}).first();
  if(!row)throw new WorkflowError('Transaction not found.',404);
  await permit(db,res.locals.actor,row.firm_id);await permitDeleted(db,res.locals.actor,row);
  const linked=await db('uts_transaction_documents as td').join('uts_business_records as br','br.id','td.document_id').where('td.transaction_id',row.id).select('br.*');
  const documents=linked.map(r=>({...JSON.parse(r.data),id:r.id,kind:r.kind,deleted:!!r.deleted_at}));
  if(row.source_quotation_id){const q=await db('uts_business_records').where({id:row.source_quotation_id}).first();if(q)documents.push({...JSON.parse(q.data),id:q.id,kind:q.kind,deleted:!!q.deleted_at});}
  if(row.source_extraction_id){const p=await db('uts_ocr_extractions').where({id:row.source_extraction_id}).first();if(p?.file_path)documents.push({id:p.id,kind:'purchase-orders',number:row.po_number,fileName:p.file_name});}
  const versions=await db('uts_record_versions').where({transaction_id:row.id}).orderBy('id','desc');
  const ids=[row.id,...linked.map(r=>r.id)];
  const events=await db('uts_audit_events').where(function(){for(const id of ids)this.orWhere('summary','like',`%: ${id}`);}).orderBy('id','desc').limit(200);
  const grants=await moduleGrants(db,res.locals.actor);
  const visible=await auditVisibility(db,res.locals.actor),authorizedEvents=[];
  for(const event of events)if(await visible(event))authorizedEvents.push(event);
  res.json({transaction:{...JSON.parse(row.data),...await billFinancials(db,row),id:row.id,deleted:!!row.deleted_at},documents:documents.filter(d=>grants[recordModule(d.kind)]?.includes('view')&&(!d.deleted||grants['recycle-bin']?.includes('view'))),integrityIssue:linked.length!==3,versions:versions.map(v=>({...v,snapshot:JSON.parse(v.snapshot)})),events:authorizedEvents.map(({id,event_type,summary,created_at})=>({id,event_type,summary,created_at}))});
}));
router.patch('/records/:id/presentation',handle(async(req,res)=>{
  if(typeof req.body.remarks!=='string'||req.body.remarks.length>4000||req.body.number!=null&&(typeof req.body.number!=='string'||!req.body.number.trim()||req.body.number.length>180))throw new WorkflowError('Enter valid document remarks and number.');
  const db=await getDatabase();
  await db.transaction(async trx=>{
    const candidate=await trx('uts_business_records').where({id:req.params.id}).first();if(!candidate)throw new WorkflowError('Document not found.',404);
    await lockPrintFirm(trx,res.locals.actor,JSON.parse(candidate.data).firmId,'edit');
    const row=await trx('uts_business_records').where({id:req.params.id}).whereNull('deleted_at').forUpdate().first();
    if(!row||!['bills','invoices','delivery-challans','quotations'].includes(row.kind))throw new WorkflowError('Document not found.',404);
    const data=JSON.parse(row.data);await permit(trx,res.locals.actor,data.firmId,'edit');
    const old=data.number;
    if(req.body.number&&req.body.number!==old){await trx('uts_document_numbers').where({document_id:row.id}).update({document_id:null});data.number=await allocateNumber(trx,data.firmId,row.kind,row.id,req.body.number,res.locals.actor);}
    data.documentRemarks=req.body.remarks;
    await trx('uts_business_records').where({id:row.id}).update({data:JSON.stringify(data),updated_at:trx.fn.now()});
    await snapshot(trx,row.id,data,res.locals.actor,'presentation updated');
    await audit(trx,res.locals.actor,'document.presentation_updated',row.id,{firmId:data.firmId,previousNumber:old,number:data.number});
  });res.json({success:true});
}));
export default router;
