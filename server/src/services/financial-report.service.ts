import {fillReceiptBillReport} from './receipt-bill-report.service.js';
import type {Knex} from 'knex';
import {Decimal} from 'decimal.js';
import {z} from 'zod';
import {customerFinance,customerFinanceForCustomers,dateText} from './customer-finance.service.js';
import {moduleGrants,permitModule,permitDirectory} from './module-permissions.service.js';
import {permit,validDate,WorkflowError,type Actor} from './workflow-policy.service.js';
import {financialReportTypes,financialReportSectionKeys,type FinancialReportSectionKey,type FinancialReport,type ReportColumn,type ReportRow,type ReportSection} from '../shared/financial-reports.js';

const date=z.string().refine(v=>!v||validDate(v),'Enter a valid date.').default('');
const pagination=z.string().max(2000).transform((value,ctx)=>{try{return JSON.parse(value);}catch{ctx.addIssue({code:'custom',message:'Invalid section pagination.'});return z.NEVER;}}).pipe(z.partialRecord(z.enum(financialReportSectionKeys),z.object({page:z.number().int().min(1).max(1000000),pageSize:z.number().int().min(1).max(100)}).strict())).optional();
export const reportFilters=z.object({receiptView:z.enum(['records','bills']).default('records'),type:z.enum(financialReportTypes).default('statement'),customerId:z.string().max(36).default(''),firmId:z.string().max(36).default(''),from:date,to:date,page:z.coerce.number().int().min(1).max(1000000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(25),pagination}).strict().refine(v=>!v.from||!v.to||v.from<=v.to,'From date must not follow To date.');
type Filters=z.infer<typeof reportFilters>;
type DB=Knex|Knex.Transaction;
const fixed=(v:unknown)=>new Decimal(String(v??0)).toFixed(2);
const column=(key:string,label:string,money=false):ReportColumn=>({key,label,...money?{money:true}:{}});
const billColumns=[column('number','Bill'),column('date','Date'),column('firm','Firm'),column('customer','Customer'),column('billAmount','Bill amount',true),column('cash','Cash allocated',true),column('deductions','Deductions',true),column('outstanding','Outstanding',true),column('status','Settlement')];
const range=(q:Knex.QueryBuilder,field:string,f:Filters)=>{if(f.from)q.where(field,'>=',f.from);if(f.to)q.where(field,'<=',f.to);};
function section(key:FinancialReportSectionKey,title:string,note:string,columns:ReportColumn[],f:Filters):ReportSection{return {key,title,note,columns,rows:[],total:0,page:f.pagination?.[key]?.page??f.page,pageSize:f.pagination?.[key]?.pageSize??f.pageSize,totals:{}};}
async function pageRows(query:Knex.QueryBuilder,section:ReportSection,f:Filters,exporting:boolean,order:string[]){
 const count=await query.clone().clearOrder().count({n:'*'}).first();section.total=Number(count?.n||0);
 if(exporting&&section.total>5000)throw new WorkflowError('This export exceeds 5,000 rows per section. Narrow the customer/date/firm filters.',422);
 section.rows=await query.clone().orderBy(order).limit(exporting?5000:section.pageSize).offset(exporting?0:(section.page-1)*section.pageSize);
}
export async function reportAccess(db:DB,actor:Actor,f:Filters,exporting=false){
 await permitModule(db,actor,'reports');await permitModule(db,actor,'customer-finance');
 const grants=await moduleGrants(db,actor),has=(name:string)=>!!grants[name]?.includes('view');
 if((f.type==='account'||f.type==='statement')&&!f.customerId)throw new WorkflowError('Select a customer for this report.');
 if(f.type==='account'&&f.firmId)throw new WorkflowError('Customer account ledgers combine all firms. Remove the firm filter.');
 if(f.type==='account'){await permitModule(db,actor,'advances');await permitModule(db,actor,'payments');}
 if(f.type==='settlement'||f.type==='outstanding'||f.firmId)await permitModule(db,actor,'transactions');
 const assignments=actor.role==='super_admin'?[]:await db('uts_user_firms').where({user_id:actor.id});
 const firms=actor.role==='super_admin'?null:assignments.filter(a=>JSON.parse(a.permissions).includes('read')).map(a=>String(a.firm_id));
 if(f.firmId)await permit(db,actor,f.firmId);
 const canExport=actor.role==='super_admin'||!!f.firmId&&has('payments')&&assignments.some(a=>a.firm_id===f.firmId&&JSON.parse(a.permissions).includes('export'));
 if(exporting){if(!canExport)throw new WorkflowError('Global exports require Super Admin. Employees need an explicit firm, source View and firm Export permissions.',403);if(f.firmId)await permit(db,actor,f.firmId,'export');}
 return {has,firms,canExport};
}

// Pure report projection: every query uses the caller's consistent-read transaction.
// All source mutations and operational accounting services remain unchanged.
export async function financialReport(db:DB,actor:Actor,input:unknown,exporting=false):Promise<FinancialReport>{
 const parsed=reportFilters.safeParse(input);if(!parsed.success)throw new WorkflowError(parsed.error.issues[0].message);
 const f=parsed.data,access=await reportAccess(db,actor,f,exporting),{has,firms}=access;
 let firm:FinancialReport['firm']=null;
 if(f.firmId){const row=await db('uts_firms').where({id:f.firmId}).select('id','name').first();if(!row)throw new WorkflowError('Firm not found.',404);firm={id:row.id,name:row.name};}
 let customer:FinancialReport['customer']=null;
 if(f.customerId){
  const row=await db('uts_customers').where({id:f.customerId}).first();if(!row)throw new WorkflowError('Customer not found.',404);
  customer={id:row.id,name:row.name};
  if(has('customers')){const record=await db('uts_business_records').where({id:row.id}).whereNull('deleted_at').first();if(record){try{await permitDirectory(db,actor,'customers',row.id,JSON.parse(record.data));customer={...customer,address:row.address||'',phone:row.phone||'',email:row.email||''};}catch(e){if(!(e instanceof WorkflowError)||e.status!==403)throw e;}}}
 }
 const titles={account:'Customer Account Ledger',settlement:'Bill Settlement Ledger',statement:'Customer Statement',outstanding:'Outstanding Bills Report',summary:'Financial Summary'};
 const result:FinancialReport={type:f.type,title:titles[f.type],generatedAt:new Date().toISOString(),currency:'PKR',scope:f.firmId?'Authorized firm-specific detail':'All-firm totals; authorized details only',filters:{customerId:f.customerId,firmId:f.firmId,from:f.from,to:f.to},firm,customer,summary:{},summaryLabel:f.firmId?'Current filtered bill totals - selected firm':'Current all-firm balances - not limited by movement dates',notes:['Generated on demand from current authoritative records. Later edits, deletions and reversals change this report.','Dates filter current records by their latest business date; this is not a historical as-of statement. No historical opening or closing balance is inferred.'],sections:[],canExport:access.canExport};
 if(!f.firmId&&f.customerId){
  const finance=await customerFinance(db,f.customerId,actor);
  for(const key of ['openingBalance','advances','actualMoneyReceived','cashAllocated','unallocatedCash','deductionsAllocated','accountBalance','outstandingBills'] as const)result.summary[key]=String(finance[key]);
 }
 if(f.firmId)result.notes.push('This firm view omits global CAB, openings, advances, full receipts and unallocated cash because they have no firm owner.');
 else if(!has('transactions'))result.notes.push('Bill identities and settlement detail require Transactions View.');

 // Authorize bill scope before counts, sums, categories or pagination.
 const cash=db('uts_receipt_allocations as a').join('uts_receipts as r','r.id','a.receipt_id').whereNull('a.cancelled_at').where('r.state','Active').groupBy('a.transaction_id').select('a.transaction_id').select(db.raw("SUM(CASE WHEN a.kind='Cash' THEN a.amount ELSE 0 END) AS cash, SUM(CASE WHEN a.kind='Deduction' THEN a.amount ELSE 0 END) AS deductions"));
 cash.join('uts_transactions as authorized_bill','authorized_bill.id','a.transaction_id').whereNull('authorized_bill.deleted_at');
 if(f.customerId)cash.where('authorized_bill.customer_id',f.customerId);
 if(f.firmId)cash.where('authorized_bill.firm_id',f.firmId);else if(firms)cash.whereIn('authorized_bill.firm_id',firms);
 const scoped=db('uts_transactions as b').leftJoin(cash.as('s'),'s.transaction_id','b.id').whereNull('b.deleted_at');
 if(f.customerId)scoped.where('b.customer_id',f.customerId);
 if(f.firmId)scoped.where('b.firm_id',f.firmId);else if(firms)scoped.whereIn('b.firm_id',firms);
 if(f.from)scoped.whereRaw("JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.date')) >= ?",[f.from]);
 if(f.to)scoped.whereRaw("JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.date')) <= ?",[f.to]);
 const billBase=scoped.clone().select('b.id','b.customer_id as customerId','b.firm_id as firmId').select(db.raw("JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.billId')) AS number, JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.date')) AS date, JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.firm')) AS firm, JSON_UNQUOTE(JSON_EXTRACT(b.data,'$.customer')) AS customer, b.grand_total AS billAmount, COALESCE(s.cash,0) AS cash, COALESCE(s.deductions,0) AS deductions, GREATEST(0,b.grand_total-COALESCE(s.cash,0)-COALESCE(s.deductions,0)) AS outstanding"));
 const billQuery=()=>db.from(billBase.clone().as('v'));
 if(has('transactions')&&f.type!=='account'){
  const rows=section('bills',f.type==='outstanding'?'All active outstanding bills':'Current bill settlements','Dates filter bill dates. No age cutoff. Canonical bills count once.',billColumns,f);
  const q=billQuery();if(f.type==='outstanding'||f.type==='statement')q.where('outstanding','>',0);
  const sums=await q.clone().sum({billAmount:'billAmount',cash:'cash',deductions:'deductions',outstanding:'outstanding'}).first();
  rows.totals=Object.fromEntries(['billAmount','cash','deductions','outstanding'].map(k=>[k,fixed(sums?.[k])]));
  await pageRows(q,rows,f,exporting,['date','id']);
  rows.rows=rows.rows.map(r=>({...r,billAmount:fixed(r.billAmount),cash:fixed(r.cash),deductions:fixed(r.deductions),outstanding:fixed(r.outstanding),status:new Decimal(String(r.outstanding)).isZero()?'Fully settled':new Decimal(String(r.cash)).add(String(r.deductions)).gt(0)?'Partially settled':'Unsettled'}));
  result.sections.push(rows);if(f.firmId)result.summary=rows.totals;
 }
 if(!f.firmId&&(f.type==='account'||f.type==='statement')&&has('advances')&&has('payments')){
  const opening=db('uts_customer_openings').where('customer_id',f.customerId).select(db.raw("CONCAT('opening:',customer_id) AS id, entry_date AS date, 'Signed opening' AS kind, amount AS delta, '' AS remarks"));
  const advances=db('uts_advances').where({customer_id:f.customerId}).whereNull('deleted_at').select('id',db.raw("entry_date AS date, 'Advance' AS kind, amount AS delta"),'remarks');
  const receipts=db('uts_receipts').where({customer_id:f.customerId,state:'Active'}).select('id',db.raw("entry_date AS date, 'Actual receipt' AS kind, -amount AS delta"),'remarks');
  const union=db.queryBuilder().unionAll([opening,advances,receipts],true);
  const q=db.from(union.as('m'));range(q,'date',f);
  const running=!f.from&&!f.to;
  const rows=section('account','Current-state account movements',running?'Cumulative balance of retained active records only; not historical balances at those dates.':'Filtered active movements only. Running/opening/closing balances omitted; current CAB is shown separately.',[column('date','Business date'),column('kind','Movement'),column('increase','Increase',true),column('decrease','Decrease',true),...running?[column('running','Current-state cumulative',true)]:[],column('remarks','Remarks')],f);
  const sums=await q.clone().select(db.raw('SUM(GREATEST(delta,0)) AS increases, SUM(GREATEST(-delta,0)) AS decreases')).first();rows.totals={increase:fixed(sums?.increases),decrease:fixed(sums?.decreases)};
  if(running)q.select('*',db.raw('SUM(delta) OVER (ORDER BY date,kind,id ROWS UNBOUNDED PRECEDING) AS running'));
  // Count without window/select; pageRows counts a derived query to avoid SQL mixing aggregates/window functions.
  const ordered=db.from(q.clone().as('movements'));
  await pageRows(ordered,rows,f,exporting,['date','kind','id']);
  rows.rows=rows.rows.map(r=>({id:r.id,date:dateText(r.date),kind:r.kind,increase:Decimal.max(0,String(r.delta)).toFixed(2),decrease:Decimal.max(0,new Decimal(String(r.delta)).neg()).toFixed(2),...running?{running:fixed(r.running)}:{},remarks:r.remarks}));result.sections.push(rows);
 }else if(!f.firmId&&f.type==='statement')result.notes.push('Account movement details require Advances View and Payments View; all-firm financial totals remain available.');

 if(!f.firmId&&(f.type==='statement'||f.type==='summary')&&has('payments')){
  const q=db('uts_receipts').select('id','entry_date as date','method','amount','state');if(f.customerId)q.where('customer_id',f.customerId);range(q,'entry_date',f);
  const rows=section('receipts','Current receipt records','Dates filter latest receipt date, not reversal time. Reversed/dishonoured amounts are shown as evidence and excluded from current actual receipts.',[column('id','Receipt'),column('date','Date'),column('method','Method'),column('amount','Recorded amount',true),column('state','Current state')],f);
  // Count the base query, not its selected columns.
  if(f.receiptView==='bills')await fillReceiptBillReport(db,rows,f,firms,has('transactions'),exporting);else {await pageRows(db.from(q.as('r')),rows,f,exporting,['date','id']);rows.rows=rows.rows.map(r=>({...r,date:dateText(r.date),amount:fixed(r.amount)}));}result.sections.push(rows);
  const states=db('uts_receipts').groupBy('state').select('state as id','state').count({records:'id'}).sum({recordedAmount:'amount'});if(f.customerId)states.where('customer_id',f.customerId);range(states,'entry_date',f);
  const totals=section('receiptStates','Receipt reversal and dishonour summary','Current receipt states by latest receipt date. Amounts on Reversed/Dishonoured records are excluded from actual receipts; this is not a reversal-date cash flow.',[column('state','State'),column('records','Records'),column('recordedAmount','Recorded amount',true)],f);
  await pageRows(db.from(states.as('states')),totals,f,exporting,['state']);totals.rows=totals.rows.map(r=>({...r,records:Number(r.records),recordedAmount:fixed(r.recordedAmount)}));result.sections.push(totals);
 }
 if(!f.firmId&&(f.type==='statement'||f.type==='summary')&&has('advances')){
  const q=db('uts_advances').whereNull('deleted_at').select('id','entry_date as date','amount','remarks');if(f.customerId)q.where('customer_id',f.customerId);range(q,'entry_date',f);
  const advances=section('advances','Selected current active advances','Latest advance business dates; deleted advances are excluded. These are current-state selected records, not historical period cash flows.',[column('id','Advance'),column('date','Date'),column('amount','Amount',true),column('remarks','Remarks')],f);
  const sum=await q.clone().clearSelect().sum({amount:'amount'}).first();advances.totals={advances:fixed(sum?.amount)};
  await pageRows(db.from(q.as('advances')),advances,f,exporting,['date','id']);advances.rows=advances.rows.map(r=>({...r,date:dateText(r.date),amount:fixed(r.amount)}));result.sections.push(advances);
 }
 if(has('transactions')&&has('payments')&&f.type!=='account'){
  const ids=billBase.clone().clearSelect().select('b.id');
  const alloc=db('uts_receipt_allocations as a').join('uts_receipts as r','r.id','a.receipt_id').leftJoin('uts_receipt_deductions as d','d.id','a.deduction_id').leftJoin('uts_receipt_reversals as v','v.id','a.reversal_id').whereIn('a.transaction_id',ids);
  const grouped=alloc.clone().whereNull('a.cancelled_at').where('r.state','Active').where('a.kind','Deduction').groupBy('d.category').select('d.category as id','d.category').sum({amount:'a.amount'});
  const cats=section('categories','Authorized active deductions by category','Allocated deductions on visible, date-filtered active bills; cancelled original entries are excluded.',[column('category','Category'),column('amount','Allocated deduction',true)],f);
  await pageRows(db.from(grouped.as('categories')),cats,f,exporting,['category']);cats.rows=cats.rows.map(r=>({...r,amount:fixed(r.amount)}));result.sections.push(cats);
  if(f.type==='settlement'||f.type==='statement'){
   const details=section('allocations','Authorized settlement and cancellation details','Only selected-scope active bills. Cancelled allocations and reasons are evidence, not current settlement totals. Full receipt history retains its own permissions.',[column('transactionId','Bill'),column('receiptId','Receipt'),column('kind','Kind'),column('category','Category'),column('amount','Amount',true),column('cancelledAt','Cancelled'),column('reason','Reason')],f);
   const q=alloc.clone().select('a.id','a.transaction_id as transactionId','a.receipt_id as receiptId','a.kind','d.category','a.amount','a.cancelled_at as cancelledAt','v.reason');
   await pageRows(db.from(q.as('details')),details,f,exporting,['transactionId','id']);details.rows=details.rows.map(r=>({...r,amount:fixed(r.amount),cancelledAt:r.cancelledAt?new Date(String(r.cancelledAt)).toISOString():''}));result.sections.push(details);
  }
 }
 if(f.type==='summary'&&!f.firmId){
  const q=db('uts_customers').select('id','name');if(f.customerId)q.where('id',f.customerId);
  const rows=section('customers','Current customer balances','All-firm current balances; dates do not change these totals. Receipt records and bill detail use their separately labelled date filters.',[column('name','Customer'),column('openingBalance','Signed opening',true),column('advances','Active advances',true),column('actualMoneyReceived','Actual receipts',true),column('cashAllocated','Allocated cash',true),column('unallocatedCash','Unallocated cash',true),column('deductionsAllocated','Allocated deductions',true),column('accountBalance','CAB',true),column('outstandingBills','OBB',true)],f);
  await pageRows(db.from(q.as('c')),rows,f,exporting,['name','id']);
  const totals=await customerFinanceForCustomers(db,rows.rows.map(r=>String(r.id)),actor);
  rows.rows=rows.rows.map(r=>({id:r.id,name:r.name,...totals.get(String(r.id))!}));result.sections.unshift(rows);
 }
 return result;
}
