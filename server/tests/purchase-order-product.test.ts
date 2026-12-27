import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import knex from 'knex';
import { purchaseOrderContainsProduct } from '../src/services/purchase-order-product.service.js';
import { queryExtractions } from '../src/services/ocr-query.service.js';

const product = { id: 'P1', name: 'Steel Bolt' };
const ocr = (description: string) => JSON.stringify({ document: { type: 'purchase_order', rows: [{ item: description, quantity: '', price: '' }] } });

test('PO product matching respects IDs, review corrections and exact normalized OCR names', () => {
  assert.equal(purchaseOrderContainsProduct({ result: ocr('  STEEL   bolt ') }, product), true);
  assert.equal(purchaseOrderContainsProduct({ result: ocr('Steel Bolt M12') }, product), false);
  assert.equal(purchaseOrderContainsProduct({ result: ocr('Steel Bolt'), review_data: JSON.stringify({ items: [] }) }, product), false);
  assert.equal(purchaseOrderContainsProduct({ result: ocr('Steel Bolt'), review_data: JSON.stringify({ items: [{ description: 'Old name', itemId: 'P1' }] }) }, product), true);
  assert.equal(purchaseOrderContainsProduct({ result: ocr('Steel Bolt'), review_data: JSON.stringify({ items: [{ description: 'Steel Bolt', itemId: 'P2' }] }) }, product), false);
  assert.equal(purchaseOrderContainsProduct({ result: ocr('Steel Bolt'), bill_id: 'B1', purchase_order_data: JSON.stringify({ items: [{ itemId: 'P1', description: 'Original name' }] }), review_data: JSON.stringify({ items: [] }) }, product), true);
  const pages = JSON.stringify({ pages: [{ type: 'purchase_order', rows: [{ item: 'Different item' }] }, { type: 'purchase_order', rows: [{ item: 'Steel Bolt' }] }] });
  assert.equal(purchaseOrderContainsProduct({ result: pages }, product), true);
});

test('PO product filter combines scope, pagination, review state and existing filters', async () => {
  const name = `uts_po_filter_${randomBytes(6).toString('hex')}`;
  const connection = {
    host: process.env.AUTH_TEST_MYSQL_HOST || 'localhost',
    port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306),
    user: process.env.AUTH_TEST_MYSQL_USER || 'root',
    password: process.env.AUTH_TEST_MYSQL_PASSWORD || '',
  };
  const adminDb = knex({ client: 'mysql2', connection });
  let db: ReturnType<typeof knex> | undefined;
  try {
    await adminDb.raw('CREATE DATABASE ??', [name]);
    db = knex({ client: 'mysql2', connection: { ...connection, database: name }, pool: { min: 0, max: 2 } });
    await db.schema.createTable('uts_business_records', t => { t.string('id').primary(); t.string('kind'); t.text('data'); t.timestamp('deleted_at').nullable(); });
    await db.schema.createTable('uts_firms', t => { t.string('id').primary(); t.string('name'); });
    await db.schema.createTable('uts_user_firms', t => { t.integer('user_id'); t.string('firm_id'); t.text('permissions'); });
    await db.schema.createTable('uts_ocr_extractions', t => {
      t.string('id').primary(); t.string('firm_id').nullable(); t.string('po_record_id').nullable(); t.string('bill_id').nullable();
      t.string('file_name'); t.string('po_number'); t.date('po_date'); t.string('customer'); t.decimal('estimated_total', 20, 2);
      t.string('state'); t.string('error_message').nullable(); t.timestamp('created_at'); t.integer('created_by'); t.text('result'); t.text('review_data').nullable();
    });
    await db('uts_business_records').insert([
      { id: 'P1', kind: 'products', data: JSON.stringify({ name: 'Steel Bolt', firmIds: [] }) },
      { id: 'P2', kind: 'products', data: JSON.stringify({ name: 'Other item', firmIds: ['F2'] }) },
      { id: 'PO1', kind: 'purchase-orders', data: JSON.stringify({ items: [{ itemId: 'P1', description: 'Renamed item' }] }) },
    ]);
    await db('uts_firms').insert([{ id: 'F1', name: 'First firm' }, { id: 'F2', name: 'Second firm' }]);
    await db('uts_user_firms').insert({ user_id: 2, firm_id: 'F1', permissions: JSON.stringify(['read']) });
    const fixture = (id: string, extra = {}) => ({ id, firm_id: 'F1', file_name: `${id}.pdf`, po_number: id, po_date: '2026-12-25', customer: 'Buyer', estimated_total: '0.00', state: 'Review Required', created_at: '2026-12-25 10:00:00', created_by: 1, result: ocr('Steel Bolt'), ...extra });
    // Cross the candidate batch boundary and ensure totals are computed before pagination.
    await db('uts_ocr_extractions').insert(Array.from({ length: 205 }, (_, i) => fixture(`OCR-${String(i).padStart(3, '0')}`)));
    await db('uts_ocr_extractions').insert([
      fixture('CONVERTED', { state: 'Converted', bill_id: 'B1', po_record_id: 'PO1', result: ocr('Old name') }),
      fixture('OTHER-FIRM', { firm_id: 'F2' }),
      fixture('OWN-UPLOAD', { firm_id: null, created_by: 2 }),
      fixture('OTHER-UPLOAD', { firm_id: null, created_by: 3 }),
      fixture('REVIEW-REMOVED', { review_data: JSON.stringify({ items: [] }) }),
      fixture('WRONG-ID', { review_data: JSON.stringify({ items: [{ itemId: 'P2', description: 'Steel Bolt' }] }) }),
      fixture('PARTIAL-NAME', { result: ocr('Steel Bolt M12') }),
    ]);
    const employee = { id: 2, role: 'employee', active: true, name: 'Employee', email: 'employee@example.test' };
    const admin = { ...employee, id: 1, role: 'super_admin' };
    const filtered = await queryExtractions(db, employee, { productId: 'P1', pageSize: 100, sort: 'po', direction: 'asc' });
    assert.equal(filtered.total, 207);
    assert.equal(filtered.extractions.length, 100);
    const last = await queryExtractions(db, employee, { productId: 'P1', pageSize: 100, page: 3, sort: 'po', direction: 'asc' });
    assert.equal(last.extractions.length, 7);
    assert.equal(new Set([...filtered.extractions, ...last.extractions].map(row => row.id)).size, 107);
    assert.equal((await queryExtractions(db, admin, { productId: 'P1' })).total, 209);
    assert.equal((await queryExtractions(db, employee, { productId: 'P1', status: 'Converted' })).total, 1);
    assert.equal((await queryExtractions(db, employee, { productId: 'P1', firmId: 'F1', q: 'OCR-00', from: '2026-12-25', to: '2026-12-25' })).total, 10);
    assert.equal((await queryExtractions(db, employee, { productId: 'P1', from: '2026-12-26' })).total, 0);
    assert.equal((await queryExtractions(db, employee, { firmId: 'F1' })).total, 209);
    await assert.rejects(queryExtractions(db, employee, { productId: 'P2' }), /Product not found/);
    await assert.rejects(queryExtractions(db, admin, { productId: 'missing' }), /Product not found/);
    await assert.rejects(queryExtractions(db, employee, { productId: 'P1', firmId: 'F2' }), /permission/);
  } finally {
    await db?.destroy();
    await adminDb.raw('DROP DATABASE IF EXISTS ??', [name]);
    await adminDb.destroy();
  }
});
