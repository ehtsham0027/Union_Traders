exports.up = async function up(knex) {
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
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists("uts_audit_events");
  await knex.schema.dropTableIfExists("uts_app_settings");
  await knex.schema.dropTableIfExists("uts_installation_meta");
};
