import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// Run after server/scripts/install-reference-invoices.ts against the dev frontend.
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1300 } });
  await page.goto('http://127.0.0.1:5173');
  for (const style of ['green', 'purple', 'blue']) {
    for (const kind of ['invoice', 'bill', 'delivery-challan']) {
    for (const multipage of [false, true]) {
      const stem = `.tmp/invoice-reference-designs/${style}-${kind}${multipage ? '-multipage' : ''}`;
      const data = Array.from(await readFile(stem + '.pdf'));
      const result = await page.evaluate(async ({ data, multipage }) => {
        const modulePath = '/src/studio/pdf-browser.ts';
        const { loadBrowserPdf } = await import(modulePath);
        const doc = await loadBrowserPdf(new Uint8Array(data));
        const first = await doc.getPage(1);
        const firstText = (await first.getTextContent()).items.filter((i: any) => i.str?.trim()).map((i: any) => ({ text: i.str, x: i.transform[4], y: i.transform[5] }));
        const last = await doc.getPage(doc.numPages);
        const lastText = (await last.getTextContent()).items.map((i: any) => i.str ?? '').join(' ');
        const middleText = multipage ? (await (await doc.getPage(2)).getTextContent()).items.map((i: any) => i.str ?? '').join(' ') : '';
        const selected = multipage ? last : first;
        const viewport = selected.getViewport({ scale: 1.5 });
        document.body.innerHTML = '<canvas></canvas>';
        document.body.style.margin = '0';
        const canvas = document.querySelector('canvas')!;
        canvas.width = viewport.width; canvas.height = viewport.height;
        await selected.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        return { firstText, lastText, middleText, pages: doc.numPages };
      }, { data, multipage });
      assert.equal(result.pages > 1, multipage);
      if (kind === 'delivery-challan') {
        assert.match(result.firstText.map((i: any) => i.text).join(' '), /DELIVER TO/);
        assert.match(result.lastText, /DELIVERY DETAILS/);
        assert.match(result.lastText, /Receiver signature/);
        for (const text of [result.firstText.map((i: any) => i.text).join(' '), result.lastText, result.middleText]) {
          assert.doesNotMatch(text, /PKR|Unit price|Tax|Subtotal|TOTAL DUE|PAYMENT INFORMATION|Account no/);
        }
      } else {
        assert.match(result.lastText, /TOTAL DUE/);
        if (kind === 'bill') assert.match(result.firstText.map((i: any) => i.text).join(' '), /Bill no\./);
      }
      if (multipage) assert.doesNotMatch(result.middleText, /TOTAL DUE|PAYMENT INFORMATION|DELIVERY DETAILS/);
      if (style === 'green') {
        const [first, second] = result.firstText.filter((i: any) => Math.abs(i.x - 96) < .1 && i.y > 760);
        assert.ok(first && second, 'long firm name preserves its measured lines');
        assert.ok(first.y - second.y >= 20, 'long firm name lines do not overlap');
      }
      await page.locator('canvas').screenshot({ path: stem + '.png' });
    }
    }
  }
  console.log('PASS: all nine document designs render on short and long documents; challans hide financials; long names do not overlap.');
} finally {
  await browser.close();
}
