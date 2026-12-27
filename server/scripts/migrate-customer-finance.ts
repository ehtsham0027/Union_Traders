import {resolve} from 'node:path';
import {getDatabase,closeDatabase} from '../src/database/knex.js';
const db=await getDatabase();
try {
 const preserved=['uts_customers','uts_firms','uts_users','uts_catalogue_items','uts_business_records','uts_transactions','uts_document_templates','uts_document_template_assignments'];
 const counts=async()=>Object.fromEntries(await Promise.all(preserved.map(async name=>[name,Number((await db(name).count({n:'*'}).first())?.n||0)])));
 const before=await counts();
 const result=[];for(const name of ['202612250001_customer_finance.cjs','202612250002_finance_integrity.cjs'])result.push(await db.migrate.up({directory:resolve('migrations'),extension:'cjs',loadExtensions:['.cjs'],tableName:'uts_knex_migrations',name}));
 console.log(JSON.stringify({migration:result,preservedCountsBefore:before,preservedCountsAfter:await counts(),openingEntries:Number((await db('uts_customer_openings').count({n:'*'}).first())?.n||0)},null,2));
} finally {await closeDatabase();}
