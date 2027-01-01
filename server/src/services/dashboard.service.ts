import type {Knex} from 'knex';
import {Decimal} from 'decimal.js';
import {z} from 'zod';
import {customerFinanceForCustomers} from './customer-finance.service.js';
import {moduleGrants,permitModule} from './module-permissions.service.js';
import {permit,WorkflowError,type Actor} from './workflow-policy.service.js';
import type {DashboardData,DashboardPeriod} from '../shared/dashboard.js';

const filters=z.object({firmId:z.string().max(36).default(''),period:z.enum(['month','6m','12m','year']).default('6m')}).strict();
const fixed=(value:unknown)=>new Decimal(String(value??0)).toFixed(2);
const billDate="JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.date'))";
export function dashboardRange(period:DashboardPeriod,now=new Date()){
 const to=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const [year,month]=to.split('-').map(Number),first=new Date(Date.UTC(year,period==='year'?0:month-1-(period==='6m'?5:period==='12m'?11:0),1));
 const from=first.toISOString().slice(0,10),months:string[]=[];
 for(const date=new Date(first);date.toISOString().slice(0,7)<=to.slice(0,7);date.setUTCMonth(date.getUTCMonth()+1))months.push(date.toISOString().slice(0,7));
 return {from,to,months};
}

/** Read-only, consistent projection. Scope bills before any aggregation or ranking. */
export async function dashboard(db:Knex|Knex.Transaction,actor:Actor,input:unknown):Promise<DashboardData>{
 await permitModule(db,actor,'dashboard');
 const parsed=filters.safeParse(input);if(!parsed.success)throw new WorkflowError('Choose a valid dashboard period and firm.');
 const f=parsed.data,grants=await moduleGrants(db,actor),has=(name:string)=>!!grants[name]?.includes('view');
 if(f.firmId)await permit(db,actor,f.firmId);
 const ids=actor.role==='super_admin'?null:(await db('uts_user_firms').where({user_id:actor.id})).filter(r=>JSON.parse(r.permissions).includes('read')).map(r=>String(r.firm_id));
 const scope=(q:Knex.QueryBuilder,column:string):Knex.QueryBuilder=>{if(f.firmId)q.where(column,f.firmId);else if(ids)q.whereIn(column,ids);return q;};
 const {from,to,months}=dashboardRange(f.period);
 const finance=has('transactions')&&has('payments')&&has('customer-finance');
 const result:DashboardData={generatedAt:new Date().toISOString(),from,to,currency:'PKR',access:{transactions:has('transactions'),finance,quotations:has('quotations'),purchaseOrders:has('purchase-orders')},billing:null,cashInPeriod:null,advanceBalance:null,outstanding:null,settlement:null,trend:months.map(month=>({month,billed:'0.00',cash:'0.00'})),firms:[],customers:[],recent:[],firmsWithoutBills:null,reviewOrders:null};
 const ownerNames:{id:string;data:string}[]=await scope(db('uts_business_records').where({kind:'firms'}).whereNull('deleted_at'),'id').select('id','data');
 const names=new Map(ownerNames.map(r=>[r.id,String(JSON.parse(r.data).name)]));
 if(has('transactions')){
  const base=scope(db('uts_transactions as b').whereNull('b.deleted_at'),'b.firm_id');
  const period=base.clone().whereRaw(`${billDate} BETWEEN ? AND ?`,[from,to]);
  const count:{n?:unknown;amount?:unknown}|undefined=await period.clone().count({n:'b.id'}).sum({amount:'b.grand_total'}).first();
  // Relational amounts are saved values; JSON supplies the explicit section if present.
  const section="COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(b.data,CONCAT('$.items[',l.position,'].lineSection'))),'null'),CASE WHEN l.tax_rate=16 THEN 'works' ELSE 'items' END)";
  const groups:{section:string;tax:string;base:string}[]=await period.clone().join('uts_transaction_lines as l','l.transaction_id','b.id').select(db.raw(`${section} AS section`)).sum({tax:'l.tax_amount'}).select(db.raw('SUM(l.line_total-l.tax_amount) AS base')).groupByRaw(section);
  const items=groups.find(r=>r.section==='items'),works=groups.find(r=>r.section==='works');
  result.billing={count:Number(count?.n||0),total:fixed(count?.amount),items:fixed(items?.base),gst:fixed(items?.tax),works:fixed(works?.base),pst:fixed(works?.tax)};
  const billed:{month:string;amount:string}[]=await period.clone().select(db.raw(`LEFT(${billDate},7) AS month`)).sum({amount:'b.grand_total'}).groupByRaw(`LEFT(${billDate},7)`);
  for(const row of result.trend)row.billed=fixed(billed.find(r=>r.month===row.month)?.amount);
  const byFirm:{id:string;n:string|number;amount:string}[]=await period.clone().select('b.firm_id as id').count({n:'b.id'}).sum({amount:'b.grand_total'}).groupBy('b.firm_id');
  result.firms=ownerNames.map(r=>({id:r.id,name:names.get(r.id)!,bills:Number(byFirm.find(g=>g.id===r.id)?.n||0),billed:fixed(byFirm.find(g=>g.id===r.id)?.amount),outstanding:null}));
  result.firmsWithoutBills=result.firms.filter(row=>row.bills===0).length;
  let balances:Knex.QueryBuilder|undefined;
  if(finance){
   const allocations=scope(db('uts_receipt_allocations as a').join('uts_receipts as r','r.id','a.receipt_id').join('uts_transactions as b','b.id','a.transaction_id').whereNull('a.cancelled_at').where('r.state','Active').whereNull('b.deleted_at'),'b.firm_id');
   const allocationSums=allocations.clone().select('a.transaction_id').select(db.raw("SUM(CASE WHEN a.kind='Cash' THEN a.amount ELSE 0 END) AS cash,SUM(CASE WHEN a.kind='Deduction' THEN a.amount ELSE 0 END) AS deductions")).groupBy('a.transaction_id');
   balances=base.clone().leftJoin(allocationSums.as('s'),'s.transaction_id','b.id').select('b.id','b.firm_id','b.customer_id','b.data','b.grand_total').select(db.raw('COALESCE(s.cash,0) AS cash,COALESCE(s.deductions,0) AS deductions,GREATEST(0,b.grand_total-COALESCE(s.cash,0)-COALESCE(s.deductions,0)) AS outstanding'));
   const totals=await db.from(balances.clone().as('v')).sum({total:'outstanding'}).select(db.raw('SUM(outstanding>0) AS n')).first();
   result.outstanding={total:fixed(totals?.total),count:Number(totals?.n||0)};
   const cohort=db.from(balances.clone().as('v')).whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data,'$.date')) BETWEEN ? AND ?",[from,to]);
   const settlements=await cohort.sum({cash:'cash',deductions:'deductions',outstanding:'outstanding'}).select(db.raw('SUM(outstanding=0) AS settled,SUM(outstanding>0 AND cash+deductions>0) AS partial,SUM(outstanding>0 AND cash+deductions=0) AS unsettled')).first();
   result.settlement={cash:fixed(settlements?.cash),deductions:fixed(settlements?.deductions),outstanding:fixed(settlements?.outstanding),settled:Number(settlements?.settled||0),partial:Number(settlements?.partial||0),unsettled:Number(settlements?.unsettled||0)};
   const cash:{month:string;amount:string}[]=await allocations.clone().where('a.kind','Cash').whereBetween('r.entry_date',[from,to]).select(db.raw("DATE_FORMAT(r.entry_date,'%Y-%m') AS month")).sum({amount:'a.amount'}).groupByRaw("DATE_FORMAT(r.entry_date,'%Y-%m')");
   result.cashInPeriod=cash.reduce((sum,r)=>sum.plus(String(r.amount)),new Decimal(0)).toFixed(2);
   for(const row of result.trend)row.cash=fixed(cash.find(r=>r.month===row.month)?.amount);
   const firmBalances=await db.from(balances.clone().as('v')).select('firm_id').sum({amount:'outstanding'}).groupBy('firm_id');
   for(const row of result.firms)row.outstanding=fixed(firmBalances.find(r=>r.firm_id===row.id)?.amount);
   // Rank by customer ID, retaining one bill snapshot name; no global customer balances.
   const customers=await db.from(balances.clone().as('v')).where('outstanding','>',0).whereNotNull('customer_id').select('customer_id as id').select(db.raw("MAX(JSON_UNQUOTE(JSON_EXTRACT(data,'$.customer'))) AS name")).sum({outstanding:'outstanding'}).count({bills:'id'}).groupBy('customer_id').orderBy('outstanding','desc').orderBy('customer_id').limit(5);
   result.customers=customers.map(r=>({id:String(r.id),name:String(r.name),bills:Number(r.bills),outstanding:fixed(r.outstanding)}));
  }
  const recent:Knex.QueryBuilder=balances?db.from(balances.clone().as('v')).whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data,'$.date')) BETWEEN ? AND ?",[from,to]):period.clone().select('b.id','b.data','b.grand_total');
  const rows:{id:string;data:string;grand_total:string;outstanding?:string}[]=await recent.orderByRaw("JSON_UNQUOTE(JSON_EXTRACT(data,'$.date')) DESC").orderBy('id','desc').limit(6);
  result.recent=rows.map(r=>{const data=JSON.parse(r.data);return {id:r.id,number:String(data.billId||data.number||''),date:String(data.date),customer:String(data.customer),firm:names.get(data.firmId)||String(data.firm),amount:fixed(r.grand_total),outstanding:finance?fixed(r.outstanding):null};});
 }
 // Reuse current customer-account balances; do not net payables against recoverable customers.
 if(has('advances')&&has('customer-finance')){
  const customers:{id:string}[]=await db('uts_customers as c').join('uts_business_records as r','r.id','c.id').whereNull('r.deleted_at').select('c.id');
  const balances=await customerFinanceForCustomers(db,customers.map(row=>row.id),actor);
  let total=new Decimal(0),count=0;
  for(const balance of balances.values())if(new Decimal(balance.accountBalance).gt(0)){total=total.plus(balance.accountBalance);count++;}
  result.advanceBalance={total:total.toFixed(2),count};
 }
 if(has('purchase-orders'))result.reviewOrders=Number((await scope(db('uts_ocr_extractions').where('state','Review Required'),'firm_id').count({n:'id'}).first())?.n||0);
 return result;
}
