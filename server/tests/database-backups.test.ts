import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes, randomUUID} from 'node:crypto';
import {mkdtemp, readFile, writeFile, mkdir, rm, readdir} from 'node:fs/promises';
import {tmpdir, hostname} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import JSZip from 'jszip';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

test('Phase 4 database-only encrypted ZIP, isolated recovery, scheduler, retention and API authorization', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'uts-db-backup-test-'));
  const name = 'uts_backup_test_' + randomBytes(6).toString('hex'), restoredName = name + '_restored', emptyName = name + '_empty';
  const credentials = {host: process.env.AUTH_TEST_MYSQL_HOST || 'localhost', port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306), user: process.env.AUTH_TEST_MYSQL_USER || 'root', password: process.env.AUTH_TEST_MYSQL_PASSWORD || '', database: name};
  Object.assign(process.env, {NODE_ENV: 'test', PRIVATE_DATA_DIR: directory, DATABASE_BACKUP_DIR: join(directory, 'db-backups'), DATABASE_BACKUP_KEY_FILE: join(directory, 'key.dpapi'), PUBLIC_WEB_ROOT: '', APP_ENCRYPTION_KEY: randomBytes(32).toString('hex'), INSTALLATION_SECRET: randomBytes(32).toString('hex'), OCR_MODE: 'external', OCR_URL: 'http://127.0.0.1:1/ocr'});
  const admin = await mysql.createConnection({...credentials, database: undefined});
  let server: any, close: any, targetDb: any;
  try {
    for (const dbName of [name, restoredName, emptyName]) await admin.query('CREATE DATABASE `' + dbName + '` CHARACTER SET utf8mb4');
    const database = await import('../src/database/knex.js'); close = database.closeDatabase;
    await (await import('../src/services/installation.service.js')).installApplication(credentials);
    const db = await database.getDatabase();
    const {app} = await import('../src/app.js'); server = app.listen(0, '127.0.0.1'); await new Promise<void>(done => server.once('listening', done));
    const base = `http://127.0.0.1:${server.address().port}/api/v1/`;
    const password = 'Backup-test-password-123';
    const setup = await fetch(base + 'auth/setup', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Installation-Key': process.env.INSTALLATION_SECRET!}, body: JSON.stringify({name: 'Backup Administrator', email: 'backup@example.test', password})});
    assert.equal(setup.status, 201); const cookie = setup.headers.get('set-cookie')!.split(';')[0];
    const call = async (path: string, body?: any, method = 'POST', session = cookie) => {
      const r = await fetch(base + 'business/' + path, {method, headers: {'Content-Type': 'application/json', Cookie: session}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
      return {status: r.status, body: await r.json()};
    };
    const saved = async (path: string, body: any) => { const r = await call(path, body); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body.record; };
    const firm = await saved('records/firms', {name: 'Backup firm'});
    const buyer = await saved('records/customers', {name: 'BACKUP_SECRET_CUSTOMER', openingBalance: '-10', openingBalanceDate: '2000-01-01'});
    const bill = await saved('records/bills', {firmId: firm.id, firm: firm.name, customerId: buyer.id, customer: buyer.name, date: '1960-01-01', po: 'OLD', items: [{description: 'Financial fixture', quantity: '1', price: '100', tax: '0'}], clientRequestId: randomUUID()});
    await saved('payments', {customerId: buyer.id, date: '2020-01-01', method: 'Cheque', amount: '120', selectedBills: [bill.transactionId], deductions: [{category: 'Withholding', amount: '10', remarks: 'Category retained'}], clientRequestId: randomUUID()});
    await saved('advances', {customerId: buyer.id, amount: '200', date: '2020-01-02', remarks: 'Advance retained', clientRequestId: randomUUID()});
    await db.raw('CREATE TABLE backup_extra (id INT PRIMARY KEY, amount DECIMAL(30,2), bytes LONGBLOB, text_value TEXT) ENGINE=InnoDB');
    await db('backup_extra').insert({id: 1, amount: '12345678901234567890123.45', bytes: Buffer.from([0, 255, 128, 10]), text_value: `Unicode اردو and newline\n \\ quote ' and \`${name}\`. literal`});
    await db.raw('CREATE VIEW backup_view AS SELECT id,amount FROM backup_extra');
    await db.raw('CREATE PROCEDURE backup_proc() SELECT COUNT(*) FROM backup_extra');
    await db.raw("CREATE EVENT backup_event ON SCHEDULE EVERY 1 DAY DISABLE DO SELECT 1");
    await db.raw('CREATE TRIGGER backup_trigger BEFORE UPDATE ON backup_extra FOR EACH ROW SET NEW.id = OLD.id');
    for (const table of ['backup_counter_a', 'backup_counter_b']) { await db.raw('CREATE TABLE ?? (id INT PRIMARY KEY, value INT) ENGINE=InnoDB', [table]); await db(table).insert({id: 1, value: 0}); }
    await mkdir(join(directory, 'uploads')); await writeFile(join(directory, 'uploads', 'not-backed-up.pdf'), 'EXTERNAL_FILE_SECRET');
    const keys = await import('../src/services/database-backup-key.service.js');
    await keys.provisionDatabaseBackupKey(join(directory, 'offline-key.txt'));
    const service = await import('../src/services/database-backup.service.js');
    const format = await import('../src/services/database-backup-format.service.js');
    const context = service.defaultBackupContext();
    let backupId = '';
    await t.test('full native consistent dump produces authenticated real ZIP containing database only', async () => {
      let stop = false, commits = 0;
      const writer = (async () => { while (!stop) { await db.transaction(async trx => { await trx('backup_counter_a').where({id: 1}).increment('value', 1); await trx('backup_counter_b').where({id: 1}).increment('value', 1); }); commits++; await new Promise(done => setTimeout(done, 5)); } })();
      let result: any; try { result = await call('database-backups/run', {}); } finally { stop = true; await writer; }
      assert.equal(result.status, 201, JSON.stringify(result.body)); assert.ok(commits > 0, 'Ordinary transactional writers continue during capture');
      backupId = result.body.job.id;
      const bytes = await service.downloadDatabaseBackup(backupId);
      assert.equal(bytes.subarray(0, 2).toString(), 'PK'); assert.ok(!bytes.includes(Buffer.from('BACKUP_SECRET_CUSTOMER'))); assert.ok(!bytes.includes(Buffer.from('EXTERNAL_FILE_SECRET')));
      const zip = await JSZip.loadAsync(bytes); assert.deepEqual(Object.keys(zip.files).sort(), ['database.gcm', 'header.json']);
      const key = await keys.loadDatabaseBackupKey(); const decoded = await format.unpackDatabase(bytes, key.key, key.keyId);
      assert.equal(decoded.manifest.tables.backup_extra.rows, 1); assert.equal(decoded.manifest.scope, 'database-only'); assert.ok(decoded.sql.includes(Buffer.from('BACKUP_SECRET_CUSTOMER')));
      assert.ok(!decoded.sql.includes(Buffer.from('EXTERNAL_FILE_SECRET'))); assert.ok(!JSON.stringify(decoded.manifest).includes(key.key.toString('hex')));
      assert.ok(decoded.manifest.objects.some(o => o.type === 'ROUTINE')); assert.ok(decoded.manifest.objects.some(o => o.type === 'EVENT'));
      const counter = (table: string) => decoded.sql.toString().split('\n').find(line => line.startsWith('INSERT INTO `' + table + '`'))!.match(/VALUES \(1,(\d+)\)/)![1];
      assert.equal(counter('backup_counter_a'), counter('backup_counter_b'), 'Both counters share one transaction snapshot');
      assert.equal((await call(`database-backups/${backupId}/verify`, {})).status, 200);
      await assert.rejects(() => format.unpackDatabase(bytes, randomBytes(32), key.keyId));
      const corrupted = Buffer.from(bytes); corrupted[Math.floor(corrupted.length / 2)] ^= 1;
      await assert.rejects(() => format.unpackDatabase(corrupted, key.key, key.keyId));
      await assert.rejects(() => format.unpackDatabase(Buffer.from('PK'), key.key, key.keyId));
      assert.equal((await readdir(context.directory)).filter(n => n.startsWith('.stage-')).length, 0);
      const recoveryContext = {...context, directory: join(directory, 'replacement-installation-backups')};
      await service.importDatabaseBackupArchive(join(context.directory, backupId + '.zip'), recoveryContext);
      assert.equal((await service.listDatabaseBackupJobs(recoveryContext))[0].id, backupId);
      assert.deepEqual(await service.downloadDatabaseBackup(backupId, recoveryContext), bytes);
      const sample = (await service.listDatabaseBackupJobs(context))[0];
      for (let i = 0; i < 25; i++) {
        const id = randomBytes(16).toString('hex');
        await writeFile(join(context.directory, '.jobs', id + '.json'), JSON.stringify({...sample, id, operation: 'verify'}));
      }
      const page = await call('database-backups?page=2&pageSize=10', undefined, 'GET'); assert.equal(page.status, 200); assert.equal(page.body.jobs.length, 10); assert.equal(page.body.page, 2);
      assert.equal((await call('database-backups?page=0', undefined, 'GET')).status, 400);
    });
    await t.test('separate empty target restoration validates exact finance, migrations, rows, objects and FK relations', async () => {
      assert.equal((await call(`database-backups/${backupId}/preflight`, {target: name, password})).status, 400);
      assert.equal((await call(`database-backups/${backupId}/preflight`, {target: restoredName, password: 'wrong'})).status, 403);
      assert.equal((await call(`database-backups/${backupId}/preflight`, {target: restoredName, password})).status, 200);
      const result = await call(`database-backups/${backupId}/restore`, {target: restoredName, password, confirmation: 'RESTORE INTO EMPTY DATABASE'});
      assert.equal(result.status, 200, JSON.stringify(result.body));
      targetDb = database.createDatabaseClient({...credentials, database: restoredName});
      const actor = await db('uts_users').first(); const {customerFinance} = await import('../src/services/customer-finance.service.js');
      assert.deepEqual(await customerFinance(targetDb, buyer.id, actor), await customerFinance(db, buyer.id, actor));
      for (const table of ['uts_receipts', 'uts_receipt_allocations', 'uts_receipt_deductions', 'uts_customer_finance_openings', 'uts_advances', 'uts_knex_migrations', 'backup_extra']) {
        if (!await db.schema.hasTable(table)) continue;
        assert.deepEqual(await targetDb(table).orderBy('id'), await db(table).orderBy('id'), table);
      }
      const [views]: any = await targetDb.raw('SELECT * FROM backup_view'); assert.equal(views[0].amount, '12345678901234567890123.45');
      assert.equal((await call(`database-backups/${backupId}/preflight`, {target: restoredName, password})).status, 400);
      assert.equal(await readFile(join(directory, 'uploads/not-backed-up.pdf'), 'utf8'), 'EXTERNAL_FILE_SECRET');
      assert.ok(!(await readdir(context.directory)).some(n => n === 'uploads'));
    });
    await t.test('employees cannot use backup/restore grants, reports, firms, downloads or alternate audit feeds', async () => {
      const email = 'employee@example.test'; const user = await call('users', {name: 'Restricted', email, password, role: 'employee', active: true, firms: [{firmId: firm.id, permissions: ['read', 'export']}], modules: {backup: ['view', 'create', 'edit'], restore: ['view', 'create'], reports: ['view'], audit: ['view'], 'customer-finance': ['view']}}); assert.equal(user.status, 201);
      const login = await fetch(base + 'auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({email, password})}); const ec = login.headers.get('set-cookie')!.split(';')[0];
      for (const [path, method, body] of [['', 'GET', undefined], ['/run', 'POST', {}], [`/${backupId}/verify`, 'POST', {}], [`/${backupId}/download`, 'GET', undefined], [`/${backupId}/preflight`, 'POST', {target: emptyName, password}], [`/${backupId}/restore`, 'POST', {target: emptyName, password, confirmation: 'RESTORE INTO EMPTY DATABASE'}]] as const) assert.equal((await call('database-backups' + path, body, method, ec)).status, 403, path);
      for (const path of ['audit', 'activity']) { const r = await call(path, undefined, 'GET', ec); assert.equal(r.status, 200); assert.ok(!JSON.stringify(r.body).includes('database-backup.')); }
      assert.equal((await call('database-backups', undefined, 'GET', '')).status, 401);
    });
    await t.test('standalone scheduled runner works with the web listener stopped and never migrates', async () => {
      await new Promise<void>(done => server.close(() => done())); server = undefined;
      const migrations = await db('uts_knex_migrations').orderBy('id');
      const cli = fileURLToPath(new URL('../src/cli/database-backup.ts', import.meta.url));
      const result = await promisify(execFile)(process.execPath, ['--import', 'tsx', cli, 'scheduled'], {cwd: fileURLToPath(new URL('..', import.meta.url)), env: process.env, windowsHide: true, timeout: 120000});
      assert.equal(JSON.parse(result.stdout).job.state, 'succeeded');
      assert.deepEqual(await db('uts_knex_migrations').orderBy('id'), migrations);
    });
    await t.test('scheduler Karachi boundary, catch-up idempotency, missed runs and retention last-good policy', async () => {
      assert.equal(service.backupSchedule(new Date('2026-12-27T20:59:59Z')).nextScheduledBackup, '2026-12-27T21:00:00.000Z');
      assert.equal(service.backupSchedule(new Date('2026-12-27T21:00:00Z')).nextScheduledBackup, '2026-12-28T21:00:00.000Z');
      const now = new Date('2026-12-27T22:00:00Z'); await service.runScheduledDatabaseBackup(context, now); assert.deepEqual(await service.runScheduledDatabaseBackup(context, now), {skipped: true});
      const jobs = await service.listDatabaseBackupJobs(context); assert.ok(jobs.some(j => j.state === 'missed'));
      const good = jobs.find(j => j.operation === 'backup' && j.state === 'succeeded')!;
      const old = {...good, id: 'a'.repeat(32), createdAt: '2026-01-01T21:00:00Z', slot: '2026-01-01T21:00:00Z'};
      assert.deepEqual(service.retentionCandidates([old, good], good, now).map(j => j.id), [old.id]);
      assert.deepEqual(service.retentionCandidates([old], {...good, state: 'failed'}, now), []);
      assert.deepEqual(service.retentionCandidates([good], good, new Date('2030-01-01')), []);
      const boundary = {...old, createdAt: new Date(now.getTime() - 180 * 86400000).toISOString()};
      assert.deepEqual(service.retentionCandidates([boundary], good, now), []);
      assert.equal(service.retentionCandidates([{...boundary, createdAt: new Date(Date.parse(boundary.createdAt) - 1).toISOString()}], good, now).length, 1);
      // Exercise the real deletion path only in the generated test directory.
      const stale = {...good, id: 'c'.repeat(32), createdAt: '2000-01-01T00:00:00Z', slot: '2000-01-01T00:00:00Z'};
      await writeFile(join(context.directory, stale.id + '.zip'), 'expired fixture');
      await writeFile(join(context.directory, '.jobs', stale.id + '.json'), JSON.stringify(stale));
      await service.createDatabaseBackup(context);
      assert.ok((await service.listDatabaseBackupJobs(context)).find(j => j.id === stale.id)?.deletedAt);
      assert.ok(!(await readdir(context.directory)).includes(stale.id + '.zip'));
      const {databaseBackupTaskXml} = await import('../src/services/database-backup-task.service.js'); const xml = databaseBackupTaskXml('C:/Node & Tools/node.exe', 'D:/App/runner.js', 'D:/App/server'); assert.ok(xml.includes('T02:00:00+05:00')); assert.ok(xml.includes('<StartWhenAvailable>true')); assert.ok(xml.includes('IgnoreNew')); assert.ok(xml.includes('Node &amp; Tools'));
      if (process.platform === 'win32') {
        const xmlFile = join(directory, 'task.xml'), checker = join(directory, 'validate-task.ps1');
        await writeFile(xmlFile, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')]));
        await writeFile(checker, "param([string]$TaskFile)\n$ErrorActionPreference='Stop'\n$s=New-Object -ComObject 'Schedule.Service'\n$s.Connect()\n$t=$s.NewTask(0)\n$t.XmlText=Get-Content -LiteralPath $TaskFile -Raw\n");
        await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', checker, xmlFile], {windowsHide: true});
      }
    });
    await t.test('overlap, dead-owner interruption, DB-down failure and corruption never publish or prune', async () => {
      const lock = join(context.directory, '.runner-lock'); await mkdir(lock); await writeFile(join(lock, 'owner.json'), JSON.stringify({pid: process.pid, host: hostname()}));
      await assert.rejects(() => service.createDatabaseBackup(context)); await rm(lock, {recursive: true});
      const fake = {...(await service.listDatabaseBackupJobs(context))[0], id: 'b'.repeat(32), state: 'running'};
      await writeFile(join(context.directory, '.jobs', fake.id + '.json'), JSON.stringify(fake));
      await mkdir(lock); await writeFile(join(lock, 'owner.json'), JSON.stringify({pid: 2147483647, host: hostname()}));
      await assert.rejects(() => service.createDatabaseBackup({...context, credentials: async () => ({...credentials, port: 1})}));
      const archivesBefore = (await readdir(context.directory)).filter(n => n.endsWith('.zip')).sort();
      await assert.rejects(() => service.createDatabaseBackup({...context, availableBytes: async () => 0}));
      assert.deepEqual((await readdir(context.directory)).filter(n => n.endsWith('.zip')).sort(), archivesBefore, 'Insufficient space never prunes or publishes');
      assert.equal((await service.listDatabaseBackupJobs(context)).find(j => j.id === fake.id)?.state, 'failed');
      assert.ok((await service.listDatabaseBackupJobs(context)).some(j => j.operation === 'backup' && j.state === 'succeeded'));
      const bytes = await readFile(join(context.directory, backupId + '.zip')); await writeFile(join(context.directory, backupId + '.zip'), 'partial');
      await assert.rejects(() => service.downloadDatabaseBackup(backupId)); await assert.rejects(() => service.restoreDatabaseBackup(backupId, emptyName));
      assert.equal((await service.listDatabaseBackupJobs(context)).find(j => j.id === backupId)?.verificationState, 'failed');
      await writeFile(join(context.directory, backupId + '.zip'), bytes);
      const empty = await mysql.createConnection({...credentials, database: emptyName});
      try { const [rows]: any = await empty.query('SHOW TABLES'); assert.equal(rows.length, 0); } finally { await empty.end(); }
    });
    await t.test('failed import leaves only an isolated target, retry rejects partial target and source finance is unchanged', async () => {
      const key = await keys.loadDatabaseBackupKey(), original = await format.unpackDatabase(await service.downloadDatabaseBackup(backupId), key.key, key.keyId);
      const sql = Buffer.concat([original.sql, Buffer.from("\nSIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Interrupted restore probe';\n")]);
      const id = 'd'.repeat(32), manifest = {...original.manifest, id, sqlBytes: sql.length, sqlSha256: format.backupHash(sql), ...format.sqlProof(sql, Object.keys(original.manifest.tables))};
      const bytes = await format.packDatabase(sql, manifest, key.key, key.keyId);
      const job = {...(await service.listDatabaseBackupJobs(context)).find(j => j.operation === 'backup' && j.state === 'succeeded')!, id, checksum: format.backupHash(bytes), bytes: bytes.length};
      await writeFile(join(context.directory, id + '.zip'), bytes); await writeFile(join(context.directory, '.jobs', id + '.json'), JSON.stringify(job));
      const rowsBefore = await db('uts_receipt_allocations').orderBy('id');
      await assert.rejects(() => service.restoreDatabaseBackup(id, emptyName, context));
      await assert.rejects(() => service.restoreDatabaseBackup(backupId, emptyName, context));
      assert.deepEqual(await db('uts_receipt_allocations').orderBy('id'), rowsBefore);
      assert.ok((await service.listDatabaseBackupJobs(context)).some(j => j.operation === 'restore' && j.state === 'failed'));
    });
  } finally {
    if (server) await new Promise<void>(done => server.close(() => done())); await targetDb?.destroy(); await close?.();
    for (const dbName of [restoredName, emptyName, name]) await admin.query('DROP DATABASE IF EXISTS `' + dbName + '`');
    await admin.end(); await rm(directory, {recursive: true, force: true});
  }
});
