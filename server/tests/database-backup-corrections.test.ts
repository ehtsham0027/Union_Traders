import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {mkdtemp, readFile, writeFile, mkdir, rm, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import mysql from 'mysql2/promise';
import * as service from '../src/services/database-backup.service.js';
import {backupHash} from '../src/services/database-backup-format.service.js';
import {restrictBackupPath} from '../src/services/database-backup-key.service.js';

test('schema relocation preserves literals/comments and fails closed on unsupported object semantics', () => {
  const input = "SELECT old /* old.table */ .tab, `old`.tab; -- old.tab\n# old.tab\nSELECT 'old.tab', \"old.tab\", 'it\\'s old.tab', 'it''s old.tab'; /*!50003 SELECT old.tab */; /*M!100100 SELECT `old`.tab */";
  assert.equal(service.rebaseDatabaseSql(input, 'old', 'new'), input.replace('SELECT old /*', 'SELECT new /*').replace('`old`.tab;', '`new`.tab;').replace('50003 SELECT old.tab', '50003 SELECT new.tab').replace('100100 SELECT `old`.tab', '100100 SELECT `new`.tab'));
  for (const sql of ["PREPARE s FROM 'SELECT * FROM old.tab'", "EXECUTE IMMEDIATE 'SELECT * FROM old.tab'", "/*!50003 SET sql_mode = 'ANSI_QUOTES' */; SELECT \"old\".tab", "SET sql_mode='NO_BACKSLASH_ESCAPES'", 'USE old', 'CREATE DATABASE old', 'SELECT `unterminated', '/* unterminated']) assert.throws(() => service.rebaseDatabaseSql(sql, 'old', 'new'), undefined, sql);
  assert.equal(service.rebaseDatabaseSql("INSERT INTO t VALUES ('PREPARE old.tab; USE old; ANSI_QUOTES')", 'old', 'new'), "INSERT INTO t VALUES ('PREPARE old.tab; USE old; ANSI_QUOTES')");
});

test('native correction regressions use only generated databases and synthetic keys', async t => {
  const area = await mkdtemp(join(tmpdir(), 'uts-backup-corrections-'));
  const name = 'uts_correction_' + randomBytes(6).toString('hex'), target = name + '_target';
  const credentials = {host: process.env.AUTH_TEST_MYSQL_HOST || 'localhost', port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306), user: process.env.AUTH_TEST_MYSQL_USER || 'root', password: process.env.AUTH_TEST_MYSQL_PASSWORD || '', database: name};
  const admin = await mysql.createConnection({...credentials, database: undefined});
  let source: mysql.Connection | undefined, recovered: mysql.Connection | undefined;
  const key = randomBytes(32), keyId = backupHash(key).slice(0, 24);
  const context = {directory: join(area, 'backups'), credentials: async () => credentials, key: async () => ({key, keyId})};
  const journal = (id: string) => join(context.directory, '.jobs', id + '.json');
  const archive = (id: string) => join(context.directory, id + '.zip');
  try {
    for (const db of [name, target]) await admin.query('CREATE DATABASE `' + db + '` CHARACTER SET utf8mb4');
    source = await mysql.createConnection(credentials);
    await source.query('CREATE TABLE amounts(id INT PRIMARY KEY,amount DECIMAL(18,2),note TEXT) ENGINE=InnoDB');
    await source.query('INSERT INTO amounts VALUES(1,100.00,?)', [name + '.amounts is stored financial text']);
    await source.query('CREATE PROCEDURE qualified_total() SELECT SUM(amount) total FROM ' + name + '.amounts');
    await source.query('CREATE VIEW qualified_view AS SELECT * FROM `' + name + '`.amounts');
    await source.query('CREATE TABLE marker(id INT PRIMARY KEY) ENGINE=InnoDB');
    await source.query('CREATE TRIGGER qualified_trigger AFTER INSERT ON marker FOR EACH ROW UPDATE ' + name + '.amounts SET amount=amount+1');
    await source.query('CREATE EVENT qualified_event ON SCHEDULE EVERY 1 DAY DISABLE DO UPDATE `' + name + '`.amounts SET amount=amount+2');
    await t.test('healthy scheduled slot skips only after reauthentication; corruption/missing/key failure create new jobs', async () => {
      const now = new Date('2026-12-27T22:00:00Z');
      const first: any = await service.runScheduledDatabaseBackup(context, now);
      assert.equal(first.job.state, 'succeeded');
      assert.deepEqual(await service.runScheduledDatabaseBackup(context, now), {skipped: true});
      await writeFile(archive(first.job.id), 'corrupt scheduled archive');
      const retry: any = await service.runScheduledDatabaseBackup(context, now);
      assert.equal(retry.job.state, 'succeeded'); assert.notEqual(retry.job.id, first.job.id);
      assert.equal(JSON.parse(await readFile(journal(first.job.id), 'utf8')).verificationState, 'failed');
      await rm(archive(retry.job.id));
      const missingRetry: any = await service.runScheduledDatabaseBackup(context, now);
      assert.equal(missingRetry.job.state, 'succeeded'); assert.notEqual(missingRetry.job.id, retry.job.id);
      const count = (await service.listDatabaseBackupJobs(context)).length;
      await assert.rejects(() => service.runScheduledDatabaseBackup({...context, key: async () => { throw new Error('Synthetic unavailable key'); }}, now));
      const jobs = await service.listDatabaseBackupJobs(context);
      assert.equal(jobs.length, count + 1, 'Unavailable key journals a new failed attempt, never skips');
      assert.equal(jobs.find(j => j.id === missingRetry.job.id)?.verificationState, 'failed');
      assert.deepEqual(await service.runScheduledDatabaseBackup(context, now), {skipped: true}, 'Restored key can reauthenticate the existing healthy bytes');
      assert.equal((await service.listDatabaseBackupJobs(context)).find(j => j.id === first.job.id)?.verificationState, 'failed');
    });
    await t.test('post-publication corruption persists as failed after restart and never prunes the last good archive', async () => {
      const old: any = await service.createDatabaseBackup(context);
      const oldJob = {...old.job, createdAt: '2000-01-01T00:00:00Z'};
      await writeFile(journal(oldJob.id), JSON.stringify(oldJob));
      const events: {action: string; job: any}[] = []; let failedId = '';
      await assert.rejects(() => service.createDatabaseBackup({...context, event: async (action, job) => {
        events.push({action, job: structuredClone(job)});
        if (action === 'database-backup.backup.published') { failedId = job.id; assert.equal(job.state, 'running'); assert.notEqual((await service.databaseBackupStatus(context)).lastSuccessfulBackup?.id, job.id); await writeFile(archive(job.id), 'post-publication fault'); }
      }}));
      const persisted = JSON.parse(await readFile(journal(failedId), 'utf8'));
      assert.equal(persisted.state, 'failed'); assert.equal(persisted.verificationState, 'failed');
      assert.equal(persisted.verifiedAt, undefined); assert.equal(persisted.retentionError, undefined);
      assert.ok((await readdir(context.directory)).includes(oldJob.id + '.zip'));
      // A fresh context/status read loads only durable JSON, as after restart.
      const status = await service.databaseBackupStatus({...context});
      assert.notEqual(status.lastSuccessfulBackup?.id, failedId);
      assert.equal(status.jobs.find(j => j.id === failedId)?.verificationState, 'failed');
      const script = `import {databaseBackupStatus} from ${JSON.stringify(new URL('../src/services/database-backup.service.ts', import.meta.url).href)}; const result=await databaseBackupStatus({directory:process.argv[1],credentials:async()=>{throw Error('Unused')},key:async()=>({key:Buffer.alloc(32),keyId:'synthetic-status-only'})}); console.log(JSON.stringify(result));`;
      const restarted = JSON.parse((await promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, context.directory], {windowsHide: true})).stdout);
      assert.equal(restarted.jobs.find((j: any) => j.id === failedId).verificationState, 'failed');
      assert.equal(restarted.jobs.find((j: any) => j.id === failedId).state, 'failed');
      assert.notEqual(restarted.lastSuccessfulBackup?.id, failedId);
      assert.ok(events.some(e => e.action === 'database-backup.integrity.failed' && e.job.verificationState === 'failed'));
      assert.ok(events.some(e => e.action === 'database-backup.backup.failed' && e.job.state === 'failed'));
      assert.ok(!events.some(e => e.action === 'database-backup.backup.succeeded'));
      assert.deepEqual(service.retentionCandidates([oldJob], {...oldJob, verificationState: 'failed'}, new Date()), []);
    });
    await t.test('retention cleanup failure stays distinct from archive integrity failure', async () => {
      const old: any = await service.createDatabaseBackup(context);
      await writeFile(journal(old.job.id), JSON.stringify({...old.job, createdAt: '2000-01-01T00:00:00Z'}));
      await rm(archive(old.job.id)); await mkdir(archive(old.job.id)); await writeFile(join(archive(old.job.id), 'not-an-archive'), 'storage fault');
      const replacement: any = await service.createDatabaseBackup(context);
      assert.equal(replacement.job.state, 'succeeded'); assert.equal(replacement.job.verificationState, 'passed');
      assert.match(replacement.job.retentionError, /retention cleanup failed/);
      await service.downloadDatabaseBackup(replacement.job.id, context);
      await rm(archive(old.job.id), {recursive: true});
    });
    await t.test('unsupported dynamic object SQL fails before the first target table is imported', async () => {
      await source!.query("CREATE PROCEDURE dynamic_probe() BEGIN SET @s='SELECT * FROM " + name + ".amounts'; PREPARE probe FROM @s; EXECUTE probe; DEALLOCATE PREPARE probe; END");
      const backup: any = await service.createDatabaseBackup(context);
      await assert.rejects(() => service.restoreDatabaseBackup(backup.job.id, target, context));
      const empty = await mysql.createConnection({...credentials, database: target});
      try { const [tables]: any = await empty.query('SHOW TABLES'); assert.equal(tables.length, 0); } finally { await empty.end(); }
      await source!.query('DROP PROCEDURE dynamic_probe');
    });
    await t.test('native SUM procedure, view, trigger and event relocate; restored objects survive source removal', async () => {
      const backup: any = await service.createDatabaseBackup(context);
      await service.restoreDatabaseBackup(backup.job.id, target, context);
      recovered = await mysql.createConnection({...credentials, database: target});
      await source!.query('INSERT INTO amounts VALUES(2,200,?)', ['only in source']);
      const [before]: any = await recovered.query('CALL qualified_total()');
      assert.equal(before[0][0].total, '100.00', 'Must never read the changed source total 300.00');
      await source!.end(); source = undefined;
      await admin.query('DROP DATABASE `' + name + '`');
      const [after]: any = await recovered.query('CALL qualified_total()'); assert.equal(after[0][0].total, '100.00');
      const [view]: any = await recovered.query('SELECT * FROM qualified_view'); assert.equal(view[0].note, name + '.amounts is stored financial text');
      await recovered.query('INSERT INTO marker VALUES(1)');
      const [trigger]: any = await recovered.query('CALL qualified_total()'); assert.equal(trigger[0][0].total, '101.00');
      const [event]: any = await recovered.query('SHOW CREATE EVENT qualified_event');
      assert.ok(event[0]['Create Event'].includes('`' + target + '`.amounts'));
      assert.ok(!event[0]['Create Event'].includes('`' + name + '`.amounts'));
    });
  } finally {
    await recovered?.end(); await source?.end();
    for (const db of [target, name]) await admin.query('DROP DATABASE IF EXISTS `' + db + '`');
    await admin.end(); await rm(area, {recursive: true, force: true});
  }
});

test('Windows ACL replaces explicit Everyone grants on synthetic files and directories', {skip: process.platform !== 'win32'}, async () => {
  const area = await mkdtemp(join(tmpdir(), 'uts-backup-acl-')), execute = promisify(execFile);
  try {
    for (const directory of [false, true]) {
      const path = join(area, directory ? 'protected-directory' : 'synthetic-key');
      if (directory) await mkdir(path); else await writeFile(path, 'SYNTHETIC_NOT_A_KEY');
      await execute('icacls.exe', [path, '/grant', '*S-1-1-0:' + (directory ? '(OI)(CI)' : '') + 'R'], {windowsHide: true});
      await restrictBackupPath(path, directory);
      const script = `$a=Get-Acl -LiteralPath '${path.replaceAll("'", "''")}'; @($a.Access | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value }) | ConvertTo-Json`;
      const {stdout} = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {windowsHide: true});
      const trustees: string[] = JSON.parse(stdout); assert.ok(!trustees.includes('S-1-1-0')); assert.ok(trustees.includes('S-1-5-18')); assert.equal(trustees.length, 2);
      await restrictBackupPath(path, directory); // Safe idempotent enforcement.
    }
    await assert.rejects(() => restrictBackupPath(join(area, 'missing')), /could not be confirmed/);
  } finally { await rm(area, {recursive: true, force: true}); }
});
