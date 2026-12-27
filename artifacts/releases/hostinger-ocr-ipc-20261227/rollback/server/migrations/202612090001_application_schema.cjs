// Fresh-install baseline for the transaction-centric application. No business seeds.
exports.up=async function(knex){
  await (async()=>{
await knex.schema.createTable("uts_installation_meta", (table) => {
    table.tinyint("id").unsigned().primary();
    table.string("application_name", 120).notNullable();
    table.string("schema_version", 32).notNullable();
    table.timestamp("installed_at").notNullable().defaultTo(knex.fn.now());
  });

  await knex("uts_installation_meta").insert({
    id: 1,
    application_name: "Union Traders Business Suite",
    schema_version: "1.0.0",
  });

  await knex.schema.createTable("uts_app_settings", (table) => {
    table.bigIncrements("id").primary();
    table.string("setting_key", 120).notNullable().unique();
    table.text("setting_value", "longtext").nullable();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at").notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable("uts_audit_events", (table) => {
    table.bigIncrements("id").primary();
    table.string("event_type", 100).notNullable();
    table.string("actor_type", 40).notNullable().defaultTo("system");
    table.string("actor_reference", 120).nullable();
    table.text("summary").notNullable();
    table.json("metadata").nullable();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
    table.index(["event_type", "created_at"], "uts_audit_type_created_idx");
  });
  })();
  await (async()=>{
await knex.schema.createTable("uts_users", (table) => {
    table.increments("id").primary();
    table.string("name", 120).notNullable();
    table.string("email", 254).notNullable().unique();
    table.string("password_hash", 256).notNullable();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at").notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable("uts_sessions", (table) => {
    table.string("token_hash", 64).primary();
    table.integer("user_id").unsigned().notNullable().references("id").inTable("uts_users").onDelete("CASCADE");
    table.timestamp("expires_at").notNullable().index();
  });
  })();
  await (async()=>{
await knex.schema.createTable("uts_business_records", table => {
    table.string("id", 36).primary();
    table.string("kind", 40).notNullable().index();
    table.text("data", "longtext").notNullable();
    table.timestamp("deleted_at").nullable();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at").notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable("uts_document_sequences", table => {
    table.string("kind", 40).primary();
    table.integer("last_number").unsigned().notNullable();
  });
  await knex.schema.createTable("uts_ocr_extractions", table => {
    table.string("id", 36).primary();
    table.string("file_name", 255).notNullable();
    table.text("result", "longtext").notNullable();
    table.string("bill_id", 36).nullable();
    table.string("po_record_id",36).nullable().references("id").inTable("uts_business_records").onDelete("SET NULL");
    table.string("po_number",255).nullable().index(); table.date("po_date").nullable();
    table.string("customer",255).nullable(); table.decimal("estimated_total",20,2).nullable();
    table.integer("created_by").unsigned().notNullable();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
  });
  })();
  await (async()=>{
await knex.schema.alterTable("uts_users", table => {
    table.string("role", 30).notNullable().defaultTo("employee");
    table.boolean("active").notNullable().defaultTo(true);
  });
  await knex.schema.createTable("uts_user_firms", table => {
    table.integer("user_id").unsigned().references("id").inTable("uts_users").onDelete("CASCADE");
    table.string("firm_id", 36).references("id").inTable("uts_business_records").onDelete("CASCADE");
    table.text("permissions").notNullable();
    table.primary(["user_id", "firm_id"]);
  });
  await knex.schema.createTable("uts_firm_settings", table => {
    table.string("firm_id", 36).primary().references("id").inTable("uts_business_records").onDelete("CASCADE");
    table.text("data", "longtext").notNullable();
  });
  await knex.schema.createTable("uts_numbering_settings", table => {
    table.string("firm_id", 36).references("id").inTable("uts_business_records");
    table.string("kind", 40); table.string("prefix", 60).notNullable();
    table.string("suffix", 60).notNullable().defaultTo("");
    table.integer("padding").unsigned().notNullable().defaultTo(6);
    table.bigInteger("next_number").unsigned().notNullable().defaultTo(1);
    table.boolean("annual_reset").notNullable().defaultTo(false);
    table.integer("sequence_year").nullable();
    table.primary(["firm_id", "kind"]);
  });
  await knex.schema.createTable("uts_transactions", table => {
    table.string("id", 36).primary();
    table.string("firm_id", 36).notNullable().references("id").inTable("uts_business_records");
    table.string("customer_id", 36).nullable().references("id").inTable("uts_business_records");
    table.string("source_extraction_id", 36).nullable().unique().references("id").inTable("uts_ocr_extractions");
    table.string("source_quotation_id", 36).nullable().unique().references("id").inTable("uts_business_records");
    table.string("po_identity", 64).nullable().unique();
    table.string("po_number", 255).nullable(); table.date("po_date").nullable();
    table.text("data", "longtext").notNullable();
    for (const name of ["subtotal", "tax_total", "grand_total"]) table.decimal(name, 20, 2).notNullable();
    table.integer("version").notNullable().defaultTo(1);
    table.timestamp("deleted_at").nullable();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at").notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable("uts_transaction_lines", table => {
    table.string("transaction_id", 36).references("id").inTable("uts_transactions").onDelete("CASCADE");
    table.integer("position").unsigned();
    table.string("item_id", 36).nullable().references("id").inTable("uts_business_records").onDelete("SET NULL");
    table.text("description").notNullable();
    table.decimal("quantity", 20, 6).notNullable(); table.decimal("unit_price", 20, 2).notNullable();
    table.decimal("tax_rate", 12, 6).nullable(); table.decimal("tax_amount", 20, 2).notNullable();
    table.decimal("line_total", 20, 2).notNullable();
    table.primary(["transaction_id", "position"]);
  });
  await knex.schema.createTable("uts_transaction_documents", table => {
    table.string("transaction_id", 36).references("id").inTable("uts_transactions").onDelete("CASCADE");
    table.string("document_id", 36).notNullable().unique().references("id").inTable("uts_business_records").onDelete("CASCADE");
    table.string("kind", 40); table.primary(["transaction_id", "kind"]);
  });
  await knex.schema.createTable("uts_document_numbers", table => {
    table.bigIncrements("id").primary();
    table.string("document_id", 36).nullable().unique().references("id").inTable("uts_business_records").onDelete("SET NULL");
    table.string("firm_id", 36).references("id").inTable("uts_business_records");
    table.string("kind", 40).notNullable(); table.string("number", 180).notNullable();
    table.unique(["firm_id", "kind", "number"]);
  });
  await knex.schema.createTable("uts_record_versions", table => {
    table.bigIncrements("id").primary(); table.string("record_id", 36).notNullable().index();
    table.string("transaction_id", 36).nullable().index(); table.integer("version").notNullable();
    table.text("snapshot", "longtext").notNullable(); table.integer("actor_id").unsigned().nullable();
    table.string("action", 50).notNullable(); table.timestamp("created_at").defaultTo(knex.fn.now());
  });
  await knex.schema.createTable("uts_creation_requests", table => {
    table.string("id", 64).primary(); table.string("request_hash", 64).notNullable();
    table.integer("actor_id").unsigned().notNullable().references("id").inTable("uts_users");
    table.string("bill_id", 36).nullable().references("id").inTable("uts_business_records").onDelete("SET NULL");
    table.boolean("completed").notNullable().defaultTo(false);
    table.timestamp("created_at").defaultTo(knex.fn.now());
  });
  await knex.schema.alterTable("uts_ocr_extractions", table => {
    table.string("file_path", 255).nullable(); table.string("checksum", 64).nullable().index();
    table.string("firm_id", 36).nullable().references("id").inTable("uts_business_records");
  });
  })();
  await (async()=>{
await knex.schema.createTable("uts_password_resets", table => {
    table.string("token_hash", 64).primary();
    table.integer("user_id").unsigned().notNullable().references("id").inTable("uts_users").onDelete("CASCADE");
    table.string("password_hash_at_request", 255).notNullable();
    table.timestamp("expires_at").notNullable().index();
    table.timestamp("created_at").defaultTo(knex.fn.now());
  });
  })();
  await (async()=>{
await knex.schema.createTable('uts_master_identities', t => {
    t.string('identity', 64).primary(); t.string('kind', 40).notNullable();
    t.string('record_id', 36).nullable().references('id').inTable('uts_business_records').onDelete('SET NULL');
  });
  await knex.schema.alterTable('uts_ocr_extractions', t => {
    t.string('state', 30).notNullable().defaultTo('Review Required').index();
    t.string('error_message', 500).nullable(); t.timestamp('processing_started_at').nullable(); t.text('review_data','longtext').nullable();
  });
  await knex('uts_ocr_extractions').whereNotNull('bill_id').update({state:'Converted'});
  await knex.schema.createTable('uts_ocr_attempts', t => {
    t.bigIncrements('id'); t.string('extraction_id',36).references('id').inTable('uts_ocr_extractions').onDelete('CASCADE');
    t.string('state',30).notNullable(); t.text('result','longtext').nullable(); t.string('error_message',500).nullable();
    t.timestamp('created_at').defaultTo(knex.fn.now());
  });
  await knex.schema.createTable('uts_upload_identities', t => {
    t.string('checksum',64).primary(); t.string('extraction_id',36).nullable().references('id').inTable('uts_ocr_extractions').onDelete('SET NULL');
  });

  })();
  await (async()=>{
for(const name of ['uts_firms','uts_customers','uts_catalogue_items'])await knex.schema.createTable(name,t=>{
    t.string('id',36).primary().references('id').inTable('uts_business_records').onDelete('CASCADE');t.string('name',255).notNullable().index();
    if(name==='uts_catalogue_items'){t.decimal('base_price',20,2).notNullable();}
    else{t.string('email',254).nullable();t.string('phone',80).nullable();t.text('address').nullable();}
  });
  await knex.schema.createTable('uts_customer_firms',t=>{t.string('customer_id',36).references('id').inTable('uts_customers').onDelete('CASCADE');t.string('firm_id',36).references('id').inTable('uts_firms');t.primary(['customer_id','firm_id']);});
  await knex.schema.createTable('uts_catalogue_firms',t=>{t.string('item_id',36).references('id').inTable('uts_catalogue_items').onDelete('CASCADE');t.string('firm_id',36).references('id').inTable('uts_firms');t.decimal('price',20,2).nullable();t.primary(['item_id','firm_id']);});
  await knex.schema.createTable('uts_quotations',t=>{t.string('id',36).primary().references('id').inTable('uts_business_records').onDelete('CASCADE');t.string('firm_id',36).references('id').inTable('uts_firms');t.string('customer_id',36).nullable().references('id').inTable('uts_customers');t.string('number',180).notNullable();t.date('date').notNullable();t.decimal('grand_total',20,2).notNullable();});
  await knex.schema.createTable('uts_quotation_lines',t=>{t.string('quotation_id',36).references('id').inTable('uts_quotations').onDelete('CASCADE');t.integer('position').unsigned();t.string('item_id',36).nullable().references('id').inTable('uts_catalogue_items').onDelete('SET NULL');t.text('description').notNullable();t.decimal('quantity',20,6).notNullable();t.decimal('unit_price',20,2).notNullable();t.decimal('tax_amount',20,2).notNullable();t.primary(['quotation_id','position']);});

  })();
  // Canonical relationships target typed entities, not document projections.
  await knex.schema.alterTable('uts_transactions',t=>{t.dropForeign('firm_id');t.dropForeign('customer_id');t.dropForeign('source_quotation_id');});
  await knex.schema.alterTable('uts_transactions',t=>{t.foreign('firm_id').references('id').inTable('uts_firms');t.foreign('customer_id').references('id').inTable('uts_customers');t.foreign('source_quotation_id').references('id').inTable('uts_quotations');});
  await knex.schema.alterTable('uts_transaction_lines',t=>t.dropForeign('item_id'));
  await knex.schema.alterTable('uts_transaction_lines',t=>t.foreign('item_id').references('id').inTable('uts_catalogue_items').onDelete('SET NULL'));

};
exports.down=async function(knex){
  for(const name of ['uts_quotation_lines','uts_transaction_lines','uts_transaction_documents','uts_document_numbers','uts_numbering_settings','uts_creation_requests','uts_upload_identities','uts_ocr_attempts','uts_transactions','uts_quotations','uts_ocr_extractions','uts_catalogue_firms','uts_customer_firms','uts_catalogue_items','uts_customers','uts_firms','uts_master_identities','uts_password_resets','uts_record_versions','uts_firm_settings','uts_user_firms','uts_document_sequences','uts_business_records','uts_sessions','uts_users','uts_audit_events','uts_app_settings','uts_installation_meta']) await knex.schema.dropTableIfExists(name);
};
