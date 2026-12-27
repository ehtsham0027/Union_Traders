import {spawn} from 'node:child_process';
import {open, readFile, writeFile, rm, stat} from 'node:fs/promises';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import type {DatabaseCredentials} from './database-config.service.js';
import {MAX_BACKUP_BYTES, sqlProof} from './database-backup-format.service.js';
import {restrictBackupPath} from './database-backup-key.service.js';

export const dumpTool = () => process.env.MARIADB_DUMP_PATH || 'C:/xampp/mysql/bin/mariadb-dump.exe';
const importTool = () => process.env.MARIADB_CLIENT_PATH || 'C:/xampp/mysql/bin/mariadb.exe';
const quoteOption = (value: string) => '"' + value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n').replaceAll('\r', '\\r') + '"';

async function nativeProcess(tool: string, args: string[], input: string | null, output: string | null) {
  const fdIn = input ? await open(input, 'r') : null, fdOut = output ? await open(output, 'wx', 0o600) : null;
  try {
    await new Promise<void>((done, fail) => {
      const child = spawn(tool, args, {windowsHide: true, shell: false, stdio: [fdIn?.fd ?? 'ignore', fdOut?.fd ?? 'ignore', 'pipe']});
      child.stderr?.resume(); // Native errors can contain SQL/credentials; never forward.
      let tooLarge = false;
      const watch = output ? setInterval(() => { void stat(output).then(s => { if (s.size > MAX_BACKUP_BYTES) { tooLarge = true; child.kill(); } }).catch(() => {}); }, 100) : null;
      const timer = setTimeout(() => child.kill(), 10 * 60 * 1000);
      child.on('error', () => { clearTimeout(timer); if (watch) clearInterval(watch); fail(new Error('MariaDB utility could not be started. Check configured binary paths.')); });
      child.on('close', code => { clearTimeout(timer); if (watch) clearInterval(watch); code === 0 && !tooLarge ? done() : fail(new Error(tooLarge ? 'Database exceeds the 256 MiB dump limit.' : 'MariaDB operation failed or timed out. Check privileges, compatibility and target isolation.')); });
    });
    if (fdOut) await fdOut.sync();
  } finally { await fdIn?.close(); await fdOut?.close(); }
}

export async function withNativeCredentials<T>(credentials: DatabaseCredentials, stage: string, action: (option: string) => Promise<T>) {
  const file = join(stage, 'client.cnf');
  await writeFile(file, `[client]\nhost=${quoteOption(credentials.host)}\nport=${credentials.port}\nuser=${quoteOption(credentials.user)}\npassword=${quoteOption(credentials.password)}\nprotocol=tcp\ndefault-character-set=utf8mb4\n`, {flag: 'wx', mode: 0o600});
  await restrictBackupPath(file);
  try { return await action('--defaults-file=' + file); } finally { await rm(file, {force: true}); }
}

export async function nativeDump(credentials: DatabaseCredentials, stage: string, output: string, option: string) {
  await nativeProcess(dumpTool(), [option, '--single-transaction', '--quick', '--skip-lock-tables', '--routines', '--events', '--triggers', '--hex-blob', '--tz-utc', '--complete-insert', '--skip-extended-insert', '--order-by-primary', '--skip-comments', '--skip-dump-date', '--skip-add-locks', '--skip-disable-keys', '--', credentials.database], null, output);
  if ((await stat(output)).size > MAX_BACKUP_BYTES) throw new Error('Database exceeds the 256 MiB dump limit.');
  return readFile(output);
}

export async function nativeImport(credentials: DatabaseCredentials, option: string, input: string) {
  await nativeProcess(importTool(), [option, '--binary-mode', '--skip-reconnect', '--', credentials.database], input, null);
}

export async function databaseInventory(connection: mysql.Connection) {
  const [tables]: any = await connection.query('SELECT TABLE_NAME name,ENGINE engine,TABLE_TYPE type FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME');
  const base = tables.filter((t: any) => t.type === 'BASE TABLE');
  if (base.some((t: any) => t.engine !== 'InnoDB')) throw new Error('Online consistent backup requires every base table to use InnoDB.');
  if (tables.some((t: any) => !/^[a-zA-Z0-9_]+$/.test(t.name))) throw new Error('Unsupported database identifier.');
  const objects: {type: string; name: string}[] = tables.map((t: any) => ({type: t.type, name: t.name}));
  for (const [kind, query] of [
    ['TRIGGER', 'SELECT TRIGGER_NAME name FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()'],
    ['ROUTINE', 'SELECT ROUTINE_NAME name FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE()'],
    ['EVENT', 'SELECT EVENT_NAME name FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()'],
  ]) { const [rows]: any = await connection.query(query); objects.push(...rows.map((r: any) => ({type: kind, name: r.name}))); }
  objects.sort((a, b) => (a.type + a.name).localeCompare(b.type + b.name));
  const [version]: any = await connection.query('SELECT VERSION() version');
  const [migrations]: any = base.some((t: any) => t.name === 'uts_knex_migrations') ? await connection.query('SELECT name FROM uts_knex_migrations ORDER BY id') : [[]];
  return {tables: base.map((t: any) => t.name) as string[], objects, databaseVersion: String(version[0].version), migrations: migrations.map((r: any) => String(r.name)) as string[]};
}

export async function checkRestoredRelationships(connection: mysql.Connection) {
  const [keys]: any = await connection.query('SELECT CONSTRAINT_NAME c,TABLE_NAME t,COLUMN_NAME col,REFERENCED_TABLE_NAME rt,REFERENCED_COLUMN_NAME rc,ORDINAL_POSITION pos FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION');
  const quote = (s: string) => '`' + s.replaceAll('`', '``') + '`';
  const groups = new Map<string, any[]>();
  for (const key of keys) { const id = key.t + ':' + key.c; groups.set(id, [...(groups.get(id) || []), key]); }
  for (const parts of groups.values()) {
    const p = parts[0];
    const [bad]: any = await connection.query(`SELECT 1 FROM ${quote(p.t)} c WHERE ${parts.map(k => `c.${quote(k.col)} IS NOT NULL`).join(' AND ')} AND NOT EXISTS (SELECT 1 FROM ${quote(p.rt)} p WHERE ${parts.map(k => `c.${quote(k.col)}=p.${quote(k.rc)}`).join(' AND ')}) LIMIT 1`);
    if (bad.length) throw new Error('Restored database contains a broken relationship.');
  }
}

export async function restorePreflight(credentials: DatabaseCredentials, name: string) {
  if (!/^[a-zA-Z0-9_]{1,64}$/.test(name) || name.toLowerCase() === credentials.database.toLowerCase() || ['mysql', 'information_schema', 'performance_schema', 'sys'].includes(name.toLowerCase())) throw new Error('Choose a separate existing empty application database.');
  const target = {...credentials, database: name}; const connection = await mysql.createConnection(target);
  try {
    const inventory = await databaseInventory(connection);
    if (inventory.objects.length) throw new Error('Restore target must be completely empty. Nothing was overwritten.');
    const [scheduler]: any = await connection.query('SELECT @@event_scheduler setting');
    if (String(scheduler[0].setting).toUpperCase() === 'ON') throw new Error('Restore requires a server with event_scheduler OFF to prevent restored events executing before validation.');
    return target;
  } finally { await connection.end(); }
}

export {sqlProof};
