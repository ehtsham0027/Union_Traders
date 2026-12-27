import {resolve} from 'node:path';
import {getDatabase,closeDatabase} from '../src/database/knex.js';

// Explicit additive migration; startup never applies this financial migration.
const db=await getDatabase();
try{
 const tables=['uts_customers','uts_firms','uts_users','uts_catalogue_items','uts_business_records','uts_transactions','uts_transaction_documents','uts_advances','uts_customer_openings','uts_document_templates','uts_document_template_assignments'];
 const counts=async()=>Object.fromEntries(await Promise.all(tables.map(async table=>[table,Number((await db(table).count({n:'*'}).first())?.n||0)])));
 const before=await counts();
 const result=[];
 for(const name of ['202612260001_payment_settlements.cjs','202612260002_receipt_revision.cjs','202612260003_deduction_order.cjs'])result.push(await db.migrate.up({directory:resolve('migrations'),extension:'cjs',loadExtensions:['.cjs'],tableName:'uts_knex_migrations',name}));
 const after=await counts();
 if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Preserved table counts changed; inspect the migration result.');
 console.log(JSON.stringify({migration:result,preservedCountsBefore:before,preservedCountsAfter:after,receipts:Number((await db('uts_receipts').count({n:'*'}).first())?.n||0)},null,2));
}finally{await closeDatabase();}
