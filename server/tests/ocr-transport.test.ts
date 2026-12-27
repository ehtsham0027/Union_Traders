import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('OCR transport setting defaults to HTTP and rejects invalid values', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'uts-ocr-env-'));
  try {
    const script = `const {env}=await import(${JSON.stringify(new URL('../src/config/env.ts', import.meta.url).href)});console.log(env.OCR_LOCAL_TRANSPORT)`;
    const environment = { ...process.env }; delete environment.OCR_LOCAL_TRANSPORT;
    const run = promisify(execFile);
    const { stdout } = await run(process.execPath, ['--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script], { cwd: directory, env: environment });
    assert.equal(stdout.trim(), 'http');
    await assert.rejects(run(process.execPath, ['--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script], { cwd: directory,
      env: { ...environment, OCR_LOCAL_TRANSPORT: 'unapproved' } }));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('external HTTP OCR ignores local stdio selection and preserves token, result and error contracts', async () => {
  let status = 200, calls = 0;
  const fixture = { document: { rows: [{ amount: '9007199254740993.01' }] }, manual_review_required: true, auto_post_allowed: false };
  const mock = createServer(async (request, response) => {
    calls++; assert.equal(request.headers['x-ocr-token'], 'synthetic-external-token');
    const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk));
    assert.ok(Buffer.concat(chunks).includes(Buffer.from('%PDF-')));
    response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(status === 200 ? fixture : { detail: 'withheld' }));
  });
  await new Promise<void>(done => mock.listen(0, '127.0.0.1', done));
  const address = mock.address(); assert.ok(address && typeof address !== 'string');
  Object.assign(process.env, { OCR_MODE: 'external', OCR_LOCAL_TRANSPORT: 'stdio', OCR_URL: `http://127.0.0.1:${address.port}/ocr`, OCR_API_TOKEN: 'synthetic-external-token' });
  const { startLocalOcr, ocrAvailable } = await import('../src/services/local-ocr.service.js');
  const { extractPurchaseOrder, OcrError } = await import('../src/services/ocr.service.js');
  try {
    startLocalOcr(); assert.equal(ocrAvailable(), true);
    assert.deepEqual(await extractPurchaseOrder(Buffer.from('%PDF-1.7 synthetic'), 'test.pdf'), fixture);
    for (const code of [401, 413, 415, 422, 429, 503, 504]) {
      status = code;
      await assert.rejects(extractPurchaseOrder(Buffer.from('%PDF-1.7 synthetic'), 'test.pdf'), (error: unknown) => error instanceof OcrError && error.status === (code === 401 ? 502 : code));
    }
    assert.equal(calls, 8);
  } finally { await new Promise<void>(done => mock.close(() => done())); }
});
