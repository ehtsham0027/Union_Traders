import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

test('authorization boundaries across roles, firms, documents and revoked sessions', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'uts-authorization-'));
  const databaseName = `uts_authz_test_${randomBytes(6).toString('hex')}`;
  const credentials = {
    host: process.env.AUTH_TEST_MYSQL_HOST || 'localhost',
    port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306),
    user: process.env.AUTH_TEST_MYSQL_USER || 'root',
    password: process.env.AUTH_TEST_MYSQL_PASSWORD || '', database: databaseName,
  };
  process.env.NODE_ENV = 'test';
  process.env.PRIVATE_DATA_DIR = directory;
  process.env.PUBLIC_WEB_ROOT = '';
  process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString('hex');
  process.env.INSTALLATION_SECRET = randomBytes(32).toString('hex');
  const connection = await mysql.createConnection({ ...credentials, database: undefined });
  let server: import('node:http').Server | undefined;
  let closeDatabase: (() => Promise<void>) | undefined;
  try {
    await connection.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
    const database = await import('../src/database/knex.js');
    closeDatabase = database.closeDatabase;
    await (await import('../src/services/installation.service.js')).installApplication(credentials);
    const db = await database.getDatabase();
    const { app } = await import('../src/app.js');
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', resolve));
    const address = server.address(); assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api/v1/`;
    const request = async (path: string, cookie = '', method = 'GET', body?: unknown, headers = {}) => {
      const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      let data: any; try { data = JSON.parse(text); } catch { data = text; }
      return { status: response.status, body: data, cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
    };
    const initial = await request('auth/setup', '', 'POST', { name: 'Admin', email: 'admin@example.test', password: 'Admin-test-password-123' }, { 'X-Installation-Key': process.env.INSTALLATION_SECRET! });
    assert.equal(initial.status, 201);
    const adminCookie = initial.cookie;
    const business = (path: string, cookie = adminCookie, method = 'GET', body?: unknown) => request('business/' + path, cookie, method, body);
    const firmA = (await business('records/firms', adminCookie, 'POST', { name: 'Firm A' })).body.record;
    const firmB = (await business('records/firms', adminCookie, 'POST', { name: 'Firm B' })).body.record;
    assert.ok(firmA?.id && firmB?.id);
    await business('records/customers', adminCookie, 'POST', { name: 'Shared buyer' });
    await business('records/products', adminCookie, 'POST', { name: 'Shared product', prices: { [firmA.id]: 100, [firmB.id]: 500 } });
    const payload = (firm: any) => ({ clientRequestId:randomUUID(), customer: 'Shared buyer', firm: firm.name, firmId: firm.id, date: '2026-12-13', items: [{ description: 'Shared product', quantity: '1', price: '100.00', tax: '0.00' }] });
    const billA = (await business('records/bills', adminCookie, 'POST', payload(firmA))).body.record;
    const billB = (await business('records/bills', adminCookie, 'POST', payload(firmB))).body.record;
    assert.ok(billA?.id && billB?.id);
    const createUser = async (name: string, permissions: string[], firmId?: string) => {
      const details = { name, email: `${name}@example.test`, role: 'employee', active: true, firms: firmId ? [{ firmId, permissions }] : [] };
      assert.equal((await business('users', adminCookie, 'POST', { ...details, password: 'Employee-test-password-123' })).status, 201);
      const login = await request('auth/login', '', 'POST', { email: details.email, password: 'Employee-test-password-123' });
      assert.equal(login.status, 200);
      const user = await db('uts_users').where({ email: details.email }).first();
      return { ...details, id: user.id, cookie: login.cookie };
    };
    const reader = await createUser('reader', ['read'], firmA.id);
    const operator = await createUser('operator', ['read', 'create', 'edit', 'delete', 'restore', 'print', 'export', 'ocr'], firmA.id);
    const unassigned = await createUser('unassigned', []);
    const upload = async (firmId: string) => {
      const response = await fetch(base + 'business/editor/upload', {
        method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/pdf', 'X-File-Name': 'source.pdf', 'X-Firm-Id': firmId },
        body: `%PDF-1.7 authorization fixture ${firmId}`,
      });
      assert.equal(response.status, 200);
      const source=await response.json();
      const owner=firmId===firmA.id?firmA:firmB;
      const saved=await business('records/quotations',adminCookie,'POST',{...payload(owner),sourceExtractionId:source.id,po:`AUTH-${firmId}`});
      assert.equal(saved.status,201,JSON.stringify(saved.body));
      return source;
    };
    const sourceA = await upload(firmA.id), sourceB = await upload(firmB.id);

    await t.test('all business route families require a valid session', async () => {
      for (const path of ['workspace', 'records', 'users', 'activity', `settings/${firmA.id}`, `records/${billA.id}`, `records/${billA.id}/versions`, `transactions/${billA.transactionId}`, `editor/sources/${sourceA.id}`, 'purchase-orders/extractions', 'ocr/status', `documents/pdf?ids=${billA.id}`, `purchase-orders/${sourceA.id}/file`, 'export?kind=bills']) {
        assert.equal((await business(path, '')).status, 401, path);
      }
      assert.equal((await business('workspace', 'uts_session=' + randomBytes(32).toString('hex'))).status, 401);
      assert.equal((await business('workspace', 'uts_session=malformed')).status, 401);
    });
    await t.test('employees cannot administer users, settings, directories or permanent deletion', async () => {
      for (const [path, method, body] of [
        ['users', 'GET', undefined], ['users', 'POST', { role: 'super_admin' }],
        [`users/${reader.id}`, 'PUT', { ...reader, role: 'super_admin' }],
        [`settings/${firmA.id}`, 'PUT', {}], ['records/firms', 'POST', { name: 'Unauthorized firm' }],
        ['records/customers', 'POST', { name: 'Unauthorized customer' }], [`records/${firmA.id}`, 'PATCH', { name: 'Renamed' }],
        [`records/${billA.id}/permanent`, 'DELETE', undefined],
      ] as const) assert.equal((await business(path, reader.cookie, method, body)).status, 403, path);
      assert.equal((await request('auth/profile', reader.cookie, 'PATCH', { name: reader.name, email: reader.email, role: 'super_admin' })).status, 200);
      assert.equal((await request('auth/me', reader.cookie)).body.profile.role, 'employee');
    });
    await t.test('read access cannot mutate transactions or run OCR', async () => {
      for (const [path, method, body] of [
        ['records/bills', 'POST', payload(firmA)], ['records/quotations', 'POST', payload(firmA)],
        [`records/${billA.id}`, 'PATCH', payload(firmA)], [`records/${billA.id}`, 'DELETE', undefined],
        [`records/${billA.id}/restore`, 'POST', {}], [`records/${billA.id}/presentation`, 'PATCH', { remarks: 'Changed' }],
        [`purchase-orders/${sourceA.id}/retry`, 'POST', {}],
      ] as const) assert.equal((await business(path, reader.cookie, method, body)).status, 403, path);
    });
    await t.test('firm access applies to direct IDs, lists, histories, sources and PDFs', async () => {
      assert.equal((await business(`records/${billA.id}`, reader.cookie)).status, 200);
      for (const path of [`records/${billB.id}`, `records/${billB.id}/versions`, `transactions/${billB.transactionId}`, `settings/${firmB.id}`, `records?firmId=${firmB.id}`, `editor/sources/${sourceB.id}`, `purchase-orders/${sourceB.id}/file`, `purchase-orders/extractions?firmId=${firmB.id}`, `documents/pdf?ids=${billB.id}&inline=true`, `export?kind=bills&firmId=${firmB.id}`]) {
        assert.equal((await business(path, reader.cookie)).status, 403, path);
      }
      const records = (await business('records?kind=bills', reader.cookie)).body.records;
      assert.ok(records.some((row: any) => row.id === billA.id));
      assert.ok(records.every((row: any) => row.firmId === firmA.id));
      const workspace = (await business('workspace?summary=true', reader.cookie)).body;
      assert.ok(workspace.metrics.every((row: any) => row.firmId === firmA.id));
      assert.ok(!workspace.records.some((row: any) => row.id === firmB.id));
      assert.equal((await business(`records/bills`, operator.cookie, 'POST', payload(firmB))).status, 403);
    });
    await t.test('no readable firm means no shared directory data in workspace', async () => {
      assert.deepEqual((await business('workspace', unassigned.cookie)).body.records, []);
      assert.deepEqual((await business('records', unassigned.cookie)).body.records, []);
      assert.equal((await business('workspace?summary=true', unassigned.cookie)).status,403);
    });
    await t.test('original PDFs and editor-generated PDFs honor print/export permissions', async () => {
      for (const path of [`purchase-orders/${sourceA.id}/file`, `purchase-orders/${sourceA.id}/file?inline=true`, `documents/pdf?ids=${billA.id}`, `documents/pdf?ids=${billA.id}&inline=true`, `export?kind=bills&firmId=${firmA.id}`]) {
        assert.equal((await business(path, reader.cookie)).status, 403, path);
        assert.equal((await business(path, operator.cookie)).status, 200, path);
      }
      assert.equal((await business('editor/preview?kind=bills', reader.cookie, 'POST', payload(firmA))).status, 403);
      assert.equal((await business('editor/preview?kind=bills', operator.cookie, 'POST', payload(firmA))).status, 200);
    });
    await t.test('print and export grants remain independent', async () => {
      const printer = await createUser('printer', ['read', 'print'], firmA.id);
      const exporter = await createUser('exporter', ['read', 'export'], firmA.id);
      for (const path of [`purchase-orders/${sourceA.id}/file`, `documents/pdf?ids=${billA.id}`]) {
        assert.equal((await business(path, printer.cookie)).status, 403, path);
        assert.equal((await business(path, exporter.cookie)).status, 200, path);
        assert.equal((await business(path + (path.includes('?') ? '&' : '?') + 'inline=true', printer.cookie)).status, 200, path);
        assert.equal((await business(path + (path.includes('?') ? '&' : '?') + 'inline=true', exporter.cookie)).status, 403, path);
      }
      assert.equal((await business('editor/preview?kind=bills', printer.cookie, 'POST', payload(firmA))).status, 200);
      assert.equal((await business('editor/preview?kind=bills', exporter.cookie, 'POST', payload(firmA))).status, 403);
    });
    await t.test('quotation retries recheck permissions after assignments are revoked', async () => {
      const quotePayload = { ...payload(firmA), clientRequestId: 'authorization-quote-retry-0001' };
      assert.equal((await business('records/quotations', operator.cookie, 'POST', quotePayload)).status, 201);
      assert.equal((await business(`users/${operator.id}`, adminCookie, 'PUT', { ...operator, firms: [] })).status, 200);
      assert.equal((await business('workspace', operator.cookie)).status, 401, 'assignment changes revoke existing sessions');
      const login = await request('auth/login', '', 'POST', { email: operator.email, password: 'Employee-test-password-123' });
      assert.equal(login.status, 200);
      assert.equal((await business('records/quotations', login.cookie, 'POST', quotePayload)).status, 403);
    });
    await t.test('disabled users, expired sessions and tampered sessions are rejected', async () => {
      await db('uts_users').where({ id: reader.id }).update({ active: false });
      assert.equal((await business('workspace', reader.cookie)).status, 401);
      assert.equal((await request('auth/login', '', 'POST', { email: reader.email, password: 'Employee-test-password-123' })).status, 401);
      const token = unassigned.cookie.slice('uts_session='.length);
      await db('uts_sessions').where({ token_hash: createHash('sha256').update(token).digest('hex') }).update({ expires_at: new Date(Date.now() - 1000) });
      assert.equal((await business('workspace', unassigned.cookie)).status, 401);
    });
    await t.test('the final administrator and browser origin checks are protected', async () => {
      assert.equal((await business('users/1', adminCookie, 'PUT', { name: 'Admin', email: 'admin@example.test', active: false, role: 'employee', firms: [] })).status, 400);
      assert.equal((await request('auth/logout', adminCookie, 'POST', {}, { Origin: 'https://untrusted.example.test' })).status, 403);
      assert.equal((await request('auth/me', adminCookie)).status, 200);
      assert.equal((await request('installation/test-connection', '', 'POST', {})).status, 401);
    });
    await t.test('repeated failed logins are rate limited', async () => {
      let throttled = false;
      for (let attempt = 0; attempt < 21; attempt++) {
        const result = await request('auth/login', '', 'POST', { email: 'unknown@example.test', password: 'incorrect-password' });
        if (result.status === 429) { throttled = true; break; }
        assert.equal(result.status, 401);
      }
      assert.equal(throttled, true);
    });
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    if (closeDatabase) await closeDatabase();
    // Only this generated, isolated test database and temporary directory are removed.
    await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
    await connection.end();
    await rm(directory, { recursive: true, force: true });
  }
});
