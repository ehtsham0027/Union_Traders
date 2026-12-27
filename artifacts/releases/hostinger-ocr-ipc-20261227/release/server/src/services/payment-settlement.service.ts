import {planPayment} from '../shared/payment-allocation.js';
import {createHash,randomUUID} from 'node:crypto';
import {Decimal} from 'decimal.js';
import {z} from 'zod';
import type {Knex} from 'knex';
import {audit,permit,validDate,WorkflowError,type Actor,type Data} from './workflow-policy.service.js';
import {moduleGrants,permitModule,permitDeleted} from './module-permissions.service.js';

type DB=Knex|Knex.Transaction;
const amount=z.union([z.string(),z.number().finite()]).transform(String).refine(v=>/^\d+(\.\d{1,2})?$/.test(v)&&new Decimal(v).lte('1000000000000'),'Enter a nonnegative PKR amount with at most two decimals.').transform(v=>new Decimal(v).toFixed(2));
const schema=z.object({customerId:z.string().min(1).max(36),date:z.string().refine(validDate),method:z.enum(['Cash','Cheque','Bank','Other']),amount,chequeDetails:z.string().max(2000).default(''),remarks:z.string().max(4000).default(''),selectedBills:z.array(z.string().min(1).max(36)).max(500).refine(v=>new Set(v).size===v.length,'Select each bill once.').default([]),deductions:z.array(z.object({category:z.string().trim().min(1).max(120),amount:amount.refine(v=>new Decimal(v).gt(0),'Deduction amount must be positive.'),remarks:z.string().max(2000).default('')})).max(100).default([]),version:z.number().int().positive().optional(),clientRequestId:z.string().uuid().optional()});
const fixed=(v:Decimal.Value)=>new Decimal(v).toFixed(2);
const date=(v:any)=>v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10);
// Mutation reads after this mutex must use current=true: MariaDB repeatable-read
// snapshots may predate a competing receipt committed while waiting for the lock.
export async function lockSettlements(trx:Knex.Transaction){await trx('uts_settlement_lock').where({id:1}).forUpdate().first();}
export async function allocationTotals(db:DB,transactionId:string,current=false){
 const rows:Data[]=await db('uts_receipt_allocations').where({transaction_id:transactionId}).whereNull('cancelled_at').select('kind').sum({total:'amount'}).groupBy('kind').modify(q=>{if(current)q.forUpdate();});
 return {cash:fixed(String(rows.find(r=>r.kind==='Cash')?.total||0)),deductions:fixed(String(rows.find(r=>r.kind==='Deduction')?.total||0))};
}
export async function billFinancials(db:DB,row:Data,current=false){
 const a=await allocationTotals(db,row.id,current),total=new Decimal(row.grand_total),settled=new Decimal(a.cash).add(a.deductions),outstanding=row.deleted_at?new Decimal(0):Decimal.max(0,total.sub(settled));
 return {billTotal:total.toFixed(2),cashAllocated:a.cash,deductionsAllocated:a.deductions,outstandingAmount:outstanding.toFixed(2),settlementStatus:row.deleted_at?'Deleted':outstanding.isZero()?(settled.isZero()?'Settled':'Fully Settled'):settled.gt(0)?'Partially Settled':'Outstanding'};
}
export async function paymentTotals(db:DB,customerId:string){
 const receipts=await db('uts_receipts').where({customer_id:customerId,state:'Active'}).sum({total:'amount'}).first();
 const allocations:Data[]=await db('uts_receipt_allocations as a').join('uts_receipts as r','r.id','a.receipt_id').join('uts_transactions as b','b.id','a.transaction_id').where('r.customer_id',customerId).where('r.state','Active').whereNull('a.cancelled_at').whereNull('b.deleted_at').select('a.kind').sum({total:'a.amount'}).groupBy('a.kind');
 return paymentSummary(String(receipts?.total||0),allocations);
}
function paymentSummary(received:string,allocations:Data[]){
 const cash=new Decimal(received),cashAllocated=new Decimal(String(allocations.find(r=>r.kind==='Cash')?.total||0)),deductions=new Decimal(String(allocations.find(r=>r.kind==='Deduction')?.total||0));
 return {actualMoneyReceived:cash.toFixed(2),cashAllocated:cashAllocated.toFixed(2),deductionsAllocated:deductions.toFixed(2),unallocatedCash:cash.sub(cashAllocated).toFixed(2)};
}
export async function paymentTotalsForCustomers(db:DB,ids:string[]){
 const receipts:Data[]=await db('uts_receipts').whereIn('customer_id',ids).where('state','Active').select('customer_id').sum({total:'amount'}).groupBy('customer_id');
 const allocations:Data[]=await db('uts_receipt_allocations as a').join('uts_receipts as r','r.id','a.receipt_id').join('uts_transactions as b','b.id','a.transaction_id').whereIn('r.customer_id',ids).where('r.state','Active').whereNull('a.cancelled_at').whereNull('b.deleted_at').select('r.customer_id','a.kind').sum({total:'a.amount'}).groupBy('r.customer_id','a.kind');
 return new Map(ids.map(id=>[id,paymentSummary(String(receipts.find(r=>r.customer_id===id)?.total||0),allocations.filter(a=>a.customer_id===id))]));
}
async function snapshot(db:DB,id:string,current=false):Promise<{receipt:Data|undefined;billScopes:Data[];deductions:Data[];allocations:Data[]}>{
 const receipt=await db('uts_receipts').where({id}).modify(q=>{if(current)q.forUpdate();}).first();
 const billScopes=receipt?await db('uts_transactions').whereIn('id',JSON.parse(receipt.selected_bills)).select('id','firm_id as firmId','deleted_at as billDeletedAt').modify(q=>{if(current)q.forUpdate();}):[];
 return {receipt,billScopes,deductions:await db('uts_receipt_deductions').where({receipt_id:id}).orderBy('receipt_version').orderBy('entry_position').modify(q=>{if(current)q.forUpdate();}),allocations:await db('uts_receipt_allocations as a').join('uts_transactions as b','b.id','a.transaction_id').where('a.receipt_id',id).select('a.*','b.firm_id as firmId','b.deleted_at as billDeletedAt').orderBy('a.created_at').orderBy('a.id').modify(q=>{if(current)q.forUpdate();})};
}
async function authorizeBills(db:DB,actor:Actor,ids:string[]){
 if(!ids.length)return;
 await permitModule(db,actor,'transactions');
 for(const id of [...new Set(ids)].sort()){
  const bill=await db('uts_transactions').where({id}).first();if(!bill)throw new WorkflowError('Selected bill not found.',404);
  await permit(db,actor,bill.firm_id);await permitDeleted(db,actor,bill);
 }
}
async function reverseAllocations(trx:Knex.Transaction,id:string,reason:string,before:Data,allocations:Data[],after:Data){
 const reversalId=randomUUID();
 await trx('uts_receipt_reversals').insert({id:reversalId,receipt_id:id,reason,receipt_version:before.receipt.version,before_values:JSON.stringify(before),after_values:JSON.stringify(after)});
 if(allocations.length)await trx('uts_receipt_allocations').whereIn('id',allocations.map(a=>a.id)).whereNull('cancelled_at').update({cancelled_at:trx.fn.now(),reversal_id:reversalId});
 return reversalId;
}
export async function writeReceipt(trx:Knex.Transaction,actor:Actor,input:Data,id?:string,operation:'save'|'delete'|'dishonour'='save'){
 await permitModule(trx,actor,'payments',operation!=='save'?'delete':id?'edit':'create');
 await lockSettlements(trx);
 const old=id?await trx('uts_receipts').where({id}).forUpdate().first():null;
 if(id&&!old)throw new WorkflowError('Receipt not found.',404);
 const before=old?await snapshot(trx,id!,true):null;
 if(old){
  if((await readReceipt(trx,actor,id!,true)).restrictedBills)throw new WorkflowError('This receipt includes bill history outside your permissions.',403);
  // History can include bills removed from the latest selected set.
  await authorizeBills(trx,actor,[...JSON.parse(old.selected_bills),...before!.allocations.map(a=>a.transaction_id)]);
  if(operation!=='save'&&old.state!=='Active'){
   if(old.state===(operation==='dishonour'?'Dishonoured':'Reversed'))return readReceipt(trx,actor,id!,true);
   throw new WorkflowError('This receipt has already been reversed.',409);
  }
  if(old.state!=='Active')throw new WorkflowError('Only active receipts can be edited.',409);
  if(input.version!==old.version)throw new WorkflowError('Receipt changed. Reload before saving.',409);
 }
 if(operation!=='save'){
  if(operation==='dishonour'&&old.method!=='Cheque')throw new WorkflowError('Only cheque receipts can be dishonoured.');
  const next={state:operation==='dishonour'?'Dishonoured':'Reversed',version:old.version+1};
  const reversalId=await reverseAllocations(trx,id!,operation,before!,before!.allocations.filter(a=>!a.cancelled_at),next);
  await trx('uts_receipts').where({id}).update({...next,updated_at:trx.fn.now()});
  const after=await snapshot(trx,id!,true);
  await audit(trx,actor,`payment.${operation}`,id!,{module:'payments',entity:'receipt',before,after,reversalId,financialEffect:{accountDelta:old.amount,cashReversed:old.amount,deductionsReversed:fixed(before!.allocations.filter(a=>!a.cancelled_at&&a.kind==='Deduction').reduce<Decimal>((s,a)=>s.add(a.amount),new Decimal(0)))}});
  return readReceipt(trx,actor,id!,true);
 }
 const parsed=schema.safeParse(input);if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message);
 const data=parsed.data;
 if(old&&data.customerId!==old.customer_id)throw new WorkflowError('A saved receipt cannot change customer. Reverse it and create a new receipt.');
 if(!await trx('uts_business_records').where({id:data.customerId,kind:'customers'}).whereNull('deleted_at').first())throw new WorkflowError('Select an active customer.');
 if(new Decimal(data.amount).isZero()&&!data.deductions.length)throw new WorkflowError('Enter money received or a valid deduction.');
 await authorizeBills(trx,actor,data.selectedBills);
 let requestKey:string|undefined;
 if(!id){
  if(!data.clientRequestId)throw new WorkflowError('A save request ID is required.');
  requestKey=createHash('sha256').update(`${actor.id}:${data.clientRequestId}`).digest('hex');
  const hash=createHash('sha256').update(JSON.stringify({...data,selectedBills:[...data.selectedBills].sort(),clientRequestId:undefined,version:undefined})).digest('hex');
  await trx('uts_receipt_requests').insert({id:requestKey,request_hash:hash}).onConflict('id').merge({id:trx.raw('id')});
  const req=await trx('uts_receipt_requests').where({id:requestKey}).forUpdate().first();
  if(req.request_hash!==hash)throw new WorkflowError('This request ID was used with different payment details.',409);
  if(req.receipt_id)return readReceipt(trx,actor,req.receipt_id,true);
 }
 id=id||randomUUID();
 // A legacy display-order fallback cannot prove the original allocation order.
 // An exact round-trip must therefore retain its existing attribution/history.
 // Explicit content changes/reordering still create the normal new revision.
 if(old){
  const deductions=before!.deductions.filter(d=>d.receipt_version===old.revision);
  const previous={customerId:old.customer_id,date:date(old.entry_date),method:old.method,amount:fixed(old.amount),chequeDetails:old.cheque_details,remarks:old.remarks,selectedBills:JSON.parse(old.selected_bills),deductions:deductions.map(d=>({category:d.category,amount:fixed(d.amount),remarks:d.remarks}))};
  if(deductions.some(d=>d.order_source==='legacy-display')&&JSON.stringify(previous)===JSON.stringify({customerId:data.customerId,date:data.date,method:data.method,amount:data.amount,chequeDetails:data.chequeDetails,remarks:data.remarks,selectedBills:data.selectedBills,deductions:data.deductions})){
   await audit(trx,actor,'payment.unchanged',id,{module:'payments',entity:'receipt',before,after:before,financialEffect:{accountDelta:'0.00'}});
   return readReceipt(trx,actor,id,true);
  }
 }
 if(old)await reverseAllocations(trx,id,'edit',before!,before!.allocations.filter(a=>!a.cancelled_at),data);
 const bills=await trx('uts_transactions').whereIn('id',data.selectedBills).orderBy('id').forUpdate();
 if(bills.length!==data.selectedBills.length||bills.some(b=>b.deleted_at||b.customer_id!==data.customerId))throw new WorkflowError('Select active bills belonging to this customer.');
 bills.sort((a,b)=>String(JSON.parse(a.data).date).localeCompare(String(JSON.parse(b.data).date))||a.id.localeCompare(b.id));
 const capacities=new Map<string,Decimal>();
 for(const bill of bills)capacities.set(bill.id,new Decimal((await billFinancials(trx,bill,true)).outstandingAmount));
 const capacity=[...capacities.values()].reduce((s,a)=>s.add(a),new Decimal(0));
 const deductionTotal=data.deductions.reduce((s,d)=>s.add(d.amount),new Decimal(0));
 if(deductionTotal.gt(capacity))throw new WorkflowError('Deductions exceed the selected bills’ remaining capacity.');
 const next={customer_id:data.customerId,entry_date:data.date,method:data.method,amount:data.amount,cheque_details:data.method==='Cheque'?data.chequeDetails:'',remarks:data.remarks,selected_bills:JSON.stringify(data.selectedBills),version:(old?.version||0)+1,revision:(old?.revision||0)+1,state:'Active'};
 if(old)await trx('uts_receipts').where({id}).update({...next,updated_at:trx.fn.now()});else await trx('uts_receipts').insert({id,...next});
 const deductionIds:string[]=[];
 for(const [entry_position,deduction] of data.deductions.entries()){const deductionId=randomUUID();deductionIds.push(deductionId);await trx('uts_receipt_deductions').insert({id:deductionId,receipt_id:id,receipt_version:next.revision,entry_position,order_source:'submitted',...deduction});}
 const plan=planPayment(bills.map(b=>({id:b.id,date:JSON.parse(b.data).date,outstandingAmount:capacities.get(b.id)!.toFixed(2)})),data.amount,data.deductions);
 for(const a of plan.allocations)await trx('uts_receipt_allocations').insert({id:randomUUID(),receipt_id:id,receipt_version:next.revision,transaction_id:a.transactionId,deduction_id:a.deductionIndex===null?null:deductionIds[a.deductionIndex],kind:a.kind,amount:a.amount});
 if(requestKey)await trx('uts_receipt_requests').where({id:requestKey}).update({receipt_id:id});
 const after=await snapshot(trx,id,true);
 await audit(trx,actor,old?'payment.updated':'payment.created',id,{module:'payments',entity:'receipt',before,after,financialEffect:{accountDelta:new Decimal(old?.amount||0).sub(data.amount).toFixed(2),cashReceived:data.amount,deductions:deductionTotal.toFixed(2)}});
 return readReceipt(trx,actor,id,true);
}

export async function readReceipt(db:DB,actor:Actor,id:string,current=false){
 await permitModule(db,actor,'payments');
 const state=await snapshot(db,id,current);if(!state.receipt)throw new WorkflowError('Receipt not found.',404);
 const r=state.receipt,grants=await moduleGrants(db,actor),readable=new Set((await db('uts_user_firms').where({user_id:actor.id})).filter(f=>JSON.parse(f.permissions).includes('read')).map(f=>f.firm_id));
 const visible=(a:Data)=>actor.role==='super_admin'||grants.transactions?.includes('view')&&readable.has(a.firmId)&&(!a.billDeletedAt||grants['recycle-bin']?.includes('view'));
 const selections=JSON.parse(r.selected_bills) as string[];
 const selectedRows:Data[]=await db('uts_transactions').whereIn('id',selections).modify(q=>{if(current)q.forUpdate();});
 const reversals:Data[]=await db('uts_receipt_reversals').where({receipt_id:id}).orderBy('created_at').orderBy('id').modify(q=>{if(current)q.forUpdate();});
 const historicScopes:Data[]=reversals.flatMap(r=>JSON.parse(r.before_values).billScopes||[]);
 const historicalBills:Data[]=await db('uts_transactions').whereIn('id',historicScopes.map((b:Data)=>b.id)).modify(q=>{if(current)q.forUpdate();});
 const allVisible=historicalBills.every(b=>visible({firmId:b.firm_id,billDeletedAt:b.deleted_at}))&&state.allocations.every(visible)&&selectedRows.every(b=>visible({firmId:b.firm_id,billDeletedAt:b.deleted_at}))&&historicScopes.every(visible);
 const cash=state.allocations.filter(a=>!a.cancelled_at&&a.kind==='Cash').reduce<Decimal>((s,a)=>s.add(a.amount),new Decimal(0));
 return {id:r.id,customerId:r.customer_id,date:date(r.entry_date),method:r.method,amount:r.amount,chequeDetails:r.cheque_details,remarks:r.remarks,state:r.state,version:r.version,createdAt:r.created_at,selectedBills:allVisible?selections:[],deductions:state.deductions.filter(d=>d.receipt_version===r.revision),allocations:state.allocations.filter(visible),unallocatedCash:r.state==='Active'?new Decimal(r.amount).sub(cash).toFixed(2):'0.00',restrictedBills:!allVisible,reversals:allVisible?reversals:[]};
}
export async function listReceipts(db:DB,actor:Actor,customerId:string){
 await permitModule(db,actor,'payments');
 const ids=await db('uts_receipts').where({customer_id:customerId}).orderBy('entry_date','desc').orderBy('id');
 return Promise.all(ids.map(r=>readReceipt(db,actor,r.id)));
}

// Called under the same settlement lock and transaction as the canonical edit/delete.
export async function reconcileBill(trx:Knex.Transaction,actor:Actor,bill:Data,total:string,reason:string){
 const allocations=await trx('uts_receipt_allocations').where({transaction_id:bill.id}).whereNull('cancelled_at').orderBy('created_at').orderBy('id').forUpdate();
 let remaining=new Decimal(total);
 for(const a of allocations){
  const keep=Decimal.min(remaining,new Decimal(a.amount));remaining=remaining.sub(keep);
  if(keep.eq(a.amount))continue;
  const before=await snapshot(trx,a.receipt_id,true),released=new Decimal(a.amount).sub(keep).toFixed(2);
  const reversalId=await reverseAllocations(trx,a.receipt_id,reason,before,[a],{transactionId:bill.id,allocationId:a.id,retained:keep.toFixed(2),released});
  if(keep.gt(0))await trx('uts_receipt_allocations').insert({id:randomUUID(),receipt_id:a.receipt_id,receipt_version:a.receipt_version,transaction_id:a.transaction_id,deduction_id:a.deduction_id,kind:a.kind,amount:keep.toFixed(2)});
  // A bill change invalidates any already-open receipt edit form.
  await trx('uts_receipts').where({id:a.receipt_id}).increment('version',1).update({updated_at:trx.fn.now()});
  await audit(trx,actor,'payment.bill_reconciled',a.receipt_id,{module:'payments',entity:'receipt',firmId:bill.firm_id,before,after:await snapshot(trx,a.receipt_id,true),reversalId,financialEffect:{accountDelta:'0.00',releasedCash:a.kind==='Cash'?released:'0.00',cancelledDeduction:a.kind==='Deduction'?released:'0.00'}});
 }
}
