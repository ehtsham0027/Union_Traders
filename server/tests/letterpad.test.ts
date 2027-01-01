import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { syntheticPrintContext } from '../src/shared/document-studio/fixtures.js';
import { letterpadMarginsSchema } from '../src/shared/letterpad.js';
import { letterpadPdf } from '../src/services/letterpad-print.service.js';
import { pdfText } from './pdf-text.js';

test('physical letter pad: body only, exact money, original context and bounded portrait pages', async () => {
  const c = syntheticPrintContext('bills', true);
  c.firm.name = 'DO NOT PRINT FIRM BRAND'; c.firm.address = 'DO NOT PRINT FIRM ADDRESS';
  c.presentation.header = c.rendering.mode === 'legacy' ? c.rendering.legacySettings.header = 'DO NOT PRINT HEADER' : '';
  c.presentation.footer = c.rendering.mode === 'legacy' ? c.rendering.legacySettings.footer = 'DO NOT PRINT FOOTER' : '';
  c.document.title = 'Bill'; c.totals.grandTotal = '999999999999.99';
  c.items = Array.from({ length: 65 }, (_, i) => ({ ...c.items[0], description: `ITEM-${String(i).padStart(3, '0')} ` + 'Wrapped line description '.repeat(8) }));
  c.items[30].description = 'Tall item '.repeat(190);
  c.document.remarks = 'Wrapped note '.repeat(140);
  const original = JSON.stringify(c);
  const margins = letterpadMarginsSchema.parse({ top: 48, bottom: 32, left: 18, right: 20 });
  const result = await letterpadPdf(c, margins);
  assert.equal(JSON.stringify(c), original, 'Rendering must not mutate retained context');
  const text = pdfText(result.bytes);
  for (const value of ['DO NOT PRINT FIRM BRAND', 'DO NOT PRINT FIRM ADDRESS', 'DO NOT PRINT HEADER', 'DO NOT PRINT FOOTER', 'Synthetic terms']) assert.ok(!text.includes(value), value);
  assert.ok(text.includes('999,999,999,999.99'), 'Large authoritative money retains cents exactly');
  const parsed = await PDFDocument.load(result.bytes); assert.ok(parsed.getPageCount() > 2);
  for (const page of parsed.getPages()) { assert.ok(Math.abs(page.getWidth() - 595.28) < 1); assert.ok(Math.abs(page.getHeight() - 841.89) < 1); }
  const loading = getDocument({ data: new Uint8Array(result.bytes), useSystemFonts: true });
  try {
    const pdf = await loading.promise; let combined = '', headers = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n), content = await page.getTextContent();
      for (const item of content.items as any[]) {
        if (!item.str?.trim()) continue;
        combined += item.str; if (item.str === 'Description') headers++;
        const x = item.transform[4], y = page.view[3] - item.transform[5];
        assert.ok(x >= 18 * 72 / 25.4 - .1 && x + item.width <= 595.28 - 20 * 72 / 25.4 + .2, 'Text fits horizontal margins: ' + item.str);
        assert.ok(y >= 48 * 72 / 25.4 && y <= 841.89 - 32 * 72 / 25.4, 'Text stays outside preprinted top/bottom: page=' + n + ' y=' + y + ' min=' + (48 * 72 / 25.4) + ' max=' + (841.89 - 32 * 72 / 25.4) + ' text=' + item.str);
      }
    }
    for (let i = 0; i < 65; i++) if (i !== 30) assert.ok(combined.includes(`ITEM-${String(i).padStart(3, '0')}`));
    assert.ok(headers > 2, 'Table header repeats across continuation pages');
  } finally { await loading.destroy(); }
  await mkdir('artifacts/letterpad', { recursive: true });
  await writeFile('artifacts/letterpad/multipage-letterpad.pdf', result.bytes);
});

test('letter-pad visibility follows saved DC policy, custom contexts work without images, margins fail closed', async () => {
  const dc = syntheticPrintContext('delivery-challans', false);
  const result = await letterpadPdf(dc, {});
  const text = pdfText(result.bytes);
  assert.ok(text.includes('Synthetic work')); assert.ok(!text.includes('PKR')); assert.ok(!text.includes('Subtotal')); assert.ok(!text.includes('Synthetic firm'));
  await assert.rejects(letterpadPdf(dc, { top: 0 }), /margins/);
  assert.equal(letterpadMarginsSchema.safeParse({ bottom: 60 }).success, false);
  assert.equal(letterpadMarginsSchema.safeParse({ left: NaN }).success, false);
});

test('top blank space above 65 mm is accepted while impossible A4 margins fail safely', async () => {
  for (const top of [65.5, 80, 100]) assert.equal(letterpadMarginsSchema.parse({ top }).top, top);
  for (const top of [272, 297, Infinity, NaN]) assert.equal(letterpadMarginsSchema.safeParse({ top, bottom: 25 }).success, false);
  const context = syntheticPrintContext('bills', true), before = JSON.stringify(context);
  const result = await letterpadPdf(context, { top: 80 });
  assert.ok(pdfText(result.bytes).includes('Synthetic work'));
  assert.equal(JSON.stringify(context), before);
  const task = getDocument({ data: new Uint8Array(result.bytes), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n), content = await page.getTextContent();
      for (const item of content.items as any[]) if (item.str?.trim()) assert.ok(page.view[3] - item.transform[5] >= 80 * 72 / 25.4, item.str);
    }
  } finally { await task.destroy(); }
});
