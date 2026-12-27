const modules = ['dashboard','transactions','quotations','purchase-orders','customers','products','firms','reports','settings','recycle-bin','document-studio'];
exports.up = async function(db) {
  await db.schema.createTable('uts_user_modules', t => {t.integer('user_id').unsigned().notNullable().references('id').inTable('uts_users').onDelete('CASCADE');t.string('module',60).notNullable();t.text('permissions').notNullable();t.primary(['user_id','module']);});
  // Preserve existing firm-scoped access, without granting new global financial or administrative access.
  for(const user of await db('uts_users').whereNot({role:'super_admin'})) {
    const assignments=await db('uts_user_firms').where({user_id:user.id});
    const actions=new Set(assignments.flatMap(a=>JSON.parse(a.permissions)));
    for(const module of modules) {
      const permissions=['view',...(['transactions','quotations','purchase-orders'].includes(module)?['create','edit','delete'].filter(a=>actions.has(a)):[])].filter(a=>a!=='view'||actions.has('read'));
      if(permissions.length)await db('uts_user_modules').insert({user_id:user.id,module,permissions:JSON.stringify(permissions)});
    }
  }
  await db.schema.createTable('uts_customer_openings', t=>{t.string('customer_id',36).primary().references('id').inTable('uts_customers');t.decimal('amount',20,2).notNullable().defaultTo(0);t.date('entry_date').notNullable();t.integer('version').notNullable().defaultTo(1);t.timestamp('updated_at').defaultTo(db.fn.now());});
  const customers=await db('uts_customers').select('id');
  for(const c of customers)await db('uts_customer_openings').insert({customer_id:c.id,amount:'0.00',entry_date:new Date().toISOString().slice(0,10)});
  await db.schema.createTable('uts_advances', t=>{t.string('id',36).primary();t.string('customer_id',36).notNullable().references('id').inTable('uts_customers');t.date('entry_date').notNullable();t.decimal('amount',20,2).notNullable();t.text('remarks').notNullable();t.integer('version').notNullable().defaultTo(1);t.timestamp('deleted_at').nullable();t.timestamp('created_at').defaultTo(db.fn.now());t.timestamp('updated_at').defaultTo(db.fn.now());t.index(['customer_id','deleted_at']);});
  await db.raw('ALTER TABLE uts_advances ADD CONSTRAINT uts_advance_positive CHECK (amount > 0)');
  await db.schema.createTable('uts_finance_requests', t=>{t.string('id',64).primary();t.string('request_hash',64).notNullable();t.string('advance_id',36).nullable().references('id').inTable('uts_advances');});
  await db.schema.alterTable('uts_audit_events',t=>{t.string('module',60).nullable().index();t.string('entity',80).nullable();t.string('entity_id',120).nullable().index();t.string('action',100).nullable();t.text('before_values','longtext').nullable();t.text('after_values','longtext').nullable();});
  await db('uts_audit_events').insert({event_type:'finance.migration_initialized',actor_type:'system',summary:'Phase 1: initialized existing customers at zero opening balance',module:'customer-finance',entity:'migration',entity_id:'202612250001_customer_finance',action:'finance.migration_initialized',metadata:JSON.stringify({customers:customers.length,currency:'PKR',financialEffect:'0.00'})});
};
exports.down = async function(){throw new Error('Financial history migration is forward-only. Restore a verified backup to roll back.');};
