import {paymentTotals,paymentTotalsForCustomers,billFinancials} from './payment-settlement.service.js';
import {randomUUID,createHash} from 'node:crypto';
import {Decimal} from 'decimal.js';
import {z} from 'zod';
import type {Knex} from 'knex';
import {audit,validDate,WorkflowError,type Actor,type Data} from './workflow-policy.service.js';
import {permitModule} from './module-permissions.service.js';
const money=z.union([z.string(),z.number().finite()]).transform(String).refine(v=>/^-?\d+(\.\d{1,2})?$/.test(v)&&new Decimal(v).abs().lte('1000000000000'),'Enter a PKR amount with at most two decimal places.').transform(v=>new Decimal(v).toFixed(2));
export const openingSchema=z.object({openingBalance:money.default('0.00'),openingBalanceDate:z.string().refine(validDate),openingVersion:z.number().int().min(0).optional()});
const advanceSchema=z.object({customerId:z.string().min(1).max(36),date:z.string().refine(validDate),amount:money.refine(v=>new Decimal(v).gt(0),'Advance amount must be positive.'),remarks:z.string().max(4000).default(''),version:z.number().int().positive().optional(),clientRequestId:z.string().uuid().optional()});
export function billSettlement(total:string,deleted=false) {
  return {billTotal:new Decimal(total).toFixed(2),outstandingAmount:deleted?'0.00':new Decimal(total).toFixed(2),settlementStatus:deleted?'Deleted':new Decimal(total).isZero()?'Settled':'Outstanding'};
}
export async function saveOpening(trx:Knex.Transaction,customerId:string,input:Data,actor:Actor) {
  if(input.openingBalance===undefined&&input.openingBalanceDate===undefined)return;
  await permitModule(trx,actor,'customer-finance','edit');
  const old=await trx('uts_customer_openings').where({customer_id:customerId}).forUpdate().first();
  const parsed=openingSchema.safeParse({...input,openingBalance:input.openingBalance===undefined?old?.amount:input.openingBalance,openingBalanceDate:input.openingBalanceDate===undefined?(old?dateText(old.entry_date):undefined):input.openingBalanceDate});if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message);
  if(old&&parsed.data.openingVersion!==old.version)throw new WorkflowError('Opening balance changed. Reload the customer before saving.',409);
  const next={amount:parsed.data.openingBalance,entry_date:parsed.data.openingBalanceDate,version:(old?.version||0)+1};
  await trx('uts_customer_openings').insert({customer_id:customerId,...next}).onConflict('customer_id').merge({...next,updated_at:trx.fn.now()});
  await audit(trx,actor,'customer.opening_changed',customerId,{module:'customer-finance',entity:'customer-opening',before:old?{amount:old.amount,date:old.entry_date,version:old.version}:null,after:next});
}
export async function customerFinance(db:Knex|Knex.Transaction,customerId:string,actor:Actor) {
  await permitModule(db,actor,'customer-finance');
  const customer=await db('uts_customers').where({id:customerId}).first();if(!customer)throw new WorkflowError('Customer not found.',404);
  const opening=await db('uts_customer_openings').where({customer_id:customerId}).first();
  const advances=await db('uts_advances').where({customer_id:customerId}).whereNull('deleted_at').sum({total:'amount'}).first();
  const bills=await db('uts_transactions').where({customer_id:customerId}).whereNull('deleted_at').sum({total:'grand_total'}).first();
  const payments=await paymentTotals(db,customerId);
  const amount=new Decimal(opening?.amount||0),advanceTotal=new Decimal(String(advances?.total||0));
  return {customerId,customerName:customer.name,currency:'PKR',scope:'all-firms',openingBalance:amount.toFixed(2),openingBalanceDate:opening?dateText(opening.entry_date):null,openingVersion:opening?.version||0,advances:advanceTotal.toFixed(2),...payments,...balances(amount,advanceTotal,String(bills?.total||0),payments)};
}
function balances(opening:Decimal.Value,advances:Decimal.Value,bills:Decimal.Value,payments:{actualMoneyReceived:string;cashAllocated:string;deductionsAllocated:string}){
 return {accountBalance:new Decimal(opening).add(advances).sub(payments.actualMoneyReceived).toFixed(2),outstandingBills:new Decimal(bills).sub(payments.cashAllocated).sub(payments.deductionsAllocated).toFixed(2)};
}
// Same authoritative formulas as customerFinance(), set-based for report pages.
export async function customerFinanceForCustomers(db:Knex|Knex.Transaction,ids:string[],actor:Actor){
 await permitModule(db,actor,'customer-finance');
 const openings=await db('uts_customer_openings').whereIn('customer_id',ids);
 const advances:Data[]=await db('uts_advances').whereIn('customer_id',ids).whereNull('deleted_at').select('customer_id').sum({total:'amount'}).groupBy('customer_id');
 const bills:Data[]=await db('uts_transactions').whereIn('customer_id',ids).whereNull('deleted_at').select('customer_id').sum({total:'grand_total'}).groupBy('customer_id');
 const payments=await paymentTotalsForCustomers(db,ids);
 return new Map(ids.map(id=>{const opening=String(openings.find(o=>o.customer_id===id)?.amount||0),advance=String(advances.find(a=>a.customer_id===id)?.total||0),total=String(bills.find(b=>b.customer_id===id)?.total||0),payment=payments.get(id)!;return [id,{openingBalance:new Decimal(opening).toFixed(2),advances:new Decimal(advance).toFixed(2),...payment,...balances(opening,advance,total,payment)}];}));
}
export const dateText=(v:unknown)=>v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10);
// Global account summaries reuse CAB exactly; bill debt and source details are
// deliberately not part of this projection. Call within one read transaction.
export async function advanceCustomerBalances(db:Knex.Transaction,actor:Actor) {
  await permitModule(db,actor,'advances');
  await permitModule(db,actor,'customer-finance');
  const customers=await db('uts_customers as c').join('uts_business_records as b','b.id','c.id').whereNull('b.deleted_at').select('c.id','c.name').orderBy('c.name').orderBy('c.id');
  const finance=await customerFinanceForCustomers(db,customers.map(c=>c.id),actor);
  return customers.map(c=>({id:c.id,customer:c.name,accountBalance:finance.get(c.id)!.accountBalance}));
}
export async function listAdvances(db:Knex,actor:Actor,customerId?:string) {
  await permitModule(db,actor,'advances');
  const query=db('uts_advances as a').join('uts_customers as c','c.id','a.customer_id').whereNull('a.deleted_at').select('a.*','c.name as customer').orderBy('a.entry_date','desc').orderBy('a.id');
  if(customerId)query.where('a.customer_id',customerId);
  return (await query).map(r=>({...r,customerId:r.customer_id,date:dateText(r.entry_date)}));
}
export async function writeAdvance(trx:Knex.Transaction,actor:Actor,input:Data,id?:string,remove=false) {
  await permitModule(trx,actor,'advances',remove?'delete':id?'edit':'create');
  if(remove){
    const old=await trx('uts_advances').where({id}).forUpdate().first();if(!old)throw new WorkflowError('Advance not found.',404);
    if(old.deleted_at)return {id};
    if(input.version!==old.version)throw new WorkflowError('Advance changed. Reload before deleting.',409);
    await trx('uts_advances').where({id}).update({deleted_at:trx.fn.now(),version:old.version+1,updated_at:trx.fn.now()});
    const after=await trx('uts_advances').where({id}).first();
    await audit(trx,actor,'advance.deleted',id!,{module:'advances',entity:'advance',before:old,after,financialEffect:{accountDelta:new Decimal(old.amount).negated().toFixed(2)}});return {id};
  }
  const parsed=advanceSchema.safeParse(input);if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message);
  const data=parsed.data;
  if(!await trx('uts_business_records').where({id:data.customerId,kind:'customers'}).whereNull('deleted_at').first())throw new WorkflowError('Select an active customer.');
  let key:string|undefined;
  if(!id){
    if(!data.clientRequestId)throw new WorkflowError('A save request ID is required.');
    key=createHash('sha256').update(`${actor.id}:${data.clientRequestId}`).digest('hex');
    const hash=createHash('sha256').update(JSON.stringify({customerId:data.customerId,date:data.date,amount:data.amount,remarks:data.remarks})).digest('hex');
    await trx('uts_finance_requests').insert({id:key,request_hash:hash}).onConflict('id').merge({id:trx.raw('id')});
    const request=await trx('uts_finance_requests').where({id:key}).forUpdate().first();
    if(request.request_hash!==hash)throw new WorkflowError('This save request was used with different details.',409);
    if(request.advance_id){const saved=await trx('uts_advances').where({id:request.advance_id}).forUpdate().first();if(saved.deleted_at)throw new WorkflowError('This advance was already saved and deleted.',409);return {...saved,customerId:saved.customer_id,date:dateText(saved.entry_date)};}
  }
  const old=id?await trx('uts_advances').where({id}).forUpdate().first():null;
  if(id&&(!old||old.deleted_at))throw new WorkflowError('Advance not found.',404);
  if(old&&data.version!==old.version)throw new WorkflowError('Advance changed. Reload before saving.',409);
  const next={customer_id:data.customerId,entry_date:data.date,amount:data.amount,remarks:data.remarks,version:(old?.version||0)+1};
  id=id||randomUUID();
  if(old)await trx('uts_advances').where({id}).update({...next,updated_at:trx.fn.now()});else await trx('uts_advances').insert({id,...next});
  if(key)await trx('uts_finance_requests').where({id:key}).update({advance_id:id});
  await audit(trx,actor,old?'advance.updated':'advance.created',id,{module:'advances',entity:'advance',before:old,after:next,financialEffect:{previousCustomerId:old?.customer_id||null,customerId:data.customerId,previousAmount:old?.amount||'0.00',amount:data.amount}});
  return {id,...next,customerId:data.customerId,date:data.date};
}

// Bill details remain firm-scoped even when aggregate customer balances are global.
export async function customerFinanceBills(db:Knex,actor:Actor,customerId:string) {
 await permitModule(db,actor,'customer-finance');await permitModule(db,actor,'transactions');
 const query=db('uts_transactions').where({customer_id:customerId}).whereNull('deleted_at');
 if(actor.role!=='super_admin'){const firms=await db('uts_user_firms').where({user_id:actor.id});query.whereIn('firm_id',firms.filter(f=>JSON.parse(f.permissions).includes('read')).map(f=>f.firm_id));}
 return Promise.all((await query.orderBy('created_at','desc')).map(async row=>{const data=JSON.parse(row.data);return {id:row.id,billId:data.billId,date:data.date,firm:data.firm,...await billFinancials(db,row)};}));
}
