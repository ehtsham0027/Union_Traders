import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import mysql from 'mysql2/promise';
import { PDFDocument } from '@cantoo/pdf-lib';

// Explicit native-runtime/API test: generated local DB only; no application bootstrap.
test('stdio OCR real API: authorization, temporary review, retained source, audit and financial preservation', { timeout: 240000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'uts-ipc-api-'));
  const databaseName = `uts_ipc_api_${randomBytes(6).toString('hex')}`;
  Object.assign(process.env, { NODE_ENV: 'test', PRIVATE_DATA_DIR: directory, PUBLIC_WEB_ROOT: '',
    APP_ENCRYPTION_KEY: randomBytes(32).toString('hex'), INSTALLATION_SECRET: randomBytes(32).toString('hex'),
    OCR_MODE: 'local', OCR_LOCAL_TRANSPORT: 'stdio', OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1', OMP_THREAD_LIMIT: '1' });
  const credentials = { host: process.env.AUTH_TEST_MYSQL_HOST || 'localhost', port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306),
    user: process.env.AUTH_TEST_MYSQL_USER || 'root', password: process.env.AUTH_TEST_MYSQL_PASSWORD || '', database: databaseName };
  const connection = await mysql.createConnection({ ...credentials, database: undefined });
  let server: import('node:http').Server | undefined, closeDatabase: (() => Promise<void>) | undefined;
  const { startLocalOcr, stopLocalOcr, ocrAvailable } = await import('../src/services/local-ocr.service.js');
  try {
    await connection.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
    const database = await import('../src/database/knex.js'); closeDatabase = database.closeDatabase;
    await (await import('../src/services/installation.service.js')).installApplication(credentials);
    const { app } = await import('../src/app.js');
    server = app.listen(0, '127.0.0.1'); await new Promise<void>(done => server!.once('listening', done));
    const address = server.address(); assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api/v1/`;
    const setup = await fetch(base + 'auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Installation-Key': process.env.INSTALLATION_SECRET! },
      body: JSON.stringify({ name: 'IPC Test Admin', email: 'ipc-admin@example.test', password: 'Test-password-123' }) });
    assert.equal(setup.status, 201); const cookie = setup.headers.get('set-cookie')!.split(';')[0];
    const request = async (path: string, body?: unknown, actor = cookie, method = 'POST') => {
      const response = await fetch(base + 'business/' + path, { method, headers: { Cookie: actor, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    };
    const firm = (await request('records/firms', { name: 'IPC Firm' })).body.record;
    const other = (await request('records/firms', { name: 'Denied IPC Firm' })).body.record;
    const employee = async (name: string, permissions: string[], modules: object) => {
      const result = await request('users', { name, email: `${name}@example.test`, password: 'Employee-test-123', role: 'employee', active: true,
        firms: [{ firmId: firm.id, permissions }], modules });
      assert.equal(result.status, 201, JSON.stringify(result.body));
      const login = await fetch(base + 'auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `${name}@example.test`, password: 'Employee-test-123' }) });
      assert.equal(login.status, 200); return login.headers.get('set-cookie')!.split(';')[0];
    };
    const operator = await employee('ipc-operator', ['read', 'ocr'], { 'purchase-orders': ['view', 'create'] });
    const reader = await employee('ipc-reader', ['read'], { 'purchase-orders': ['view', 'create'] });
    const noModule = await employee('ipc-no-module', ['read', 'ocr'], { transactions: ['view'] });
    const pdf = await readFile(fileURLToPath(new URL('../../BuildTrack_OCR_V2_4_FINAL/test_samples/Purchase Order (35).pdf', import.meta.url)));
    const upload = async (actor: string, firmId = firm.id) => {
      const response = await fetch(base + 'business/purchase-orders/extract', { method: 'POST',
        headers: { Cookie: actor, 'Content-Type': 'application/pdf', 'X-File-Name': 'sample.pdf', 'X-Firm-Id': firmId }, body: new Uint8Array(pdf) });
      return { status: response.status, body: await response.json() };
    };
    assert.equal((await upload('')).status, 401);
    assert.equal((await upload(reader)).status, 403);
    assert.equal((await upload(noModule)).status, 403);
    assert.equal((await upload(operator, other.id)).status, 403);
    startLocalOcr();
    const deadline = Date.now() + 35000;
    while (!ocrAvailable() && Date.now() < deadline) await delay(100);
    assert.ok(ocrAvailable());
    const source = await upload(operator); assert.equal(source.status, 200, JSON.stringify(source.body));
    assert.equal(source.body.temporary, true); assert.equal(source.body.state, 'Review Required');
    assert.equal(source.body.result.manual_review_required, true); assert.equal(source.body.result.auto_post_allowed, false);
    const db = await database.getDatabase();
    assert.equal((await db('uts_ocr_extractions')).length, 0);
    assert.equal((await db('uts_business_records').whereIn('kind', ['bills', 'invoices', 'delivery-challans', 'purchase-orders'])).length, 0);
    assert.equal((await request(`purchase-orders/${source.body.id}/retry`, undefined, reader)).status, 404, 'another employee cannot identify or retry the temporary source');
    const details = { firm: firm.name, firmId: firm.id, customer: 'IPC Buyer', date: '2026-12-27', po: 'IPC-REVIEWED', poDate: '2026-12-27',
      sourceExtractionId: source.body.id, clientRequestId: randomUUID(), items: [{ description: 'IPC Work', quantity: '2', price: '100.01', tax: '5.00' }] };
    const saved = await request('records/bills', details); assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.equal(saved.body.record.amount, '205.02');
    const retained = await db('uts_ocr_extractions').where({ id: source.body.id }).first();
    assert.equal(retained.bill_id, saved.body.record.id); assert.deepEqual(await readFile(resolve(directory, retained.file_path)), pdf);
    assert.equal((await db('uts_audit_events').where({ event_type: 'ocr.retained_on_document_save', entity_id: source.body.id })).length, 1);
    assert.equal((await request('records/bills', details)).body.record.id, saved.body.record.id);
    assert.equal((await db('uts_audit_events').where({ event_type: 'ocr.retained_on_document_save', entity_id: source.body.id })).length, 1);

    const { extractPurchaseOrder, OcrError } = await import('../src/services/ocr.service.js');
    const encrypted = await PDFDocument.create(); encrypted.addPage(); encrypted.encrypt({ userPassword: 'synthetic-test-password', ownerPassword: 'synthetic-owner-password' });
    await assert.rejects(extractPurchaseOrder(Buffer.from(await encrypted.save()), 'encrypted.pdf'), (e: unknown) => e instanceof OcrError && e.status === 422);
    const tooMany = await PDFDocument.create(); for (let i = 0; i < 31; i++) tooMany.addPage();
    await assert.rejects(extractPurchaseOrder(Buffer.from(await tooMany.save()), '31-pages.pdf'), (e: unknown) => e instanceof OcrError && e.status === 422);
  } finally {
    await stopLocalOcr();
    await new Promise<void>(done => server ? server.close(() => done()) : done());
    await closeDatabase?.();
    await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``); await connection.end();
    await rm(directory, { recursive: true, force: true });
  }
});
