exports.up=async function(db){
  await db.schema.createTable('uts_document_print_snapshots',t=>{
    t.string('id',36).primary();t.string('document_id',36).notNullable().references('id').inTable('uts_business_records').onDelete('RESTRICT');
    t.string('owner_firm_id',36).notNullable().references('id').inTable('uts_firms').onDelete('RESTRICT');t.string('document_kind',32).notNullable();
    t.integer('print_revision').unsigned().notNullable();t.string('parent_snapshot_id',36).nullable().references('id').inTable('uts_document_print_snapshots').onDelete('RESTRICT');
    t.string('record_snapshot_id',80).nullable();t.string('capture_kind',24).notNullable();t.string('render_mode',12).notNullable();t.string('template_version_id',36).nullable();
    t.text('canonical_context','longtext').notNullable();t.string('context_hash',64).notNullable();t.integer('contract_version').notNullable();t.string('renderer_version',40).notNullable();
    t.text('assignment_provenance').nullable();t.boolean('historical_appearance_unknown').notNullable();t.integer('captured_by').unsigned().notNullable().references('id').inTable('uts_users');t.timestamp('captured_at').notNullable();t.string('reason',500).nullable();
    t.unique(['document_id','print_revision'],'uts_print_revision_uq');t.unique(['id','document_id'],'uts_print_snapshot_doc_uq');t.unique(['id','owner_firm_id'],'uts_print_snapshot_owner_uq');
    t.foreign(['template_version_id','owner_firm_id','document_kind'],'uts_print_version_owner_fk').references(['id','owner_firm_id','document_kind']).inTable('uts_document_template_versions').onDelete('RESTRICT');
    t.index(['owner_firm_id','document_id'],'uts_print_owner_doc_idx');
  });
  await db.schema.createTable('uts_document_print_snapshot_assets',t=>{
    t.string('snapshot_id',36).notNullable();t.string('asset_id',36).notNullable();t.string('owner_firm_id',36).notNullable();t.primary(['snapshot_id','asset_id']);
    t.foreign(['snapshot_id','owner_firm_id'],'uts_print_asset_snapshot_fk').references(['id','owner_firm_id']).inTable('uts_document_print_snapshots').onDelete('RESTRICT');
    t.foreign(['asset_id','owner_firm_id'],'uts_print_asset_owner_fk').references(['id','owner_firm_id']).inTable('uts_document_template_assets').onDelete('RESTRICT');
  });
  await db.schema.createTable('uts_document_print_heads',t=>{
    t.string('document_id',36).primary().references('id').inTable('uts_business_records').onDelete('RESTRICT');t.string('owner_firm_id',36).notNullable().references('id').inTable('uts_firms');
    t.string('original_snapshot_id',36).nullable();t.string('latest_snapshot_id',36).notNullable();t.string('baseline_snapshot_id',36).nullable();t.integer('revision').unsigned().notNullable();
    for(const name of ['original_snapshot_id','latest_snapshot_id','baseline_snapshot_id'])t.foreign([name,'document_id'],`uts_print_head_${name}_fk`).references(['id','document_id']).inTable('uts_document_print_snapshots').onDelete('RESTRICT');
  });
  await db.schema.createTable('uts_document_pdf_artifacts',t=>{
    t.string('id',36).primary();t.string('snapshot_id',36).notNullable().unique().references('id').inTable('uts_document_print_snapshots').onDelete('RESTRICT');
    t.string('state',12).notNullable().defaultTo('pending');t.integer('attempt_count').unsigned().notNullable().defaultTo(0);t.string('lease_token',48).nullable();t.timestamp('lease_expires_at').nullable();
    t.string('storage_key',160).nullable().unique();t.string('pdf_sha256',64).nullable();t.integer('byte_count').unsigned().nullable();t.integer('page_count').unsigned().nullable();t.string('engine_version',40).notNullable();t.string('error_code',40).nullable();
    t.timestamp('created_at').defaultTo(db.fn.now());t.timestamp('ready_at').nullable();t.index(['state','lease_expires_at'],'uts_pdf_recovery_idx');
  });
};
exports.down=async function(){throw new Error('Print preservation rollback retains all snapshots and verified artifacts. Use a compatible forward correction.');};
