import type {Knex} from 'knex';
import type {Data} from './workflow-policy.service.js';
import {WorkflowError} from './workflow-policy.service.js';
export async function syncRelationalMaster(trx:Knex.Transaction,id:string,kind:string,data:Data){
  if(['firms','customers','products'].includes(kind)){
    for(const firm of new Set([...(data.firmIds||[]),...Object.keys(data.prices||{})]))if(!await trx('uts_firms').where({id:firm}).first())throw new WorkflowError('Select existing firms for associations and prices.');
    const table=kind==='firms'?'uts_firms':kind==='customers'?'uts_customers':'uts_catalogue_items';
    const fields=kind==='products'?{name:data.name,base_price:data.price||0}:{name:data.name,email:data.email||null,phone:data.phone||null,address:data.address||null};
    await trx(table).insert({id,...fields}).onConflict('id').merge(fields);
    if(kind==='customers'){
      await trx('uts_customer_firms').where({customer_id:id}).delete();
      for(const firm of data.firmIds||[])await trx('uts_customer_firms').insert({customer_id:id,firm_id:firm});
    }
    if(kind==='products'){
      await trx('uts_catalogue_firms').where({item_id:id}).delete();
      for(const firm of new Set([...(data.firmIds||[]),...Object.keys(data.prices||{})]))await trx('uts_catalogue_firms').insert({item_id:id,firm_id:firm,price:data.prices?.[firm]??null});
    }
  }
  if(kind==='quotations'){
    const fields={firm_id:data.firmId,customer_id:data.customerId||null,number:data.number,date:data.date,grand_total:data.amount,source_extraction_id:data.sourceExtractionId||null,internal_notes:data.internalNotes||''};
    await trx('uts_quotations').insert({id,...fields}).onConflict('id').merge(fields);
    await trx('uts_quotation_lines').where({quotation_id:id}).delete();
    for(const [position,item] of (data.items||[]).entries())await trx('uts_quotation_lines').insert({quotation_id:id,position,item_id:item.itemId||null,description:item.description,quantity:item.quantity,unit_price:item.price,tax_amount:item.tax||0});
  }
}
