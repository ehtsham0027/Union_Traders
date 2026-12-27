import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Explicit native-runtime integration check: npm run test:ocr.
process.env.OCR_MODE = 'local';
process.env.OCR_URL = 'https://external-ocr-must-not-be-used.invalid/ocr';
process.env.OCR_API_TOKEN = 'legacy-external-token-must-be-replaced';
const { env } = await import('../src/config/env.js');
const { startLocalOcr, stopLocalOcr, ocrAvailable } = await import('../src/services/local-ocr.service.js');
const { extractPurchaseOrder, OcrError } = await import('../src/services/ocr.service.js');
const { normalizeOcr } = await import('../src/shared/ocr.js');

if (!process.env.OCR_NATIVE_CHILD) {
  for (const transport of ['http', 'stdio']) test(`bundled OCR native integration: ${transport}`, { timeout: 250000 }, async () => {
    const environment: NodeJS.ProcessEnv = { ...process.env, OCR_NATIVE_CHILD: '1', OCR_LOCAL_TRANSPORT: transport, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1', OMP_THREAD_LIMIT: '1' };
    delete environment.NODE_TEST_CONTEXT;
    const child = spawn(process.execPath, ['--import', 'tsx', '--test', fileURLToPath(import.meta.url)], {
      env: environment,
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let output = ''; child.stdout.on('data', chunk => { output = (output + chunk).slice(-20000); });
    child.stderr.on('data', chunk => { output = (output + chunk).slice(-20000); });
    const code = await new Promise<number | null>((done, reject) => { child.on('error', reject); child.on('close', done); });
    assert.equal(code, 0, output);
    assert.ok(output.includes('OCR_NATIVE_VERIFIED'), output);
  });
} else test('bundled OCR: private startup, authentication, extraction, review and shutdown', { timeout: 240000 }, async () => {
  try {
    assert.equal(ocrAvailable(), false);
    await assert.rejects(extractPurchaseOrder(Buffer.from('%PDF-1.7'), 'waiting.pdf'), (error: unknown) => error instanceof OcrError && error.status === 503);
    startLocalOcr();
    startLocalOcr(); // Starting twice must not create a second worker.
    const deadline = Date.now() + 35000;
    while (!ocrAvailable() && Date.now() < deadline) await delay(100);
    assert.equal(ocrAvailable(), true, 'Python dependencies, Tesseract and English data must be installed');
    if (env.OCR_LOCAL_TRANSPORT === 'http') assert.match(env.OCR_URL, /^http:\/\/127\.0\.0\.1:\d+\/ocr$/);
    assert.notEqual(env.OCR_API_TOKEN, 'legacy-external-token-must-be-replaced');
    const form = () => {
      const data = new FormData();
      data.append('file', new Blob(['invalid']), 'invalid.pdf');
      return data;
    };
    if (env.OCR_LOCAL_TRANSPORT === 'http') {
    const unauthorized = await fetch(env.OCR_URL, { method: 'POST', body: form(), headers: { 'X-OCR-Token': 'wrong-token' } });
    assert.equal(unauthorized.status, 401);
    const invalid = await fetch(env.OCR_URL, { method: 'POST', body: form(), headers: { 'X-OCR-Token': env.OCR_API_TOKEN! } });
    assert.equal(invalid.status, 415);
    } else {
      globalThis.fetch = async () => { throw new Error('stdio OCR must not use HTTP'); };
      assert.equal(env.OCR_URL, 'http://127.0.0.1:1/ocr');
    }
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
    if (env.OCR_LOCAL_TRANSPORT === 'http') await assert.rejects(fetch(url, { signal: AbortSignal.timeout(2000) }));
    console.log('OCR_NATIVE_VERIFIED');
  } finally {
    await stopLocalOcr();
  }
});
