import {randomBytes} from 'node:crypto';
import {hostname} from 'node:os';
import {mkdir, readdir, readFile, writeFile, rm, statfs, mkdtemp, link, stat} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import mysql from 'mysql2/promise';
import {loadDatabaseCredentials, type DatabaseCredentials} from './database-config.service.js';
import {databaseBackupDirectory, loadDatabaseBackupKey, restrictBackupPath} from './database-backup-key.service.js';
import {atomicBackupWrite, backupHash, boundedBackupRead, externalFilesWarning, packDatabase, unpackDatabase, sqlProof, type DatabaseManifest} from './database-backup-format.service.js';
import {checkRestoredRelationships, databaseInventory, nativeDump, nativeImport, restorePreflight, withNativeCredentials} from './database-backup-native.service.js';

export type DatabaseBackupJob = {id: string; operation: 'backup' | 'restore' | 'verify' | 'missed'; state: 'running' | 'succeeded' | 'failed' | 'missed'; createdAt: string; completedAt?: string; slot?: string; actorId?: number; pid: number; host: string; backupId?: string; bytes?: number; checksum?: string; databaseVersion?: string; verifiedAt?: string; verificationState?: 'passed' | 'failed'; error?: string; retentionError?: string; deletedAt?: string; target?: string};
export type BackupContext = {directory: string; credentials: () => Promise<DatabaseCredentials>; key: () => Promise<{key: Buffer; keyId: string}>; availableBytes?: () => Promise<number>; event?: (event: string, job: DatabaseBackupJob) => Promise<void>};
export const defaultBackupContext = (): BackupContext => ({directory: databaseBackupDirectory(), credentials: loadDatabaseCredentials, key: loadDatabaseBackupKey});
const jobId = () => randomBytes(16).toString('hex');
const validId = (id: string) => /^[a-f0-9]{32}$/.test(id);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code !== 'ESRCH'; } };
const jobsDirectory = (context: BackupContext) => join(context.directory, '.jobs');
const fileFor = (context: BackupContext, id: string) => { if (!validId(id)) throw new Error('Invalid backup identity.'); return join(context.directory, id + '.zip'); };

export function backupSchedule(now = new Date()) {
  const karachi = new Date(now.getTime() + 5 * 3600000);
  const date = karachi.toISOString().slice(0, 10);
  let slot = new Date(date + 'T02:00:00+05:00');
  if (slot > now) slot = new Date(slot.getTime() - 86400000);
  return {dueSlot: slot.toISOString(), nextScheduledBackup: new Date(slot.getTime() + 86400000).toISOString(), timezone: 'Asia/Karachi', hour: '02:00', retentionDays: 180};
}

async function prepare(context: BackupContext) {
  await mkdir(context.directory, {recursive: true, mode: 0o700}); await restrictBackupPath(context.directory, true);
  await mkdir(jobsDirectory(context), {recursive: true, mode: 0o700});
  await restrictBackupPath(jobsDirectory(context), true);
}
async function save(context: BackupContext, job: DatabaseBackupJob) { await atomicBackupWrite(join(jobsDirectory(context), job.id + '.json'), JSON.stringify(job)); }
async function event(context: BackupContext, action: string, job: DatabaseBackupJob) {
  // The durable per-job journal survives source DB outages/restores. Database
  // mirroring uses existing audit sanitization but must not hide a completed ZIP.
  if (context.event) try { await context.event(action, job); } catch { /* local job is authoritative operational evidence */ }
}

async function acquire(context: BackupContext) {
  await prepare(context); const path = join(context.directory, '.runner-lock');
  try { await mkdir(path); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    let owner: {pid: number; host: string};
    try { owner = JSON.parse(await readFile(join(path, 'owner.json'), 'utf8')); } catch { throw new Error('Backup lock requires operator inspection; ownership is incomplete.'); }
    if (owner.host !== hostname() || alive(owner.pid)) throw new Error('Another backup or recovery operation is already running.');
    // Rename is the stale-lock claim: two contenders cannot delete a new lock.
    const stale = path + '.' + jobId() + '.stale';
    const {rename} = await import('node:fs/promises'); await rename(path, stale); await rm(stale, {recursive: true, force: true}); await mkdir(path);
  }
  await writeFile(join(path, 'owner.json'), JSON.stringify({pid: process.pid, host: hostname()}), {flag: 'wx', mode: 0o600});
  try {
  for (const job of await listDatabaseBackupJobs(context)) if (job.state === 'running') {
    job.state = 'failed'; job.error = 'Interrupted execution; no successful recovery point was published for this job.'; job.completedAt = new Date().toISOString(); await save(context, job); await event(context, 'database-backup.interrupted', job);
  }
  // Clear only our own abandoned staging after exclusive ownership. No source
  // uploads, legacy backups or application directories are traversed.
  for (const entry of await readdir(context.directory, {withFileTypes: true})) if (entry.isDirectory() && /^\.stage-[a-zA-Z0-9_-]+$/.test(entry.name)) await rm(join(context.directory, entry.name), {recursive: true, force: true});
  } catch (error) { await rm(path, {recursive: true, force: true}); throw error; }
  return () => rm(path, {recursive: true, force: true});
}

export async function listDatabaseBackupJobs(context = defaultBackupContext()) {
  let entries: string[]; try { entries = await readdir(jobsDirectory(context)); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; throw e; }
  const jobs: DatabaseBackupJob[] = [];
  for (const name of entries.filter(n => /^[a-f0-9]{32}\.json$/.test(n))) jobs.push(JSON.parse(await readFile(join(jobsDirectory(context), name), 'utf8')));
  return jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export async function databaseBackupStatus(context = defaultBackupContext(), now = new Date(), page = 1, pageSize = 25) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![10, 25, 50, 100].includes(pageSize)) throw new Error('Invalid backup history page.');
  const jobs = await listDatabaseBackupJobs(context);
  let configured = false; try { await context.key(); configured = true; } catch { /* return no key/path details */ }
  return {configured, ...backupSchedule(now), schedulerActivation: 'Operator-managed; task is not installed or activated by the application.', warning: externalFilesWarning, lastSuccessfulBackup: jobs.find(j => j.operation === 'backup' && j.state === 'succeeded' && j.verificationState === 'passed' && j.verifiedAt && !j.deletedAt) || null, jobs: jobs.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: jobs.length};
}

export function retentionCandidates(jobs: DatabaseBackupJob[], replacement: DatabaseBackupJob, now: Date) {
  if (replacement.operation !== 'backup' || replacement.state !== 'succeeded' || replacement.verificationState !== 'passed' || !replacement.verifiedAt || replacement.deletedAt) return [];
  // Retention is elapsed age from actual creation, not scheduled time: a late
  // catch-up must still receive its complete 180 days of protection.
  const cutoff = now.getTime() - 180 * 86400000;
  return jobs.filter(j => j.operation === 'backup' && j.state === 'succeeded' && j.verificationState === 'passed' && j.verifiedAt && !j.deletedAt && j.id !== replacement.id && Date.parse(j.createdAt) < cutoff);
}

async function verified(context: BackupContext, id: string, publishing = false) {
  const job = (await listDatabaseBackupJobs(context)).find(j => j.id === id && j.operation === 'backup' && (j.state === 'succeeded' || (publishing && j.state === 'running')) && !j.deletedAt);
  if (!job) throw new Error('Verified backup was not found.');
  try {
  const bytes = await boundedBackupRead(fileFor(context, id));
  if (backupHash(bytes) !== job.checksum) throw new Error('Archive checksum failed.');
  const key = await context.key(); const decoded = await unpackDatabase(bytes, key.key, key.keyId);
  if (decoded.manifest.id !== id) throw new Error('Backup identity failed.');
  if (job.verificationState === 'failed') { job.verificationState = 'passed'; job.verifiedAt = new Date().toISOString(); delete job.error; await save(context, job); }
  return {job, bytes, ...decoded};
  } catch (error) {
    job.verificationState = 'failed'; delete job.verifiedAt; job.error = 'Archive verification failed. This recovery point is unavailable until repaired and verified.';
    await save(context, job); await event(context, 'database-backup.integrity.failed', job); throw error;
  }
}

export async function downloadDatabaseBackup(id: string, context = defaultBackupContext()) { return (await verified(context, id)).bytes; }

// Trusted OS recovery operation for a downloaded package or lost local catalog.
// No SQL is executed, and no key/configuration/file payload is extracted.
export async function importDatabaseBackupArchive(path: string, context = defaultBackupContext()) {
  const release = await acquire(context);
  try {
    const bytes = await boundedBackupRead(resolve(path)), key = await context.key();
    const {manifest} = await unpackDatabase(bytes, key.key, key.keyId);
    const destination = fileFor(context, manifest.id);
    try {
      const existing = await boundedBackupRead(destination);
      if (backupHash(existing) !== backupHash(bytes)) throw new Error('A different archive already uses this identity.');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      const stage = await mkdtemp(join(context.directory, '.stage-'));
      try { await restrictBackupPath(stage, true); const file = join(stage, 'adopt.zip'); await atomicBackupWrite(file, bytes); await link(file, destination); } finally { await rm(stage, {recursive: true, force: true}); }
    }
    const job: DatabaseBackupJob = {id: manifest.id, operation: 'backup', state: 'succeeded', createdAt: manifest.createdAt, completedAt: new Date().toISOString(), verifiedAt: new Date().toISOString(), verificationState: 'passed', pid: process.pid, host: hostname(), bytes: bytes.length, checksum: backupHash(bytes), databaseVersion: manifest.databaseVersion};
    await save(context, job); await event(context, 'database-backup.archive.imported', job);
    return {job, databaseOnly: true};
  } finally { await release(); }
}

async function runJob<T>(operation: DatabaseBackupJob['operation'], context: BackupContext, options: {actorId?: number; backupId?: string; target?: string; slot?: string}, action: (job: DatabaseBackupJob, stage: string) => Promise<T>) {
  const release = await acquire(context);
  const job: DatabaseBackupJob = {id: jobId(), operation, state: 'running', createdAt: new Date().toISOString(), pid: process.pid, host: hostname(), ...options};
  let stage: string | undefined;
  try {
    if (operation === 'backup' && options.slot) await recordMissedSlots(context, options.slot);
    if (options.slot) for (const previous of await listDatabaseBackupJobs(context)) {
      if (previous.operation !== 'backup' || previous.state !== 'succeeded' || previous.slot !== options.slot || previous.deletedAt) continue;
      try { await verified(context, previous.id); return {skipped: true}; }
      catch { /* Preserve the failed verification; attempt a new, separately journaled recovery point. */ }
    }
    await save(context, job); await event(context, 'database-backup.' + operation + '.started', job);
    const free = context.availableBytes ? await context.availableBytes() : await statfs(context.directory).then(space => Number(space.bavail) * Number(space.bsize));
    if (free < 1024 * 1024 * 1024) throw new Error('At least 1 GiB free staging space is required. No retained backup was deleted.');
    stage = await mkdtemp(join(context.directory, '.stage-')); await restrictBackupPath(stage, true);
    await action(job, stage);
    await save(context, job);
    if (operation === 'backup') {
      await event(context, 'database-backup.backup.published', job);
      // Publication is not success until the published bytes authenticate. Keep
      // integrity errors outside the retention catch and retain their journal.
      try { await verified(context, job.id, true); }
      catch (error) { Object.assign(job, (await listDatabaseBackupJobs(context)).find(j => j.id === job.id)); delete job.verifiedAt; throw error; }
      job.state = 'succeeded'; job.completedAt = new Date().toISOString(); await save(context, job);
      try {
      for (const old of retentionCandidates(await listDatabaseBackupJobs(context), job, new Date())) {
        await rm(fileFor(context, old.id), {force: true}); old.deletedAt = new Date().toISOString(); await save(context, old); await event(context, 'database-backup.retention.deleted', old);
      }
      } catch {
        // A concurrent download/verification may have invalidated the archive
        // while cleanup ran. Never restore the stale publication metadata.
        const persisted = (await listDatabaseBackupJobs(context)).find(j => j.id === job.id);
        if (persisted) { Object.assign(job, persisted); if (!persisted.verifiedAt) delete job.verifiedAt; }
        job.retentionError = 'Backup succeeded; retention cleanup failed. Retained recovery points require operator review.';
        await save(context, job); await event(context, 'database-backup.retention.failed', job);
      }
      if (job.verificationState === 'failed') throw new Error('Published archive is unavailable.');
      await event(context, 'database-backup.backup.succeeded', job);
    } else { job.state = 'succeeded'; job.completedAt = new Date().toISOString(); await save(context, job); await event(context, 'database-backup.' + operation + '.succeeded', job); }
    return {job};
  } catch (error) {
    // Fixed public failure text avoids native SQL, endpoints and credentials.
    job.state = 'failed'; job.error = job.verificationState === 'failed' ? 'Archive verification failed. This recovery point is unavailable until repaired and verified.' : 'Operation failed. Check database/tool/key availability, empty target, free space and runner permissions. No active database was overwritten.'; job.completedAt = new Date().toISOString();
    await save(context, job); await event(context, 'database-backup.' + operation + '.failed', job);
    throw new Error(job.error, {cause: error});
  } finally { try { if (stage) await rm(stage, {recursive: true, force: true}); } finally { await release(); } }
}

export async function createDatabaseBackup(context = defaultBackupContext(), options: {actorId?: number; slot?: string} = {}) {
  return runJob('backup', context, options, async (job, stage) => {
    const key = await context.key(), credentials = await context.credentials();
    const connection = await mysql.createConnection(credentials);
    let manifest: DatabaseManifest, sql: Buffer;
    try {
      await connection.query('SET SESSION lock_wait_timeout=15');
      // MariaDB backup stages exclude DDL for the duration of the single-
      // transaction logical dump; ordinary InnoDB commits remain available.
      await connection.query('BACKUP STAGE START'); await connection.query('BACKUP STAGE BLOCK_DDL');
      const inventory = await databaseInventory(connection);
      if (!inventory.tables.length) throw new Error('No application tables were found.');
      sql = await withNativeCredentials(credentials, stage, option => nativeDump(credentials, stage, join(stage, 'database.sql'), option));
      manifest = {format: 'uts-database-v1', id: job.id, createdAt: job.createdAt, databaseVersion: inventory.databaseVersion, databaseName: credentials.database, sqlBytes: sql.length, sqlSha256: backupHash(sql), ...sqlProof(sql, inventory.tables), objects: inventory.objects, migrations: inventory.migrations, scope: 'database-only', warning: externalFilesWarning};
    } finally { try { await connection.query('BACKUP STAGE END'); } finally { await connection.end(); } }
    const archive = await packDatabase(sql!, manifest!, key.key, key.keyId);
    await unpackDatabase(archive, key.key, key.keyId);
    const staged = join(stage, 'verified.zip'); await atomicBackupWrite(staged, archive);
    await unpackDatabase(await boundedBackupRead(staged), key.key, key.keyId);
    // Hard link is an exclusive atomic publication on the same filesystem.
    await link(staged, fileFor(context, job.id));
    job.bytes = archive.length; job.checksum = backupHash(archive); job.databaseVersion = manifest!.databaseVersion; job.verifiedAt = new Date().toISOString(); job.verificationState = 'passed';
  });
}

export async function verifyDatabaseBackup(id: string, context = defaultBackupContext(), actorId?: number) {
  return runJob('verify', context, {actorId, backupId: id}, async job => { const found = await verified(context, id); found.job.verifiedAt = new Date().toISOString(); await save(context, found.job); job.verifiedAt = found.job.verifiedAt; });
}

// Replace qualified source-schema identifiers outside SQL string literals. The
// native dump is authenticated; INSERT value text is never rewritten.
export function rebaseDatabaseSql(sql: string, from: string, to: string) {
  if (!/^[a-zA-Z0-9_]{1,64}$/.test(to)) throw new Error('Unsupported target schema.');
  type Token = {start: number; end: number; kind: 'identifier' | 'string' | 'symbol'; value: string; quoted?: boolean};
  const tokens: Token[] = [];
  // Executable MariaDB/MySQL version comments contain real SQL. Ordinary
  // comments, string literals and INSERT values must remain byte-for-byte.
  function scan(start: number, end: number) {
    let i = start;
    while (i < end) {
      const c = sql[i], begin = i;
      if (/\s/.test(c)) { i++; continue; }
      if (c === '#' || (sql.startsWith('--', i) && /\s/.test(sql[i + 2] || ' '))) { const next = sql.indexOf('\n', i); i = next < 0 ? end : next + 1; continue; }
      if (sql.startsWith('/*', i)) {
        const close = sql.indexOf('*/', i + 2); if (close < 0 || close >= end) throw new Error('Unterminated SQL comment.');
        const executable = /^\/\*(?:!|M!)(?:\d+)?\s*/.exec(sql.slice(i, close));
        if (executable) scan(i + executable[0].length, close);
        i = close + 2; continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        i++; let value = '', closed = false;
        while (i < end) {
          if (c !== '`' && sql[i] === '\\') { value += sql.slice(i, i + 2); i += 2; continue; }
          if (sql[i] === c) { if (sql[i + 1] === c) { value += c; i += 2; continue; } i++; closed = true; break; }
          value += sql[i++];
        }
        if (!closed) throw new Error('Unterminated SQL token.');
        tokens.push({start: begin, end: i, kind: c === '`' ? 'identifier' : 'string', value, quoted: c === '`'}); continue;
      }
      if (/[\w$\u0080-\uffff]/.test(c)) { while (i < end && /[\w$\u0080-\uffff]/.test(sql[i])) i++; tokens.push({start: begin, end: i, kind: 'identifier', value: sql.slice(begin, i)}); continue; }
      tokens.push({start: i, end: ++i, kind: 'symbol', value: c});
    }
  }
  scan(0, sql.length);
  const word = (index: number, value: string) => tokens[index]?.kind === 'identifier' && !tokens[index].quoted && tokens[index].value.toUpperCase() === value;
  const replacements: {start: number; end: number; text: string}[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    // Dynamic SQL and alternate quote/escape modes cannot be relocated by a
    // lexical rewrite. Reject them before import rather than guessing at text.
    if (word(i, 'PREPARE') || (word(i, 'EXECUTE') && word(i + 1, 'IMMEDIATE')) ||
        (word(i, 'SQL_MODE') && tokens[i + 1]?.value === '=' && tokens[i + 2]?.kind === 'string' && /\b(?:ANSI_QUOTES|NO_BACKSLASH_ESCAPES|ANSI|DB2|MAXDB|MSSQL|ORACLE|POSTGRESQL)\b/i.test(tokens[i + 2].value))) throw new Error('SQL object requires unsupported relocation semantics.');
    if (word(i, 'USE') || (word(i, 'CREATE') && word(i + 1, 'DATABASE'))) throw new Error('Database dump must not select or create another schema.');
    if (token.kind === 'identifier' && token.value.toLowerCase() === from.toLowerCase() && tokens[i + 1]?.value === '.') {
      replacements.push({start: token.start, end: token.end, text: token.quoted || !/^[a-zA-Z_$][\w$]*$/.test(to) ? '`' + to + '`' : to});
    }
  }
  let out = '', cursor = 0;
  for (const replacement of replacements) { out += sql.slice(cursor, replacement.start) + replacement.text; cursor = replacement.end; }
  return out + sql.slice(cursor);
}

export async function preflightDatabaseRestore(id: string, target: string, context = defaultBackupContext()) {
  await verified(context, id); await restorePreflight(await context.credentials(), target);
  return {safe: true, target, activeDatabaseUnchanged: true, warning: externalFilesWarning, instruction: 'Restore only into this empty database. Do not start the application against it until validation and maintenance cutover are complete.'};
}

export async function restoreDatabaseBackup(id: string, targetName: string, context = defaultBackupContext(), actorId?: number) {
  return runJob('restore', context, {actorId, backupId: id, target: targetName}, async (job, stage) => {
    const found = await verified(context, id), credentials = await context.credentials();
    const target = await restorePreflight(credentials, targetName);
    const connection = await mysql.createConnection(target);
    try {
      const [lock]: any = await connection.query('SELECT GET_LOCK(?,0) acquired', ['uts-db-restore:' + targetName.toLowerCase()]);
      if (Number(lock[0].acquired) !== 1) throw new Error('Restore target is in use.');
      await restorePreflight(credentials, targetName); // Recheck after exclusion.
      const input = join(stage, 'restore.sql');
      await writeFile(input, rebaseDatabaseSql(found.sql.toString('utf8'), found.manifest.databaseName, targetName), {flag: 'wx', mode: 0o600});
      await withNativeCredentials(target, stage, async option => {
        await nativeImport(target, option, input);
        const inventory = await databaseInventory(connection);
        if (JSON.stringify(inventory.objects) !== JSON.stringify(found.manifest.objects) || JSON.stringify(inventory.migrations) !== JSON.stringify(found.manifest.migrations)) throw new Error('Restored object or migration inventory differs.');
        const sql = await nativeDump(target, stage, join(stage, 'restored-check.sql'), option);
        const proof = sqlProof(Buffer.from(rebaseDatabaseSql(sql.toString('utf8'), targetName, found.manifest.databaseName)), inventory.tables);
        if (JSON.stringify(proof.tables) !== JSON.stringify(found.manifest.tables) || proof.schemaSha256 !== found.manifest.schemaSha256) throw new Error('Restored row content/count or schema validation failed.');
        await checkRestoredRelationships(connection);
      });
      // Exact DB restoration includes security records. Never activate a copied
      // session store: controlled cutover must revoke sessions before exposure.
      job.verifiedAt = new Date().toISOString();
    } finally { await connection.end(); }
  });
}

async function recordMissedSlots(context: BackupContext, dueSlot: string) {
  // Record missed slots since the newest observed scheduled slot (bounded to
  // retention horizon); first invocation records yesterday if no journal exists.
  const jobs = await listDatabaseBackupJobs(context);
  const last = jobs.filter(j => j.slot).map(j => j.slot!).sort().at(-1);
  const start = Math.max(last ? Date.parse(last) + 86400000 : Date.parse(dueSlot) - 86400000, Date.parse(dueSlot) - 180 * 86400000);
  for (let slot = start; slot < Date.parse(dueSlot); slot += 86400000) {
    const date = new Date(slot).toISOString(); if (jobs.some(j => j.slot === date)) continue;
    const missed: DatabaseBackupJob = {id: jobId(), operation: 'missed', state: 'missed', slot: date, createdAt: new Date().toISOString(), pid: process.pid, host: hostname(), error: 'Scheduled recovery point missed; catch-up cannot reconstruct that historical state.'};
    await save(context, missed); await event(context, 'database-backup.missed', missed);
  }
}
export async function runScheduledDatabaseBackup(context = defaultBackupContext(), now = new Date()) {
  return createDatabaseBackup(context, {slot: backupSchedule(now).dueSlot});
}
