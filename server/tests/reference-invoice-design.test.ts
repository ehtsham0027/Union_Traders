import assert from 'node:assert/strict';
import { test } from 'node:test';
import { referenceInvoiceArtwork, referenceInvoiceLayout, type ReferenceInvoiceStyle } from '../src/services/reference-invoice-design.service.js';
import { inspectBackground } from '../src/services/studio-stationery.service.js';
import { validateTemplate, defaultPolicy, lookupField } from '../src/shared/document-studio/index.js';

for (const style of ['green', 'purple', 'blue'] as ReferenceInvoiceStyle[]) {
  test(`${style} invoice has passive artwork, dynamic financials and valid multipage geometry`, async () => {
    const artwork = await referenceInvoiceArtwork(style, 'AB');
    const metadata = await inspectBackground(artwork, 'application/pdf');
    assert.equal(metadata.pages.length, 2);
    const layout = referenceInvoiceLayout(style, { id: 'test-background', sha256: 'a'.repeat(64) });
    assert.equal(validateTemplate(layout).success, true);
    for (const binding of ['firm.name', 'document.number', 'document.date', 'customer.name', 'totals.subtotal', 'totals.tax', 'totals.grandTotal']) {
      assert.ok(layout.body.some(b => b.type === 'field' && b.binding === binding));
    }
    assert.ok(layout.design!.fields.every(f => f.default === null && !f.required), 'missing business details are not invented');
    const table = layout.design!.placements.find(p => p.blockId === 'items')!;
    assert.equal(table.on, 'every');
    assert.ok(table.continuation!.height > table.first.height);
    assert.ok(layout.design!.placements.filter(p => ['subtotal', 'tax', 'total', 'signature'].includes(p.blockId)).every(p => p.on === 'last'));
  });
}

for (const style of ['green', 'purple', 'blue'] as ReferenceInvoiceStyle[]) {
  test(`${style} bills match invoice design with the correct document identity`, () => {
    const asset = { id: 'test-background', sha256: 'a'.repeat(64) };
    const invoice = referenceInvoiceLayout(style, asset);
    const bill = referenceInvoiceLayout(style, asset, 'bills');
    assert.equal(bill.documentKind, 'bills');
    assert.match(bill.name, / Bill$/);
    assert.deepEqual(bill.theme, invoice.theme);
    assert.deepEqual(bill.stationery, invoice.stationery);
    assert.deepEqual(bill.design, invoice.design);
    assert.equal(validateTemplate(bill).success, true);
    assert.equal(bill.body.find(b => b.id === 'number')!.type, 'field');
    assert.equal((bill.body.find(b => b.id === 'number') as any).label, 'Bill no.');
  });
  test(`${style} delivery challan excludes money and has delivery receipt fields`, async () => {
    const kind = 'delivery-challans';
    const layout = referenceInvoiceLayout(style, { id: 'test-background', sha256: 'a'.repeat(64) }, kind);
    assert.equal(validateTemplate(layout, defaultPolicy(kind)).success, true);
    const table = layout.body.find(b => b.type === 'itemsTable')!;
    assert.equal(table.type, 'itemsTable');
    assert.deepEqual(table.columns.map(c => c.binding), ['items[].description', 'items[].quantity']);
    assert.ok(layout.body.filter(b => b.type === 'field').every(b => lookupField(b.binding).visibility === 'public'));
    assert.ok(!JSON.stringify(layout).includes('TOTAL DUE'));
    assert.ok(!layout.design!.fields.some(f => f.id.startsWith('bank') || f.id === 'paymentTerms' || f.id === 'dueDate'));
    assert.ok(layout.design!.fields.some(f => f.id === 'receivedBy' && f.scope === 'document'));
    assert.equal((await inspectBackground(await referenceInvoiceArtwork(style, 'AB', kind), 'application/pdf')).pages.length, 2);
  });
  test(`${style} delivery challan supports every firm financial policy combination`, () => {
    for (const showPrices of [false, true]) for (const showTax of [false, true]) for (const showTotals of [false, true]) {
      const policy = { showPrices, showTax, showTotals };
      const layout = referenceInvoiceLayout(style, { id: 'test-background', sha256: 'a'.repeat(64) }, 'delivery-challans', policy);
      assert.equal(validateTemplate(layout, policy).success, true);
      const bindings = layout.body.flatMap(b => b.type === 'itemsTable' ? b.columns.map(c => c.binding) : b.type === 'field' ? [b.binding] : []);
      assert.equal(bindings.includes('items[].unitPrice'), showPrices);
      assert.equal(bindings.includes('items[].taxAmount'), showTax);
      assert.equal(bindings.includes('totals.grandTotal'), showTotals);
    }
  });
}
