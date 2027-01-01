import type {Knex} from 'knex';
import {Decimal} from 'decimal.js';
import {billAdjustmentSections} from '../shared/bill-adjustment.js';
import {receiptBillSections} from '../shared/receipt-bill-sections.js';
import {dateText} from './customer-finance.service.js';
import {WorkflowError} from './workflow-policy.service.js';
import type {ReportSection} from '../shared/financial-reports.js';
type DB=Knex|Knex.Transaction;
type Filters={customerId:string;firmId:string;from:string;to:string};
const current=(q:Knex.QueryBuilder)=>q.whereRaw('a.receipt_version = r.revision').andWhere(function(){this.where(function(){this.where('r.state','Active').whereNull('a.cancelled_at');}).orWhere(function(){this.whereNot('r.state','Active').whereIn('v.reason',['delete','dishonour']);});});
export async function fillReceiptBillReport(db:DB,rows:ReportSection,f:Filters,firms:string[]|null,canReadBills:boolean,exporting:boolean){
 rows.columns=[{key:'billNo',label:'Bill number'},{key:'date',label:'Date'},{key:'method',label:'Method'},{key:'section',label:'Section'},...([['itemsTotal','Items without GST'],['gst','GST'],['worksTotal','Works without PST'],['pst','PST'],['incomeTax','Income tax'],['commission','Commission'],['netSettled','Net amount settled']] as const).map(([key,label])=>({key,label,money:true})),{key:'state',label:'State'}];
 rows.note='Bill values are current; deductions and net use saved payment allocations. Mixed bills have section subrows. Combined deductions use gross shares; cash uses remaining section values. Reversed payments settle zero.';
 if(!canReadBills){rows.note='Transactions View and assigned firm Read are required to see bill settlement details.';return;}
 const scopedReceipts=()=>{const q=db('uts_receipts as r');if(f.customerId)q.where('r.customer_id',f.customerId);if(f.from)q.where('r.entry_date','>=',f.from);if(f.to)q.where('r.entry_date','<=',f.to);return q;};
 const allocations=()=>current(db('uts_receipt_allocations as a').join('uts_receipts as r','r.id','a.receipt_id').leftJoin('uts_receipt_reversals as v','v.id','a.reversal_id'));
 const pairs=current(scopedReceipts().join('uts_receipt_allocations as a','a.receipt_id','r.id').join('uts_transactions as b','b.id','a.transaction_id').leftJoin('uts_receipt_reversals as v','v.id','a.reversal_id')).whereNull('b.deleted_at').whereRaw('b.customer_id = r.customer_id');
 if(f.firmId)pairs.where('b.firm_id',f.firmId);else if(firms)pairs.whereIn('b.firm_id',firms);
 pairs.select('r.id as receiptId','b.id as billId','r.entry_date as date').groupBy('r.id','b.id','r.entry_date');
 // Unallocated actual money is retained as one separate non-bill row, without a fake bill value.
 const cash=db('uts_receipt_allocations').whereNull('cancelled_at').where('kind','Cash').groupBy('receipt_id').select('receipt_id').sum({cash:'amount'});
 const unallocated=scopedReceipts().leftJoin(cash.as('cash'),'cash.receipt_id','r.id').where('r.state','Active').whereRaw('r.amount > COALESCE(cash.cash,0)').select('r.id as receiptId',db.raw('NULL AS billId'),'r.entry_date as date');
 const union=db.queryBuilder().unionAll([pairs,unallocated],true),query=db.from(union.as('receipt_bills'));
 const count=await query.clone().count({total:'*'}).first();rows.total=Number(count?.total||0);if(exporting&&rows.total>5000)throw new WorkflowError('This export exceeds 5,000 bill payments. Narrow the filters.',422);
 const page=await query.clone().select('*').orderBy(['date','receiptId','billId']).limit(exporting?5000:rows.pageSize).offset(exporting?0:(rows.page-1)*rows.pageSize);if(!page.length)return;
 const receiptIds=[...new Set(page.map(r=>String(r.receiptId)))],billIds=[...new Set(page.filter(r=>r.billId).map(r=>String(r.billId)))];
 const receipts=await db('uts_receipts').whereIn('id',receiptIds),bills=billIds.length?await db('uts_transactions').whereIn('id',billIds):[];
 const entries:{receipt_id:string;transaction_id:string;kind:string;amount:string;category:string|null}[]=billIds.length?await allocations().whereIn('a.receipt_id',receiptIds).whereIn('a.transaction_id',billIds).leftJoin('uts_receipt_deductions as d','d.id','a.deduction_id').select('a.receipt_id','a.transaction_id','a.kind','a.amount','d.category'):[];
 const cashSums=(await db('uts_receipt_allocations').whereIn('receipt_id',receiptIds).whereNull('cancelled_at').where('kind','Cash').groupBy('receipt_id').select('receipt_id').sum({cash:'amount'})) as unknown as {receipt_id:string;cash:string}[];
 for(const pair of page){
  const receipt=receipts.find(r=>r.id===pair.receiptId)!,groupId=receipt.id+':'+(pair.billId||'unallocated'),common={groupId,receiptId:receipt.id,date:dateText(receipt.entry_date),method:receipt.method,state:receipt.state};
  if(!pair.billId){const amount=new Decimal(receipt.amount).sub(String(cashSums.find(r=>r.receipt_id===receipt.id)?.cash||0)).toFixed(2);rows.rows.push({...common,id:groupId,billNo:'Unallocated payment',firm:'',section:'',itemsTotal:null,gst:null,worksTotal:null,pst:null,incomeTax:null,commission:null,netSettled:'0.00',splitNote:'Unallocated cash: PKR '+amount});continue;}
  const bill=bills.find(b=>b.id===pair.billId)!,data=JSON.parse(bill.data),parts=billAdjustmentSections(data.items,bill.subtotal,bill.tax_total,bill.grand_total),saved=entries.filter(a=>a.receipt_id===receipt.id&&a.transaction_id===bill.id);
  const cashAmount=saved.filter(a=>a.kind==='Cash').reduce((sum,a)=>sum.add(a.amount),new Decimal(0)).toFixed(2),deductions=saved.filter(a=>a.kind==='Deduction').map(a=>({category:a.category||'Other',amount:String(a.amount)}));
  for(const part of receiptBillSections(parts,deductions,cashAmount,receipt.state==='Active'))rows.rows.push({...common,...part,id:groupId+':'+part.section,transactionId:bill.id,billNo:data.billId,firm:data.firm});
 }
}
