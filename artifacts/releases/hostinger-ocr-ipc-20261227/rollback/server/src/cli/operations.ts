import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { getDatabase, closeDatabase, createDatabaseClient } from "../database/knex.js";
import { loadDatabaseCredentials, privateDataDirectory } from "../services/database-config.service.js";
import { createBackup, readBackup, restoreBackup } from "../services/backup.service.js";
import { env } from "../config/env.js";
import { recoveryConfigured } from "../services/recovery-mail.service.js";
const [command, file, targetName] = process.argv.slice(2);
try {
  if (command === "preflight") {
    const db = await getDatabase(); await db.raw("SELECT 1");
    const [, pending] = await db.migrate.list({ directory: resolve(dirname(fileURLToPath(import.meta.url)), "../../migrations"), extension: "cjs", loadExtensions: [".cjs"], tableName: "uts_knex_migrations" });
    let ocrReachable = false;
    try { const response = await fetch(new URL("/health", env.OCR_URL), { signal: AbortSignal.timeout(15000) }); ocrReachable = response.ok; } catch { /* Report state, never provider details/secrets. */ }
    console.log(JSON.stringify({ nodeVersion: process.version, databaseConnected: true, pendingMigrations: pending.length, ocrReachable, ocrTokenConfigured: !!env.OCR_API_TOKEN, emailRecoveryConfigured: recoveryConfigured(), productionMode: env.NODE_ENV === "production", httpsAppUrl: !!env.APP_URL?.startsWith("https://"), frontendServedByNode: env.SERVE_FRONTEND === "true", publicRootCheckConfigured: !!env.PUBLIC_WEB_ROOT, privateStorageValidationPassed: !!privateDataDirectory() }));
  } else if (command === "backup") console.log(JSON.stringify(await createBackup(await getDatabase())));
  else if (command === "verify-backup" && file) {
    const saved = await readBackup(file); console.log(JSON.stringify({ verified: true, tables: saved.tables.length, files: saved.files.length, createdAt: saved.createdAt }));
  } else if (command === "restore-to-empty" && file && targetName && /^[a-zA-Z0-9_]+$/.test(targetName)) {
    const credentials = await loadDatabaseCredentials();
    if (targetName === credentials.database) throw new Error("Choose a separate empty database; the active application database cannot be overwritten.");
    const target = createDatabaseClient({ ...credentials, database: targetName });
    const uploads = resolve(privateDataDirectory(), "restores", randomBytes(8).toString("hex"));
    try { console.log(JSON.stringify({ ...await restoreBackup(target, file, uploads), restoredUploads: uploads, activeDatabaseUnchanged: true })); }
    finally { await target.destroy(); }
  } else throw new Error("Use backup, verify-backup <file>, or restore-to-empty <file> <existing-empty-database>.");
} catch (error) { console.error(error instanceof Error && !('sql' in error) ? error.message : "Operation failed. Check access, target schema and configuration."); process.exitCode = 1; }
finally { await closeDatabase(); }
