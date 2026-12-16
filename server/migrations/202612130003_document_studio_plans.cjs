exports.up=async function(db){
  await db.schema.createTable('uts_studio_plans',t=>{
    t.string('id',36).primary();t.string('owner_firm_id',36).notNullable().references('id').inTable('uts_firms').onDelete('RESTRICT');
    t.integer('actor_id').unsigned().notNullable().references('id').inTable('uts_users');t.string('operation',16).notNullable();
    t.string('request_key',80).notNullable();t.string('request_hash',64).notNullable();t.text('reason').notNullable();
    t.timestamp('created_at').notNullable();t.timestamp('expires_at').notNullable();t.unique(['actor_id','request_key'],'uts_studio_plan_request_uq');
  });
  await db.schema.createTable('uts_studio_plan_items',t=>{
    t.string('id',36).primary();t.string('plan_id',36).notNullable().references('id').inTable('uts_studio_plans').onDelete('RESTRICT');
    t.string('document_id',36).notNullable().references('id').inTable('uts_business_records').onDelete('RESTRICT');
    t.integer('ordinal').notNullable();t.text('context_json','longtext').notNullable();t.string('context_sha256',64).notNullable();t.string('source_hash',64).notNullable();t.integer('source_revision').notNullable();
    t.string('template_version_id',36).nullable().references('id').inTable('uts_document_template_versions').onDelete('RESTRICT');
    t.string('token_hash',64).notNullable();t.boolean('preview_reviewed').notNullable().defaultTo(false);t.string('state',16).notNullable();
    t.text('preview_base64','longtext').notNullable();t.string('preview_sha256',64).notNullable();t.integer('page_count').notNullable();
    t.string('snapshot_id',36).nullable().references('id').inTable('uts_document_print_snapshots').onDelete('RESTRICT');
    t.text('error').nullable();t.timestamp('confirmed_at').nullable();t.unique(['plan_id','document_id'],'uts_studio_plan_doc_uq');
  });
  await db.schema.createTable('uts_studio_plan_assets',t=>{
    t.string('item_id',36).notNullable().references('id').inTable('uts_studio_plan_items').onDelete('RESTRICT');
    t.string('asset_id',36).notNullable().references('id').inTable('uts_document_template_assets').onDelete('RESTRICT');t.primary(['item_id','asset_id']);
  });
};
exports.down=async()=>{throw new Error('Studio confirmation history must be retained. Use a preservation-aware forward recovery.');};
