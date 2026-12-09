import {normalizeOcr} from "../shared/ocr.js";
import { createHash,randomBytes } from 'node:crypto';
import {mkdir,writeFile,readFile,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import type {Knex} from 'knex';
import {privateDataDirectory} from './database-config.service.js';
import {extractPurchaseOrder,OcrError} from './ocr.service.js';
import {nextRecordId} from './record-id.service.js';
import {audit,permit,WorkflowError,totals,lineSchema,validDate,type Actor} from './workflow-policy.service.js';

export async function intakePdf(db:Knex,pdf:Buffer,fileName:string,actor:Actor,firmId:string,run=true) {
  if(!pdf.length||pdf.length>25*1024*1024||!pdf.subarray(0,1024).includes(Buffer.from('%PDF-')))throw new WorkflowError('Select a valid PDF no larger than 25 MB.');
  if(actor.role!=='super_admin'&&!firmId)throw new WorkflowError('Select a firm before uploading.');
  if(firmId){await permit(db,actor,firmId,'ocr');if(!await db('uts_business_records').where({id:firmId,kind:'firms'}).whereNull('deleted_at').first())throw new WorkflowError('Select an active firm.');}
  const checksum=createHash('sha256').update(pdf).digest('hex');
  let createdPath:string|null=null;
  let id:string;
  try{id=await db.transaction(async trx=>{
    await trx('uts_upload_identities').insert({checksum}).onConflict('checksum').merge({checksum:trx.raw('checksum')});
    const identity=await trx('uts_upload_identities').where({checksum}).forUpdate().first();
    const existing=identity.extraction_id?await trx('uts_ocr_extractions').where({id:identity.extraction_id}).first():null;
    if(existing){if(existing.firm_id)await permit(trx,actor,existing.firm_id,'ocr');else if(actor.role!=='super_admin'&&existing.created_by!==actor.id)throw new WorkflowError('This file is already retained by another user.',409);await trx('uts_upload_identities').where({checksum}).update({extraction_id:existing.id});return existing.id;}
    await mkdir(resolve(privateDataDirectory(),'uploads'),{recursive:true,mode:0o700});
    const path=`uploads/${randomBytes(24).toString('hex')}.pdf`;createdPath=path;
    await writeFile(resolve(privateDataDirectory(),path),pdf,{flag:'wx',mode:0o600});
    const next=await nextRecordId(trx,'extractions');
    const poRecordId=await nextRecordId(trx,"purchase-orders");
    await trx("uts_business_records").insert({id:poRecordId,kind:"purchase-orders",data:JSON.stringify({sourceExtractionId:next,number:"",date:"",customer:"",firmId:firmId||null,amount:null,status:"Uploaded",fileName})});
    await trx('uts_ocr_extractions').insert({id:next,po_record_id:poRecordId,file_name:fileName,result:'{}',created_by:actor.id,file_path:path,checksum,firm_id:firmId||null,state:'Uploaded'});
    await trx('uts_upload_identities').where({checksum}).update({extraction_id:next});
    await audit(trx,actor,'ocr.uploaded',next,{firmId:firmId||null});return next;
  });}catch(error){if(createdPath)await unlink(resolve(privateDataDirectory(),createdPath)).catch(()=>{});throw error;}
  if(!run){const row=await db('uts_ocr_extractions').where({id}).first();return {id,fileName:row.file_name,result:JSON.parse(row.result),state:row.state,billId:row.bill_id,size:pdf.length};}
  return processExtraction(db,id,actor,false);
}
export async function processExtraction(db:Knex,id:string,actor:Actor,retry:boolean) {
  const row=await db.transaction(async trx=>{
    const record=await trx('uts_ocr_extractions').where({id}).forUpdate().first();
    if(!record)throw new WorkflowError('Purchase order not found.',404);
    if(record.firm_id)await permit(trx,actor,record.firm_id,'ocr');else if(actor.role!=='super_admin'&&record.created_by!==actor.id)throw new WorkflowError('Access denied.',403);
    if(record.bill_id){if(!retry)return {...record,cached:true};throw new WorkflowError('This purchase order was already converted.',409);}
    if(record.state==='Processing'&&Date.now()-new Date(record.processing_started_at).getTime()<210000)throw new WorkflowError('This PDF is already processing. Refresh shortly.',409);
    if(!retry&&record.state==='Review Required')return {...record,cached:true};
    if(!record.file_path)throw new WorkflowError('The original PDF is unavailable. Upload it again.',404);
    await trx('uts_ocr_extractions').where({id}).update({state:'Processing',processing_started_at:trx.fn.now(),error_message:null});
    await syncPurchaseOrder(trx,id);
    await audit(trx,actor,'ocr.requested',id,{firmId:record.firm_id});return record;
  });
  if(row.cached)return {id,fileName:row.file_name,result:JSON.parse(row.result),state:row.state};
  try{
    const result=await extractPurchaseOrder(await readFile(resolve(privateDataDirectory(),row.file_path)),row.file_name);
    await db.transaction(async trx=>{await trx('uts_ocr_extractions').where({id}).update({state:'Review Required',result:JSON.stringify(result),error_message:null});await syncPurchaseOrder(trx,id);await trx('uts_ocr_attempts').insert({extraction_id:id,state:'Review Required',result:JSON.stringify(result)});await audit(trx,actor,'ocr.completed',id,{firmId:row.firm_id});});
    return {id,fileName:row.file_name,result,state:'Review Required'};
  }catch(error){const message=error instanceof OcrError?error.message:'PDF processing failed. Retry from Purchase Orders.';await db.transaction(async trx=>{await trx('uts_ocr_extractions').where({id}).update({state:'Failed',error_message:message});await syncPurchaseOrder(trx,id);await trx('uts_ocr_attempts').insert({extraction_id:id,state:'Failed',error_message:message});await audit(trx,actor,'ocr.failed',id,{firmId:row.firm_id});});throw error;}
}

export async function syncPurchaseOrder(trx:Knex.Transaction,id:string){
 const row=await trx('uts_ocr_extractions').where({id}).first();if(!row?.po_record_id)return;
 const result=normalizeOcr(JSON.parse(row.result)),draft=row.review_data?JSON.parse(row.review_data):null;
 const details=draft||result;let amount:string|null=null;
 const parsed=lineSchema.array().min(1).safeParse(details.items);
 if(parsed.success)try{amount=totals(parsed.data).amount;}catch{/* Unconfirmed evidence needs correction. */}
 const firm=row.firm_id?await trx('uts_firms').where({id:row.firm_id}).first():null;
 await trx('uts_ocr_extractions').where({id}).update({po_number:details.po?.slice(0,255)||null,po_date:validDate(details.date||'')?details.date:null,customer:details.customer?.slice(0,255)||null,estimated_total:amount});
 await trx('uts_business_records').where({id:row.po_record_id}).update({data:JSON.stringify({sourceExtractionId:id,fileName:row.file_name,number:details.po||'',po:details.po||'',date:details.date||'',customer:details.customer||'',firmId:row.firm_id,firm:firm?.name||'',status:row.bill_id?'Converted':row.state,amount,items:parsed.success?parsed.data:[],billId:row.bill_id}),updated_at:trx.fn.now()});
}
