exports.up = async function up(knex) {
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
    table.integer("created_by").unsigned().notNullable();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists("uts_ocr_extractions");
  await knex.schema.dropTableIfExists("uts_document_sequences");
  await knex.schema.dropTableIfExists("uts_business_records");
};
