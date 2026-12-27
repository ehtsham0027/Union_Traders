import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

// Browser behavior against deterministic API fixtures; persistence and permission
// boundaries are exercised against MySQL by temporary-purchase-order.test.ts.
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, acceptDownloads: true });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const transaction = (id: string, attached: boolean) => ({ id, kind: 'bills', number: id, date: '2026-12-25', firm: 'Preview Firm', firmId: 'F1', customer: 'Test buyer', po: attached ? 'PO-001' : '', status: 'Draft', amount: '200', transactionId: `TX-${id}`, items: [{ description: attached ? 'Steel Bolt' : 'Other item', quantity: '2', price: '100', tax: '0', itemId: attached ? 'P1' : 'P2' }], documents: [{ id, kind: 'bills', number: id }, ...(attached ? [{ id: 'OCR-1', kind: 'purchase-orders', number: 'PO-001', fileName: 'original.pdf' }] : [])] });
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url()); let data: unknown = {};
    if (url.pathname.endsWith('/installation/status')) data = { installed: true };
    else if (url.pathname.endsWith('/auth/me')) data = { profile: { id: 1, name: 'Preview Admin', email: 'preview@example.test', role: 'super_admin' } };
    else if (url.pathname.endsWith('/business/workspace')) data = { records: [{ id: 'F1', kind: 'firms', name: 'Preview Firm' }], metrics: [], preferences: {}, capabilities: { superAdmin: true, firms: {} } };
    else if (url.pathname.endsWith('/business/records')) {
      const kind = url.searchParams.get('kind');
      const records = kind === 'products' ? [{ id: 'P1', kind: 'products', name: 'Steel Bolt' }] : kind === 'bills' ? (url.searchParams.get('productId') === 'P1' ? [transaction('BIL-001', true)] : [transaction('BIL-001', true), transaction('BIL-002', false)]) : [];
      data = { records, total: records.length };
    } else if (url.pathname.endsWith('/purchase-orders/OCR-1/file')) {
      await route.fulfill({ status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': url.searchParams.get('inline') === 'true' ? 'inline' : 'attachment; filename="original.pdf"' }, body: '%PDF-1.4\n%%EOF' }); return;
    }
    await route.fulfill({ json: data });
  });
  await page.goto(process.env.UI_TEST_URL || 'http://127.0.0.1:5173/#/transactions?tab=transactions');
  await expect(page.getByRole('tab', { name: 'Purchase Orders', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(2);
  const panel = page.locator('#workspace-transactions');
  await expect(panel.getByText('BIL-002', { exact: true }).first()).toBeVisible();
  await panel.getByRole('combobox', { name: 'Filter product / item', exact: true }).fill('Steel');
  await panel.getByRole('option', { name: /Steel Bolt/ }).click();
  await expect(panel.getByText('BIL-002', { exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'View Purchase Order', exact: true })).toHaveCount(1);
  await panel.getByRole('button', { name: 'View Purchase Order', exact: true }).click();
  await expect(page.getByTitle('Purchase Order preview')).toHaveAttribute('src', '/api/v1/business/purchase-orders/OCR-1/file?inline=true');
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  const downloadEvent = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download Purchase Order', exact: true }).click();
  expect((await downloadEvent).suggestedFilename()).toBe('original.pdf');
  await mkdir('artifacts/transaction-po-actions', { recursive: true });
  await page.screenshot({ path: 'artifacts/transaction-po-actions/transactions.png', fullPage: true });
  await panel.getByRole('button', { name: 'Clear Filter product / item', exact: true }).click();
  await expect(panel.getByText('BIL-002', { exact: true }).first()).toBeVisible();
  await page.goto('http://127.0.0.1:5173/#/transactions?tab=purchase-orders');
  await expect(page).toHaveURL(/tab=transactions/);
  await expect(page.getByRole('tab', { name: 'Transactions', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(errors).toEqual([]);
  console.log('Passed: product filter, PO preview/download, two tabs, clearing, and legacy URL redirect.');
} finally {
  await browser.close();
}
