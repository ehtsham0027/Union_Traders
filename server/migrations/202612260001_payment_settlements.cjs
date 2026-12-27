exports.up = async function(db) {
  await db.schema.createTable('uts_settlement_lock',t=>{t.integer('id').primary();});
  await db('uts_settlement_lock').insert({id:1});
  await db.schema.createTable('uts_receipts',t=>{
    t.string('id',36).primary();t.string('customer_id',36).notNullable().references('id').inTable('uts_customers');
    t.date('entry_date').notNullable();t.string('method',20).notNullable();t.decimal('amount',20,2).notNullable();
    t.text('cheque_details').notNullable();t.text('remarks').notNullable();t.text('selected_bills').notNullable();
    t.string('state',20).notNullable().defaultTo('Active');t.integer('version').notNullable().defaultTo(1);
    t.timestamp('created_at').defaultTo(db.fn.now());t.timestamp('updated_at').defaultTo(db.fn.now());t.index(['customer_id','state']);
  });
  await db.schema.createTable('uts_receipt_deductions',t=>{
    t.string('id',36).primary();t.string('receipt_id',36).notNullable().references('id').inTable('uts_receipts');
    t.integer('receipt_version').notNullable();t.string('category',120).notNullable();t.decimal('amount',20,2).notNullable();t.text('remarks').notNullable();
  });
  await db.schema.createTable('uts_receipt_allocations',t=>{
    t.string('id',36).primary();t.string('receipt_id',36).notNullable().references('id').inTable('uts_receipts');
    t.integer('receipt_version').notNullable();t.string('transaction_id',36).notNullable().references('id').inTable('uts_transactions');
    t.string('deduction_id',36).nullable().references('id').inTable('uts_receipt_deductions');t.string('kind',20).notNullable();t.decimal('amount',20,2).notNullable();
    t.timestamp('created_at').defaultTo(db.fn.now());t.timestamp('cancelled_at').nullable();t.string('reversal_id',36).nullable();
    t.index(['transaction_id','cancelled_at']);t.index(['receipt_id','cancelled_at']);
  });
  await db.schema.createTable('uts_receipt_reversals',t=>{
    t.string('id',36).primary();t.string('receipt_id',36).notNullable().references('id').inTable('uts_receipts');
    t.string('reason',80).notNullable();t.integer('receipt_version').notNullable();t.text('before_values','longtext').notNullable();t.text('after_values','longtext').notNullable();t.timestamp('created_at').defaultTo(db.fn.now());
  });
  await db.schema.alterTable('uts_receipt_allocations',t=>{t.foreign('reversal_id').references('id').inTable('uts_receipt_reversals');});
  await db.schema.createTable('uts_receipt_requests',t=>{
    t.string('id',64).primary();t.string('request_hash',64).notNullable();t.string('receipt_id',36).nullable().references('id').inTable('uts_receipts');
  });
  await db.raw('ALTER TABLE uts_receipts ADD CONSTRAINT uts_receipt_nonnegative CHECK (amount >= 0)');
  await db.raw('ALTER TABLE uts_receipt_deductions ADD CONSTRAINT uts_deduction_positive CHECK (amount > 0)');
  await db.raw("ALTER TABLE uts_receipt_allocations ADD CONSTRAINT uts_allocation_positive CHECK (amount > 0), ADD CONSTRAINT uts_allocation_kind CHECK ((kind = 'Cash' AND deduction_id IS NULL) OR (kind = 'Deduction' AND deduction_id IS NOT NULL))");
};
exports.down=async function(){throw new Error('Financial history migration is forward-only.');};
