import type {Knex} from 'knex';
import {z} from 'zod';
import {permit,WorkflowError,type Actor} from './workflow-policy.service.js';
import {purchaseOrderContainsProduct} from './purchase-order-product.service.js';
const schema=z.object({page:z.coerce.number().int().min(1).max(1000000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(25),q:z.string().max(200).default(''),firmId:z.string().max(36).default(''),productId:z.string().max(36).default(''),status:z.enum(['','Uploaded','Processing','Review Required','Failed','Converted']).default(''),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),sort:z.enum(['createdAt','po','date','firm','customer','fileName','state','amount','billId']).default('createdAt'),direction:z.enum(['asc','desc']).default('desc'),unconverted:z.enum(['true','false']).default('false')});
export async function queryExtractions(db:Knex,actor:Actor,input:unknown){
 const parsed=schema.safeParse(input);if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message);const f=parsed.data;
 const query=db('uts_ocr_extractions as e').leftJoin('uts_firms as firm','firm.id','e.firm_id');
 query.whereNotExists(db('uts_business_records as retained_po').select('id').whereRaw('retained_po.id=e.po_record_id').whereNotNull('retained_po.deleted_at'));
 let readableFirmIds:string[]|null=null;
 if(actor.role!=='super_admin'){
   const access=await db('uts_user_firms').where({user_id:actor.id});const ids=access.filter(row=>JSON.parse(row.permissions).includes('read')).map(row=>row.firm_id);
   readableFirmIds=ids;
   query.where(function(){this.whereIn('e.firm_id',ids).orWhere(function(){this.whereNull('e.firm_id').where('e.created_by',actor.id);});});
 }
 if(f.firmId){await permit(db,actor,f.firmId);query.where('e.firm_id',f.firmId);}
 if(f.status)query.where('e.state',f.status);
 if(f.unconverted==='true')query.whereNull('e.bill_id').where('e.state','Review Required');
 if(f.from)query.where('e.po_date','>=',f.from);if(f.to)query.where('e.po_date','<=',f.to);
 if(f.q)query.where(function(){for(const field of ['e.file_name','e.po_number','e.customer','firm.name'])this.orWhere(field,'like',`%${f.q}%`);});
 if(f.productId){
   const record=await db('uts_business_records').where({id:f.productId,kind:'products'}).whereNull('deleted_at').first();
   const product=record?JSON.parse(record.data):null;
   if(!record||readableFirmIds&&(!readableFirmIds.length||product.firmIds?.length&&!product.firmIds.some((id:string)=>readableFirmIds!.includes(id))))throw new WorkflowError('Product not found.',404);
   const matchingIds:string[]=[];
   let cursor:string|undefined;
   // Use the same normalizer as OCR review; raw OCR lines are searchable even
   // before amounts are valid enough to populate the business-record snapshot.
   // Scope candidates before reading them, and process bounded batches.
   for(;;){
     const candidates=query.clone().leftJoin('uts_business_records as po','po.id','e.po_record_id')
       .select('e.id','e.result','e.review_data','e.bill_id','po.data as purchase_order_data').orderBy('e.id','asc').limit(200);
     if(cursor)candidates.where('e.id','>',cursor);
     const batch=await candidates;
     for(const row of batch)if(purchaseOrderContainsProduct(row,{id:record.id,name:product.name}))matchingIds.push(row.id);
     if(batch.length<200)break;
     cursor=batch[batch.length-1].id;
   }
   query.whereIn('e.id',matchingIds);
 }
 const count=await query.clone().count({count:'e.id'}).first();
 const columns={createdAt:'e.created_at',po:'e.po_number',date:'e.po_date',firm:'firm.name',customer:'e.customer',fileName:'e.file_name',state:'e.state',amount:'e.estimated_total',billId:'e.bill_id'};
 const rows=await query.select('e.*').select(db.raw("DATE_FORMAT(e.po_date,'%Y-%m-%d') AS reviewed_date")).orderBy(columns[f.sort],f.direction).orderBy('e.id','asc').limit(f.pageSize).offset((f.page-1)*f.pageSize);
 return {extractions:rows.map(row=>({id:row.id,recordId:row.po_record_id,fileName:row.file_name,billId:row.bill_id,firmId:row.firm_id,poNumber:row.po_number,date:row.reviewed_date,customer:row.customer,amount:row.estimated_total,state:row.state,error:row.error_message,createdAt:row.created_at,result:JSON.parse(row.result),review:row.review_data?JSON.parse(row.review_data):null})),total:Number(count?.count||0),page:f.page,pageSize:f.pageSize};
}
