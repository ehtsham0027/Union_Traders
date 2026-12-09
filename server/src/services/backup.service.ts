import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import type { Knex } from "knex";
import { env } from "../config/env.js";
import { privateDataDirectory } from "./database-config.service.js";

type Snapshot = { format: string; createdAt: string; tables: { name: string; schema: string; columns: Record<string, any>; rows: Record<string, any>[] }[]; files: { name: string; data: string }[] };
const safeTable = (name: string) => /^uts_[a-zA-Z0-9_]+$/.test(name);
const safeFile = (name: string) => /^uploads\/[a-f0-9]{48}\.pdf$/.test(name);
function key() { if (!env.APP_ENCRYPTION_KEY) throw new Error("APP_ENCRYPTION_KEY is required."); return Buffer.from(env.APP_ENCRYPTION_KEY, "hex"); }

export async function createBackup(db: Knex, destination?: string) {
  const snapshot = await db.transaction(async trx => {
    const [tables] = await trx.raw("SHOW TABLES LIKE 'uts\\_%'");
    const saved: Snapshot = { format: "uts-full-backup-v2", createdAt: new Date().toISOString(), tables: [], files: [] };
    for (const entry of tables) {
      const name = String(Object.values(entry)[0]);
      if (!safeTable(name)) throw new Error("Unexpected table identifier.");
      const [schema] = await trx.raw("SHOW CREATE TABLE ??", [name]);
      const columns = await trx(name).columnInfo();
      const query = trx(name).select("*");
      for (const [column, info] of Object.entries(columns)) if (info.type === "date") query.select(trx.raw("DATE_FORMAT(??, '%Y-%m-%d') AS ??", [column, column]));
      saved.tables.push({ name, schema: String(Object.values(schema[0])[1]), columns, rows: await query });
    }
    const files = saved.tables.find(table => table.name === "uts_ocr_extractions")?.rows.map(row => row.file_path).filter(Boolean) || [];
    for (const name of new Set<string>(files)) {
      if (!safeFile(name)) throw new Error("Unexpected upload storage identifier.");
      saved.files.push({ name, data: (await readFile(resolve(privateDataDirectory(), name))).toString("base64") });
    }
    return saved;
  });
  const directory = resolve(privateDataDirectory(), "backups"); await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = destination ? resolve(destination) : resolve(directory, `full-${Date.now()}-${randomBytes(4).toString("hex")}.enc`);
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(snapshot)))), cipher.final()]);
  await writeFile(file, JSON.stringify({ format: "uts-encrypted-backup-v2", algorithm: "aes-256-gcm", iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") }), { flag: "wx", mode: 0o600 });
  return { file, tables: snapshot.tables.length, files: snapshot.files.length };
}
export async function readBackup(file: string): Promise<Snapshot> {
  const envelope = JSON.parse(await readFile(resolve(file), "utf8"));
  if (envelope.format !== "uts-encrypted-backup-v2" || envelope.algorithm !== "aes-256-gcm") throw new Error("Unsupported backup format.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(envelope.iv, "base64"));
  decipher.setAuthTag(Buffer.from(envelope.authTag, "base64"));
  const saved = JSON.parse(gunzipSync(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()])).toString("utf8")) as Snapshot;
  if (saved.format !== "uts-full-backup-v2" || !Array.isArray(saved.tables) || !Array.isArray(saved.files) || saved.tables.some(table => !safeTable(table.name)) || saved.files.some(file => !safeFile(file.name))) throw new Error("Invalid backup content.");
  return saved;
}
export async function restoreBackup(target: Knex, file: string, uploadDirectory: string) {
  const saved = await readBackup(file);
  const [existing] = await target.raw("SHOW TABLES");
  if (existing.length) throw new Error("Restore target must be an existing, completely empty database. Nothing was overwritten.");
  // Pin one connection for FK checks. MySQL DDL is not transactional; an
  // interrupted restore must be retried into another empty target database.
  const connection = await target.client.acquireConnection();
  try {
    await target.raw("SET FOREIGN_KEY_CHECKS = 0").connection(connection);
    for (const table of saved.tables) await target.raw(table.schema).connection(connection);
    for (const table of saved.tables) {
      if (["uts_sessions", "uts_password_resets"].includes(table.name)) continue;
      for (let i = 0; i < table.rows.length; i += 100) {
        const rows = table.rows.slice(i, i + 100).map(row => Object.fromEntries(Object.entries(row).map(([name, value]) => {
          const type = table.columns[name]?.type || "";
          return [name, type === "json" && value != null && typeof value === "object" ? JSON.stringify(value) : value != null && /timestamp|datetime/.test(type) ? new Date(String(value)) : value && typeof value === "object" && value.type === "Buffer" ? Buffer.from(value.data) : value];
        })));
        await target(table.name).connection(connection).insert(rows);
      }
    }
  } finally { try { await target.raw("SET FOREIGN_KEY_CHECKS = 1").connection(connection); } finally { await target.client.releaseConnection(connection); } }
  if (saved.tables.some(table => table.name === "uts_knex_migrations_lock")) await target("uts_knex_migrations_lock").update({ is_locked: 0 });
  for (const upload of saved.files) {
    const destination = resolve(uploadDirectory, upload.name);
    await mkdir(resolve(destination, ".."), { recursive: true, mode: 0o700 });
    await writeFile(destination, Buffer.from(upload.data, "base64"), { flag: "wx", mode: 0o600 });
  }
  return { tables: saved.tables.length, files: saved.files.length, sessionsRevoked: true };
}
