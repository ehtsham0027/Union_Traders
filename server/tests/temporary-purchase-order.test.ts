import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

test('OCR stays temporary until a document saves; attached PDFs, product filters and rollback remain correct', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'uts-temporary-po-'));
  const databaseName = `uts_temporary_po_${randomBytes(6).toString('hex')}`;
  const mock = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ document: { type: 'purchase_order', metadata: { po_number: 'PO-TEST', po_date: '2026-12-25' }, rows: [{ item: 'Steel Bolt', quantity: '2', price: '100', tax: '0' }] } }));
  });
  await new Promise<void>(done => mock.listen(0, '127.0.0.1', done));
  const address = mock.address(); assert.ok(address && typeof address !== 'string');
  Object.assign(process.env, { NODE_ENV: 'test', PRIVATE_DATA_DIR: directory, PUBLIC_WEB_ROOT: '', APP_ENCRYPTION_KEY: randomBytes(32).toString('hex'), INSTALLATION_SECRET: randomBytes(32).toString('hex'), OCR_MODE: 'external', OCR_URL: `http://127.0.0.1:${address.port}`, OCR_API_TOKEN: randomBytes(32).toString('hex') });
  const credentials = { host: process.env.AUTH_TEST_MYSQL_HOST || 'localhost', port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306), user: process.env.AUTH_TEST_MYSQL_USER || 'root', password: process.env.AUTH_TEST_MYSQL_PASSWORD || '', database: databaseName };
  const admin = await mysql.createConnection({ ...credentials, database: undefined });
  let server: import('node:http').Server | undefined;
  let closeDatabase: (() => Promise<void>) | undefined;
  try {
    await admin.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
    const database = await import('../src/database/knex.js'); closeDatabase = database.closeDatabase;
    await (await import('../src/services/installation.service.js')).installApplication(credentials);
    const { app } = await import('../src/app.js');
    server = app.listen(0, '127.0.0.1'); await new Promise<void>(done => server!.once('listening', done));
    const httpAddress = server.address(); assert.ok(httpAddress && typeof httpAddress !== 'string');
    const base = `http://127.0.0.1:${httpAddress.port}/api/v1/`;
    const setup = await fetch(base + 'auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Installation-Key': process.env.INSTALLATION_SECRET! }, body: JSON.stringify({ name: 'Test Admin', email: 'admin@example.test', password: 'Test-password-123' }) });
    assert.equal(setup.status, 201); const cookie = setup.headers.get('set-cookie')!.split(';')[0];
    const request = async (path: string, body?: unknown, method = 'POST') => {
      const response = await fetch(base + 'business/' + path, { method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    };
    const db = await database.getDatabase();
    const firm = (await request('records/firms', { name: 'First firm' })).body.record;
    const upload = async (content: string) => {
      const response = await fetch(base + 'business/editor/upload', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/pdf', 'X-File-Name': 'test.pdf', 'X-Firm-Id': firm.id }, body: content });
      assert.equal(response.status, 200); return response.json();
    };
    const pdf = '%PDF-1.7\nTemporary PO fixture';
    const source = await upload(pdf);
    assert.equal(source.temporary, true);
    assert.equal((await db('uts_ocr_extractions')).length, 0);
    assert.equal((await db('uts_business_records').where({ kind: 'purchase-orders' })).length, 0);
    assert.equal((await readdir(directory)).includes('uploads'), false);
    assert.equal((await request(`purchase-orders/${source.id}/retry`)).status, 200);
    const review = { firm: firm.name, customer: 'Buyer', po: 'PO-TEST', date: '2026-12-25', items: [{ description: 'Steel Bolt', quantity: '2', price: '100', tax: '0' }] };
    assert.equal((await request(`purchase-orders/${source.id}/review`, review, 'PATCH')).body.temporary, true);
    assert.deepEqual((await request(`editor/sources/${source.id}`, undefined, 'GET')).body.source.review, review);
    assert.equal((await db('uts_ocr_extractions')).length, 0, 'OCR processing does not persist a source');
    const temporaryFile = await fetch(base + `business/purchase-orders/${source.id}/file?inline=true`, { headers: { Cookie: cookie } });
    assert.equal(temporaryFile.status, 200); assert.equal(await temporaryFile.text(), pdf);
    const details = { firm: firm.name, firmId: firm.id, customer: 'Buyer', date: '2026-12-25', po: 'PO-TEST', poDate: '2026-12-25', sourceExtractionId: source.id, clientRequestId: randomUUID(), items: [{ description: 'Steel Bolt', quantity: '2', price: '100', tax: '0' }] };
    const saved = await request('records/bills', details);
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.equal((await db('uts_ocr_extractions')).length, 1);
    const retained = await db('uts_ocr_extractions').where({ id: source.id }).first();
    assert.equal(retained.bill_id, saved.body.record.id);
    assert.equal(await readFile(resolve(directory, retained.file_path), 'utf8'), pdf);
    assert.equal((await request('records/bills', details)).body.record.id, saved.body.record.id, 'save retry stays idempotent');
    const productId = saved.body.record.items[0].itemId;
    const listed = await request(`records?kind=bills&transaction=true&productId=${productId}`, undefined, 'GET');
    assert.equal(listed.body.total, 1);
    assert.ok(listed.body.records[0].documents.some((doc: { kind: string; id: string }) => doc.kind === 'purchase-orders' && doc.id === source.id));
    assert.equal((await request('records?kind=bills&transaction=true&productId=missing', undefined, 'GET')).body.total, 0);
    const second = await upload('%PDF-1.7\nQuotation source');
    const quotation = await request('records/quotations', { ...details, sourceExtractionId: second.id, clientRequestId: randomUUID(), po: 'PO-QUOTE' });
    assert.equal(quotation.status, 201, JSON.stringify(quotation.body));
    assert.equal((await db('uts_ocr_extractions').where({ id: second.id })).length, 1, 'a saved quotation retains its original PDF');
    const converted = await request(`quotations/${quotation.body.record.id}/convert`, { ...details, sourceExtractionId: second.id, clientRequestId: randomUUID(), po: 'PO-QUOTE' });
    assert.equal(converted.status, 201, JSON.stringify(converted.body));
    assert.equal((await db('uts_ocr_extractions').where({ id: second.id }).first()).bill_id, converted.body.record.id);
    const { temporaryPurchaseOrder } = await import('../src/services/temporary-purchase-order.service.js');
    const actor = await db('uts_users').where({ role: 'super_admin' }).first();
    const rollbackSource = await upload('%PDF-1.7\nRollback source');
    const beforeFiles = await readdir(join(directory, 'uploads'));
    const { createTransaction } = await import('../src/services/transaction.service.js');
    await assert.rejects(db.transaction(async trx => {
      await createTransaction(trx, { ...details, sourceExtractionId: rollbackSource.id, clientRequestId: randomUUID(), po: 'PO-ROLLBACK' }, actor);
      throw new Error('Force rollback');
    }), /Force rollback/);
    assert.equal((await db('uts_ocr_extractions').where({ id: rollbackSource.id })).length, 0);
    const pending = await temporaryPurchaseOrder(db, rollbackSource.id, actor); assert.ok(pending); assert.equal(pending.retaining, false);
    // File rollback cleanup is asynchronous, so allow its unlink to finish.
    for (let attempt = 0; attempt < 30 && (await readdir(join(directory, 'uploads'))).length !== beforeFiles.length; attempt++) await new Promise(done => setTimeout(done, 10));
    assert.deepEqual((await readdir(join(directory, 'uploads'))).sort(), beforeFiles.sort());
    assert.equal((await request('records/bills', { ...details, sourceExtractionId: rollbackSource.id, clientRequestId: randomUUID(), po: 'PO-ROLLBACK' })).status, 201, 'failed save can be retried with the temporary source');
    const discarded = await upload('%PDF-1.7\nDiscard source');
    assert.equal((await request(`editor/sources/${discarded.id}`, undefined, 'DELETE')).status, 200);
    assert.equal((await request(`editor/sources/${discarded.id}`, undefined, 'GET')).status, 404);
    const expired = await upload('%PDF-1.7\nExpiry source');
    const expiring = await temporaryPurchaseOrder(db, expired.id, actor); assert.ok(expiring); expiring.expiresAt = 0;
    assert.equal(await temporaryPurchaseOrder(db, expired.id, actor), null);
    assert.equal((await db('uts_ocr_extractions').where({ id: expired.id })).length, 0);
    const restricted = await upload('%PDF-1.7\nPrivate source');
    await assert.rejects(temporaryPurchaseOrder(db, restricted.id, { ...actor, id: 999, role: 'employee' }), /not found/);
  } finally {
    await new Promise<void>(done => server ? server.close(() => done()) : done());
    await closeDatabase?.();
    await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``); await admin.end();
    await new Promise<void>(done => mock.close(() => done()));
    await rm(directory, { recursive: true, force: true });
  }
});
