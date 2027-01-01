import {getDatabase,closeDatabase} from '../src/database/knex.js';
import {audit} from '../src/services/workflow-policy.service.js';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// Run from server/. Default is read-only. --apply changes output preferences only.
const apply=process.argv.includes('--apply');
const kinds=process.argv.includes('--delivery-only')?['delivery-challans']:['bills','invoices'];
try{
 const db=await getDatabase();
 const firms=await db('uts_business_records').where({kind:'firms'}).whereNull('deleted_at');
 const key=(name:string)=>name.replace(/[^a-z0-9]/gi,'').toLowerCase().replace(/^ms/,'');
 const expected=['akassociates','fourstarandcompany','umertradersgeneralordersuppliers'];
 if(firms.length!==3||!expected.every(name=>firms.some(f=>key(JSON.parse(f.data).name)===name)))throw new Error('Expected exactly the three authorized firms.');
 const output=fileURLToPath(new URL('../../artifacts/commercial-grid/',import.meta.url));await mkdir(output,{recursive:true});
 const before=await db('uts_firm_settings').whereIn('firm_id',firms.map(f=>f.id));
 if(apply){
  await writeFile(output+`settings-before-${Date.now()}.json`,JSON.stringify(before,null,2),{mode:0o600,flag:'wx'});
  await db.transaction(async trx=>{
   await trx('uts_business_records').whereIn('id',firms.map(f=>f.id)).orderBy('id').forUpdate();
   for(const firm of firms){
    const row=await trx('uts_firm_settings').where({firm_id:firm.id}).forUpdate().first(),previous=JSON.parse(row?.data||'{}');
    const next=structuredClone(previous);next.templates??={};
    for(const kind of kinds)next.templates[kind]={...next.templates[kind],documentLayout:'bordered-v1'};
    if(JSON.stringify(previous)===JSON.stringify(next))continue;
    await trx('uts_firm_settings').insert({firm_id:firm.id,data:JSON.stringify(next)}).onConflict('firm_id').merge({data:JSON.stringify(next)});
    await audit(trx,null,'settings.updated',firm.id,{module:'settings',firmId:firm.id,before:previous,after:next,reason:'User requested bordered document formats for all three firms; preserve paper choices'});
   }
  });
 }
 const result={applied:apply,firms:firms.map(f=>({id:f.id,name:JSON.parse(f.data).name})),documentKinds:kinds,documentLayout:'bordered-v1',paperChoicesPreserved:true,numberingUnchanged:true};
 await writeFile(output+'configuration.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await closeDatabase();}
