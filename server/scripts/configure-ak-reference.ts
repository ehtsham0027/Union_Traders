import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {getDatabase,closeDatabase} from '../src/database/knex.js';
import {audit} from '../src/services/workflow-policy.service.js';

// Run from server/. Default is read-only; --apply changes A.K. Bill/Invoice output only.
const apply=process.argv.includes('--apply');
try{
 const db=await getDatabase(),firms=await db('uts_business_records').where({kind:'firms'}).whereNull('deleted_at');
 const matching=firms.filter(f=>JSON.parse(f.data).name.replace(/[^a-z0-9]/gi,'').toLowerCase().replace(/^ms/,'')==='akassociates');
 if(matching.length!==1)throw new Error('Expected exactly one active A.K. Associates firm.');
 const firm=matching[0],directory=fileURLToPath(new URL('../../artifacts/ak-reference-implementation/',import.meta.url));await mkdir(directory,{recursive:true});
 if(apply)await db.transaction(async trx=>{
  await trx('uts_business_records').where({id:firm.id}).forUpdate().first();
  const row=await trx('uts_firm_settings').where({firm_id:firm.id}).forUpdate().first(),before=JSON.parse(row?.data||'{}'),after=structuredClone(before);
  await writeFile(directory+`settings-before-${Date.now()}.json`,JSON.stringify(row??null,null,2),{mode:0o600,flag:'wx'});
  after.templates??={};for(const kind of ['bills','invoices'])after.templates[kind]={...after.templates[kind],documentLayout:'reference-v1'};
  if(JSON.stringify(before)===JSON.stringify(after))return;
  await trx('uts_firm_settings').insert({firm_id:firm.id,data:JSON.stringify(after)}).onConflict('firm_id').merge({data:JSON.stringify(after)});
  await audit(trx,null,'settings.updated',firm.id,{module:'settings',firmId:firm.id,before,after,reason:'A.K. reference Seller/Buyer layout: two-row title and metadata, document-specific tables, retain paper modes and original history'});
 });
 console.log(JSON.stringify({applied:apply,firm:JSON.parse(firm.data).name,firmId:firm.id,kinds:['bills','invoices'],documentLayout:'reference-v1',paperSettingsPreserved:true}));
}finally{await closeDatabase();}
