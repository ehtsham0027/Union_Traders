import assert from 'node:assert/strict';
import { test } from 'node:test';
import { env } from '../src/config/env.js';
import { extractPurchaseOrder } from '../src/services/ocr.service.js';
import { businessRequest, uploadPurchaseOrder } from '../../src/business.ts';

test('HTTP OCR transport uses the same 90-second backend deadline without changing evidence', async t => {
  const before = { mode: env.OCR_MODE, token: env.OCR_API_TOKEN };
  const evidence = { document: { total: '3000.25' }, manual_review_required: true, auto_post_allowed: false };
  try {
    env.OCR_MODE = 'external'; env.OCR_API_TOKEN = 'synthetic-timeout-unit-token';
    t.mock.method(AbortSignal, 'timeout', (ms: number) => { assert.equal(ms, 90000); return new AbortController().signal; });
    t.mock.method(globalThis, 'fetch', async (_url: unknown, options: RequestInit) => {
      assert.equal((options.headers as Record<string, string>)['X-OCR-Token'], env.OCR_API_TOKEN);
      return new Response(JSON.stringify(evidence), { status: 200 });
    });
    assert.deepEqual(await extractPurchaseOrder(Buffer.from('%PDF-1.7 synthetic'), 'test.pdf'), evidence);
  } finally { env.OCR_MODE = before.mode; env.OCR_API_TOKEN = before.token; }
});

test('active document-editor OCR retry has a 105-second deadline; ordinary requests are unchanged', async t => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { dispatchEvent: () => true } });
  const signal = new AbortController().signal; let deadlines = 0;
  try {
    t.mock.method(AbortSignal, 'timeout', (ms: number) => { assert.equal(ms, 105000); deadlines++; return signal; });
    t.mock.method(globalThis, 'fetch', async (url: unknown, options: RequestInit) => {
      if (String(url).endsWith('/retry')) assert.equal(options.signal, signal);
      else assert.equal(options.signal, undefined);
      return new Response('{}', { status: 200 });
    });
    await businessRequest('purchase-orders/TMP-synthetic/retry');
    await businessRequest('workspace', undefined, 'GET');
    assert.equal(deadlines, 1);
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('frontend waits 105 seconds, preserves the authenticated upload and requires no business save', async t => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const events: string[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { dispatchEvent: (e: Event) => { events.push(e.type); return true; } } });
  const result = { temporary: true, result: { document: {}, manual_review_required: true, auto_post_allowed: false } };
  try {
    t.mock.method(AbortSignal, 'timeout', (ms: number) => { assert.equal(ms, 105000); assert.ok(ms > 90000 && ms < 120000); return new AbortController().signal; });
    t.mock.method(globalThis, 'fetch', async (url: unknown, options: RequestInit) => {
      assert.equal(url, '/api/v1/business/purchase-orders/extract');
      assert.equal(options.credentials, 'same-origin'); assert.equal(options.method, 'POST');
      assert.equal((options.headers as Record<string, string>)['Content-Type'], 'application/pdf');
      return new Response(JSON.stringify(result), { status: 200 });
    });
    assert.deepEqual(await uploadPurchaseOrder(new File(['%PDF-1.7 synthetic'], 'test.pdf', { type: 'application/pdf' }), ''), result);
    assert.deepEqual(events, ['business-records-changed']);
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
