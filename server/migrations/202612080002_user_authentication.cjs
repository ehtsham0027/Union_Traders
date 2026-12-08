exports.up = async function up(knex) {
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
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists("uts_sessions");
  await knex.schema.dropTableIfExists("uts_users");
};
