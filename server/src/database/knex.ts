import knex, { type Knex } from "knex";
import { loadDatabaseCredentials, type DatabaseCredentials } from "../services/database-config.service.js";

let databaseInstance: Knex | null = null;

export function createDatabaseClient(credentials: DatabaseCredentials): Knex {
  return knex({
    client: "mysql2",
    connection: {
      host: credentials.host,
      port: credentials.port,
      user: credentials.user,
      password: credentials.password,
      database: credentials.database,
      charset: "utf8mb4",
      timezone: "Z",
      connectTimeout: 10000,
      decimalNumbers: false,
      multipleStatements: false,
    },
    pool: { min: 0, max: 5, acquireTimeoutMillis: 10000 },
  });
}

export async function getDatabase(): Promise<Knex> {
  if (databaseInstance) return databaseInstance;
  const credentials = await loadDatabaseCredentials();
  databaseInstance = createDatabaseClient(credentials);
  return databaseInstance;
}

export async function setDatabase(credentials: DatabaseCredentials): Promise<void> {
  if (databaseInstance) await databaseInstance.destroy();
  databaseInstance = createDatabaseClient(credentials);
}

export async function closeDatabase(): Promise<void> {
  if (!databaseInstance) return;
  await databaseInstance.destroy();
  databaseInstance = null;
}
