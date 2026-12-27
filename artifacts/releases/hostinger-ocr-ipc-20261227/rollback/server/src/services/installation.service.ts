import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { open, mkdir, unlink, type FileHandle } from "node:fs/promises";
import type { Knex } from "knex";
import { createDatabaseClient, getDatabase } from "../database/knex.js";
import {
  installationExists,
  privateDataDirectory,
  saveDatabaseCredentials,
  type DatabaseCredentials,
} from "./database-config.service.js";

const serviceDirectory = dirname(fileURLToPath(import.meta.url));
const migrationsDirectory = resolve(serviceDirectory, "../../migrations");

export async function migrateInstalledApplication(): Promise<void> {
  if (!(await installationExists())) return;
  const database = await getDatabase();
  const options={directory:migrationsDirectory,extension:'cjs',loadExtensions:['.cjs'],tableName:'uts_knex_migrations'};
  const [,pending]=await database.migrate.list(options);
  // Phase 5A authorization excludes migration of an active installation. Keep
  // pre-existing startup behavior for older migrations; apply v2 only by an
  // independently authorized explicit migration command, never by app startup.
  for(const migration of pending as {name:string}[])if(!['202612130004_document_studio_v2.cjs','202612140005_document_studio_v3.cjs','202612260001_payment_settlements.cjs','202612260002_receipt_revision.cjs','202612260003_deduction_order.cjs'].includes(migration.name))await database.migrate.up({...options,name:migration.name});
}

export async function testDatabaseConnection(credentials: DatabaseCredentials): Promise<void> {
  const database = createDatabaseClient(credentials);
  try {
    await database.raw("SELECT 1 AS connection_test");
  } finally {
    await database.destroy();
  }
}

export async function installApplication(credentials: DatabaseCredentials): Promise<{ appliedMigrations: string[] }> {
  const privateDirectory = privateDataDirectory();
  await mkdir(privateDirectory, { recursive: true, mode: 0o700 });
  const lockPath = resolve(privateDirectory, "installation.lock");
  let lockHandle: FileHandle;
  try {
    lockHandle = await open(lockPath, "wx", 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new Error("INSTALLATION_IN_PROGRESS");
    throw error;
  }

  try {
    if (await installationExists()) throw new Error("APPLICATION_ALREADY_INSTALLED");
    await testDatabaseConnection(credentials);
    const database: Knex = createDatabaseClient(credentials);
    let appliedMigrations: string[] = [];
    try {
      const [batch, migrations] = await database.migrate.latest({
        directory: migrationsDirectory,
        extension: "cjs",
        loadExtensions: [".cjs"],
        tableName: "uts_knex_migrations",
      });
      appliedMigrations = migrations;
      if (batch < 0) throw new Error("Database migration did not complete.");
      await database.raw("SELECT 1 AS post_migration_check");
    } finally {
      await database.destroy();
    }

    // Persist only after migrations have completed successfully. If the process
    // stops before this point, Knex's migration history makes a retry safe.
    await saveDatabaseCredentials(credentials);
    return { appliedMigrations };
  } finally {
    await lockHandle.close();
    await unlink(lockPath).catch(() => undefined);
  }
}
