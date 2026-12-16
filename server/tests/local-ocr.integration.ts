import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

// Explicit native-runtime integration check: npm run test:ocr.
process.env.OCR_MODE = 'local';
process.env.OCR_URL = 'https://external-ocr-must-not-be-used.invalid/ocr';
process.env.OCR_API_TOKEN = 'legacy-external-token-must-be-replaced';
const { env } = await import('../src/config/env.js');
const { startLocalOcr, stopLocalOcr, ocrAvailable } = await import('../src/services/local-ocr.service.js');
const { extractPurchaseOrder, OcrError } = await import('../src/services/ocr.service.js');
const { normalizeOcr } = await import('../src/shared/ocr.js');

test('bundled OCR: private startup, authentication, extraction, review and shutdown', { timeout: 240000 }, async () => {
  try {
    assert.equal(ocrAvailable(), false);
    await assert.rejects(extractPurchaseOrder(Buffer.from('%PDF-1.7'), 'waiting.pdf'), (error: unknown) => error instanceof OcrError && error.status === 503);
    startLocalOcr();
    startLocalOcr(); // Starting twice must not create a second worker.
    const deadline = Date.now() + 35000;
    while (!ocrAvailable() && Date.now() < deadline) await delay(100);
    assert.equal(ocrAvailable(), true, 'Python dependencies, Tesseract and English data must be installed');
    assert.match(env.OCR_URL, /^http:\/\/127\.0\.0\.1:\d+\/ocr$/);
    assert.notEqual(env.OCR_API_TOKEN, 'legacy-external-token-must-be-replaced');
    const form = () => {
      const data = new FormData();
      data.append('file', new Blob(['invalid']), 'invalid.pdf');
      return data;
    };
    const unauthorized = await fetch(env.OCR_URL, { method: 'POST', body: form(), headers: { 'X-OCR-Token': 'wrong-token' } });
    assert.equal(unauthorized.status, 401);
    const invalid = await fetch(env.OCR_URL, { method: 'POST', body: form(), headers: { 'X-OCR-Token': env.OCR_API_TOKEN! } });
    assert.equal(invalid.status, 415);
    await assert.rejects(extractPurchaseOrder(Buffer.from('invalid'), 'invalid.pdf'), (error: unknown) => error instanceof OcrError && error.status === 400);
    const pdf = await readFile(new URL('../../BuildTrack_OCR_V2_4_FINAL/test_samples/Purchase Order (35).pdf', import.meta.url));
    const result = await extractPurchaseOrder(pdf, 'sample.pdf');
    assert.equal(result.manual_review_required, true);
    assert.equal(result.auto_post_allowed, false);
    const normalized = normalizeOcr(result);
    assert.equal(normalized.items.length, 10);
    assert.ok(normalized.po, 'The existing app must recognize the extracted PO reference');
    const url = env.OCR_URL;
    await stopLocalOcr();
    assert.equal(ocrAvailable(), false);
    await assert.rejects(fetch(url, { signal: AbortSignal.timeout(2000) }));
  } finally {
    await stopLocalOcr();
  }
});
