const {Decimal}=require('decimal.js');
const removed=new Set(['adjustments','adjustmentTotal','adjustment_total','discount','discountTotal','surcharge','surchargeTotal','roundingAdjustment']);
function clean(value){
 if(Array.isArray(value))return value.map(clean);
 if(!value||typeof value!=='object')return value;
 const next=Object.fromEntries(Object.entries(value).filter(([key])=>!removed.has(key)).map(([key,item])=>[key,clean(item)]));
 if(next.subtotal!=null&&next.taxTotal!=null&&next.amount!=null)next.amount=new Decimal(next.subtotal).add(next.taxTotal).toFixed(2);
 return next;
}
exports.up=async function(knex){
 for(const table of ['uts_transaction_adjustments','uts_quotation_adjustments'])await knex.schema.dropTableIfExists(table);
 if(await knex.schema.hasColumn('uts_transactions','adjustment_total'))await knex.schema.alterTable('uts_transactions',t=>t.dropColumn('adjustment_total'));
 // Update typed totals and every saved representation, including the recycle bin and version snapshots.
 await knex('uts_transactions').update({grand_total:knex.raw('subtotal + tax_total')});
 for(const [table,column] of [['uts_business_records','data'],['uts_transactions','data'],['uts_record_versions','snapshot']]){
  let lastId=null;
  for(;;){
   const query=knex(table).select('id',column).orderBy('id').limit(200);if(lastId!==null)query.where('id','>',lastId);
   const rows=await query;if(!rows.length)break;
   for(const row of rows){
    const original=typeof row[column]==='string'?JSON.parse(row[column]):row[column];
    const data=clean(original);
    if(JSON.stringify(data)!==JSON.stringify(original))await knex(table).where({id:row.id}).update({[column]:JSON.stringify(data)});
   }
   lastId=rows[rows.length-1].id;
  }
 }
 const quotations=await knex('uts_quotations as q').join('uts_business_records as r','r.id','q.id').select('q.id','r.data');
 for(const row of quotations){const data=typeof row.data==='string'?JSON.parse(row.data):row.data;if(data.amount!=null)await knex('uts_quotations').where({id:row.id}).update({grand_total:data.amount});}
 const sources=await knex('uts_ocr_extractions as e').join('uts_transactions as t','t.source_extraction_id','e.id').select('e.id','e.po_record_id','t.grand_total');
 for(const row of sources){
  await knex('uts_ocr_extractions').where({id:row.id}).update({estimated_total:row.grand_total});
  const record=await knex('uts_business_records').where({id:row.po_record_id}).first();
  if(record){const data=typeof record.data==='string'?JSON.parse(record.data):record.data;await knex('uts_business_records').where({id:record.id}).update({data:JSON.stringify({...clean(data),amount:row.grand_total})});}
 }
};
exports.down=async function(){};
