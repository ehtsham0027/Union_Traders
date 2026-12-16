// Additive Studio library only. Retain these tables on operational rollback.
exports.up = async function (db) {
  const owner = t => t.string('owner_firm_id',36).notNullable().references('id').inTable('uts_firms').onDelete('RESTRICT');
  const actor = (t, name) => t.integer(name).unsigned().notNullable().references('id').inTable('uts_users').onDelete('RESTRICT');
  await db.schema.createTable('uts_document_templates', t => {
    t.string('id',36).primary(); owner(t); t.string('document_kind',32).notNullable(); t.string('name',120).notNullable();
    t.text('draft_json','longtext').notNullable(); t.integer('draft_revision').unsigned().notNullable().defaultTo(1);
    t.integer('metadata_revision').unsigned().notNullable().defaultTo(1); t.timestamp('archived_at').nullable();
    actor(t,'created_by'); actor(t,'updated_by'); t.timestamp('created_at').defaultTo(db.fn.now()); t.timestamp('updated_at').defaultTo(db.fn.now());
    t.unique(['id','owner_firm_id','document_kind'],'uts_tpl_owner_kind_uq'); t.unique(['id','owner_firm_id'],'uts_tpl_owner_uq'); t.index(['owner_firm_id','document_kind','archived_at'],'uts_tpl_list_idx');
  });
  await db.schema.createTable('uts_document_template_versions', t => {
    t.string('id',36).primary(); t.string('template_id',36).notNullable(); owner(t); t.string('document_kind',32).notNullable();
    t.integer('ordinal').unsigned().notNullable(); t.integer('schema_version').notNullable(); t.integer('registry_version').notNullable();
    t.string('renderer_compatibility',40).notNullable(); t.string('validation_state',24).notNullable();
    t.text('canonical_json','longtext').notNullable(); t.string('sha256',64).notNullable(); actor(t,'published_by');
    t.timestamp('published_at').defaultTo(db.fn.now()); t.string('reason',500).notNullable();
    t.unique(['template_id','ordinal'],'uts_tpl_ordinal_uq'); t.unique(['id','owner_firm_id','document_kind'],'uts_tpl_ver_owner_kind_uq');
    t.unique(['id','owner_firm_id'],'uts_tpl_ver_owner_uq');
    t.foreign(['template_id','owner_firm_id','document_kind'],'uts_tpl_ver_parent_fk').references(['id','owner_firm_id','document_kind']).inTable('uts_document_templates').onDelete('RESTRICT');
  });
  await db.schema.createTable('uts_document_template_assignments', t => {
    owner(t); t.string('document_kind',32).notNullable(); t.string('mode',12).notNullable(); t.string('version_id',36).nullable();
    t.integer('revision').unsigned().notNullable(); actor(t,'updated_by'); t.timestamp('updated_at').defaultTo(db.fn.now()); t.string('reason',500).notNullable();
    t.primary(['owner_firm_id','document_kind']);
    t.foreign(['version_id','owner_firm_id','document_kind'],'uts_tpl_assign_version_fk').references(['id','owner_firm_id','document_kind']).inTable('uts_document_template_versions').onDelete('RESTRICT');
  });
  await db.schema.createTable('uts_document_template_assets', t => {
    t.string('id',36).primary(); owner(t); t.string('storage_key',100).notNullable().unique(); t.string('role',16).notNullable();
    t.string('media_type',32).notNullable(); t.integer('byte_count').unsigned().notNullable(); t.integer('width').unsigned().notNullable(); t.integer('height').unsigned().notNullable();
    t.string('sha256',64).notNullable(); actor(t,'created_by'); t.timestamp('created_at').defaultTo(db.fn.now());
    t.unique(['id','owner_firm_id'],'uts_tpl_asset_owner_uq');
  });
  for (const [table,parent,column] of [
    ['uts_document_template_asset_refs','uts_document_template_versions','version_id'],
    ['uts_document_template_draft_asset_refs','uts_document_templates','template_id'],
  ]) await db.schema.createTable(table,t => {
    t.string(column,36).notNullable(); t.string('asset_id',36).notNullable(); t.string('owner_firm_id',36).notNullable(); t.primary([column,'asset_id']);
    if(column==='template_id') t.foreign([column,'owner_firm_id'],'uts_tpl_draft_parent_fk').references(['id','owner_firm_id']).inTable(parent).onDelete('RESTRICT');
    else t.foreign([column,'owner_firm_id'],'uts_tpl_ref_version_fk').references(['id','owner_firm_id']).inTable(parent).onDelete('RESTRICT');
    t.foreign(['asset_id','owner_firm_id'],column==='version_id'?'uts_tpl_ref_asset_fk':'uts_tpl_draft_asset_fk').references(['id','owner_firm_id']).inTable('uts_document_template_assets').onDelete('RESTRICT');
  });
  await db.schema.createTable('uts_document_template_requests', t => {
    actor(t,'actor_id'); t.string('operation',80).notNullable(); t.string('key_hash',64).notNullable(); t.string('request_hash',64).notNullable();
    t.text('result_json','longtext').notNullable(); t.timestamp('created_at').defaultTo(db.fn.now()); t.primary(['actor_id','operation','key_hash']);
  });
};
exports.down = async function () { throw new Error('Studio rollback retains immutable library data. Disable authoring; do not drop tables.'); };
