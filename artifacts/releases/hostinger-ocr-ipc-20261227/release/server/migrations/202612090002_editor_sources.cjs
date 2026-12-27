exports.up=async function(knex){
  await knex.schema.createTable('uts_quotation_requests',t=>{
    t.string('id',64).primary();t.string('request_hash',64).notNullable();
    t.string('record_id',36).nullable().references('id').inTable('uts_business_records').onDelete('SET NULL');
  });
  await knex.schema.alterTable('uts_quotations',t=>{
    t.string('source_extraction_id',36).nullable().references('id').inTable('uts_ocr_extractions');

    t.text('internal_notes').nullable();
  });
  await knex.schema.alterTable('uts_transactions',t=>{
    t.text('internal_notes').nullable();
  });
};
exports.down=async function(knex){
 await knex.schema.alterTable('uts_transactions',t=>t.dropColumns('internal_notes'));
 await knex.schema.alterTable('uts_quotations',t=>{t.dropForeign('source_extraction_id');t.dropColumns('source_extraction_id','internal_notes');});
 await knex.schema.dropTable('uts_quotation_requests');
};
