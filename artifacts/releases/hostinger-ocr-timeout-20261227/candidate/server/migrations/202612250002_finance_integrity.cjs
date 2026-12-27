exports.up=async function(db){
 const existing=await db('information_schema.TABLE_CONSTRAINTS').whereRaw('CONSTRAINT_SCHEMA=DATABASE()').where({TABLE_NAME:'uts_advances',CONSTRAINT_NAME:'uts_advance_positive'}).first();
 if(!existing)await db.raw('ALTER TABLE uts_advances ADD CONSTRAINT uts_advance_positive CHECK (amount > 0)');
 if(!await db('uts_audit_events').where({event_type:'finance.migration_initialized'}).first())await db('uts_audit_events').insert({event_type:'finance.migration_initialized',actor_type:'system',summary:'Phase 1: initialized existing customers at zero opening balance',module:'customer-finance',entity:'migration',entity_id:'202612250001_customer_finance',action:'finance.migration_initialized',metadata:JSON.stringify({customers:Number((await db('uts_customer_openings').count({n:'*'}).first()).n),currency:'PKR',financialEffect:'0.00'})});
};
exports.down=async function(){throw new Error('Financial history migration is forward-only.');};
