import {createHash} from 'node:crypto';
import {Decimal} from 'decimal.js';
import type {Knex} from 'knex';
import {z} from 'zod';
import {billAdjustmentSections,calculateSectionedBillAdjustment,normalizeCommissionRate,type AdjustmentBill} from '../shared/bill-adjustment.js';
import {permitModule} from './module-permissions.service.js';
import {billFinancials,lockSettlements,writeReceipt} from './payment-settlement.service.js';
import {permit,validDate,WorkflowError,type Actor} from './workflow-policy.service.js';

export async function adjustmentBills(db:Knex.Transaction,actor:Actor,customerId:string,input:{page?:unknown;pageSize?:unknown}){
 await permitModule(db,actor,'customer-finance');await permitModule(db,actor,'payments');await permitModule(db,actor,'transactions');
 const paging=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(25)}).safeParse(input);
 if(!paging.success)throw new WorkflowError('Invalid bill page.');
 const {page,pageSize}=paging.data;
 const customer=await db('uts_business_records').where({id:customerId,kind:'customers'}).whereNull('deleted_at').first();
 if(!customer)throw new WorkflowError('Customer not found.',404);
 let canReadDefault=actor.role==='super_admin';
 const totals=db('uts_receipt_allocations as a').join('uts_receipts as r','r.id','a.receipt_id').whereNull('a.cancelled_at').where('r.state','Active').groupBy('a.transaction_id').select('a.transaction_id').sum({settled:'a.amount'});
 const query=db('uts_transactions as b').leftJoin(totals.as('s'),'s.transaction_id','b.id').where('b.customer_id',customerId).whereNull('b.deleted_at').whereRaw('b.grand_total > COALESCE(s.settled,0)');
 if(actor.role!=='super_admin'){
  const firms=await db('uts_user_firms').where({user_id:actor.id}),readable=firms.filter(f=>JSON.parse(f.permissions).includes('read')).map(f=>f.firm_id);query.whereIn('b.firm_id',readable);
  const associated=JSON.parse(customer.data).firmIds||[];canReadDefault=readable.length>0&&(!associated.length||associated.some((id:string)=>readable.includes(id)));
 }
 const count=await query.clone().count({total:'b.id'}).first();
 const rows=await query.clone().select('b.*').select(db.raw('COALESCE(s.settled,0) AS settled')).orderByRaw("JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.date')) ASC").orderBy('b.id').limit(pageSize).offset((page-1)*pageSize);
 const bills:AdjustmentBill[]=rows.map(row=>{const data=JSON.parse(row.data);return {id:row.id,billNo:data.billId,date:data.date,firm:data.firm,version:row.version,amountWithoutGst:row.subtotal,gst:row.tax_total,gross:row.grand_total,outstanding:new Decimal(row.grand_total).sub(row.settled).toFixed(2),partlySettled:new Decimal(row.settled).gt(0),sections:billAdjustmentSections(data.items,row.subtotal,row.tax_total,row.grand_total)};});
 let defaultCommissionRate:string|undefined;
 if(canReadDefault){try{defaultCommissionRate=normalizeCommissionRate(String(JSON.parse(customer.data).commissionRate??'0'));}catch{throw new WorkflowError('Correct this customer\'s default commission before adjusting bills.');}}
 return {bills,total:Number(count?.total||0),page,pageSize,defaultCommissionRate};
}

const schema=z.object({customerId:z.string().min(1).max(36),date:z.string().refine(validDate),method:z.enum(['Cash','Bank','Cheque','Other']),chequeDetails:z.string().max(2000).default(''),remarks:z.string().max(4000).default(''),clientRequestId:z.string().uuid(),bills:z.array(z.object({id:z.string().min(1).max(36),version:z.number().int().positive(),amountWithoutGst:z.string().max(30).regex(/^\d+(\.\d{1,2})?$/),gst:z.string().max(30).regex(/^\d+(\.\d{1,2})?$/),gross:z.string().max(30).regex(/^\d+(\.\d{1,2})?$/),commissionRate:z.string().max(30),sections:z.array(z.object({section:z.enum(['items','works']),amountWithoutGst:z.string().max(30),gst:z.string().max(30),gross:z.string().max(30),incomeTaxRate:z.enum(['5.5','11'])})).min(1).max(2).optional()})).min(1).max(50).refine(rows=>new Set(rows.map(r=>r.id)).size===rows.length,'Select each bill once.')});
export async function settleAdjustedBills(trx:Knex.Transaction,actor:Actor,input:unknown){
 await permitModule(trx,actor,'customer-finance');await permitModule(trx,actor,'payments','create');await permitModule(trx,actor,'transactions');
 const parsed=schema.safeParse(input);if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message);
 const data=parsed.data;await lockSettlements(trx);
 const rows=await trx('uts_transactions').whereIn('id',data.bills.map(b=>b.id)).orderBy('id').forUpdate();
 // Authorize every row before returning any financial/staleness information.
 for(const row of rows)await permit(trx,actor,row.firm_id);
 if(rows.length!==data.bills.length||rows.some(r=>r.deleted_at||r.customer_id!==data.customerId))throw new WorkflowError('Select active bills for this customer.');
 rows.sort((a,b)=>JSON.parse(a.data).date.localeCompare(JSON.parse(b.data).date)||a.id.localeCompare(b.id));
 const receipts=[];
 for(const row of rows){
  const quoted=data.bills.find(b=>b.id===row.id)!;
  if(row.version!==quoted.version||!new Decimal(row.subtotal).eq(quoted.amountWithoutGst)||!new Decimal(row.tax_total).eq(quoted.gst)||!new Decimal(row.grand_total).eq(quoted.gross))throw new WorkflowError('A selected bill changed. Close and reopen Adjust bills before saving.',409);
  let calculated;try{
   const sections=billAdjustmentSections(JSON.parse(row.data).items,row.subtotal,row.tax_total,row.grand_total);
   if(quoted.sections?JSON.stringify(quoted.sections)!==JSON.stringify(sections):sections.some(s=>s.section==='works'))throw new WorkflowError('Bill section deductions changed. Close and reopen Adjust bills before saving.',409);
   calculated=calculateSectionedBillAdjustment(sections,quoted.commissionRate);
  }catch(e){if(e instanceof WorkflowError)throw e;throw new WorkflowError((e as Error).message);}
  if(!new Decimal(calculated.totals.gross).eq(row.grand_total))throw new WorkflowError('Bill totals are inconsistent. Correct the bill before settling.',409);
  const hash=createHash('sha256').update(`${data.clientRequestId}:${row.id}`).digest('hex');
  const requestId=`${hash.slice(0,8)}-${hash.slice(8,12)}-5${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`;
  const existing=await trx('uts_receipt_requests').where({id:createHash('sha256').update(`${actor.id}:${requestId}`).digest('hex')}).forUpdate().first();
  const financials=await billFinancials(trx,row,true);
  if(!existing?.receipt_id&&!new Decimal(financials.outstandingAmount).eq(row.grand_total))throw new WorkflowError('A selected bill already has settlements. Reload and use the existing payment editor for partly settled bills.',409);
  const deductions=calculated.rows.flatMap(part=>{
   const works=part.section==='works',mixed=calculated.rows.length>1;
   return [...(works?[{category:'PST adjustment',amount:part.gst,remarks:'Full PST deduction on Works / Labor.'}]:[{category:'GST adjustment (4/5)',amount:part.gstAdjustment,remarks:'GST remainder after its 1/5 withholding share.'},{category:'W.H. tax (1/5 GST)',amount:part.withholdingTax,remarks:'Included in the total GST deduction, not deducted twice.'}]),
    {category:works?'Income tax (Works / Labor 11%)':mixed?'Income tax (Items 5.5%)':'Income tax',amount:part.incomeTax,remarks:`${part.incomeTaxRate}% of ${works?'Works / Labor':'Items'} gross amount.`},
    {category:mixed?`Commission (${works?'Works / Labor':'Items'})`:'Commission',amount:part.commission,remarks:`${part.commissionRate}% of ${works?'Works / Labor':'Items'} gross amount.`}];
  }).filter(d=>new Decimal(d.amount).gt(0));
  const billNo=JSON.parse(row.data).billId;
  const receipt=await writeReceipt(trx,actor,{customerId:data.customerId,date:data.date,method:data.method,chequeDetails:data.chequeDetails,remarks:`Bill adjustment ${billNo}. ${data.remarks}`.slice(0,4000),amount:calculated.totals.net,selectedBills:[row.id],deductions,clientRequestId:requestId});
  receipts.push({id:receipt.id,billNo,net:calculated.totals.net});
 }
 return {receipts};
}
