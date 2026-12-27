import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { frameHeader, IpcDecoder, OcrIpcError, IPC_RESULT_LIMIT } from '../dist/services/ocr-ipc-protocol.js';
import { OcrIpcWorker } from '../dist/services/ocr-ipc.service.js';
const generation = 'a'.repeat(32);
const pdf = Buffer.from('%PDF-1.7 synthetic');
const fixture = fileURLToPath(new URL('./fixtures/ocr-ipc-worker.mjs', import.meta.url));
async function waitFor(predicate, timeout = 5000) {
    const deadline = Date.now() + timeout;
    while (!predicate() && Date.now() < deadline)
        await delay(10);
    assert.ok(predicate(), 'worker state deadline');
}
function worker(mode = 'normal', overrides = {}) {
    return new OcrIpcWorker({ executable: process.execPath, args: [fixture], cwd: process.cwd(),
        environment: { ...process.env, OCR_IPC_FIXTURE: mode }, startupMs: 5000, requestMs: 3000, restartMs: 20, shutdownMs: 1000, ...overrides });
}
function status(expected) { return (e) => e instanceof OcrIpcError && e.status === expected; }
test('IPC codec: fragmented/coalesced binary frames, UTF-8 and strict bounded lengths', () => {
    const got = [];
    const decoder = new IpcDecoder('responses', (_h, payload) => got.push(payload));
    const data = Buffer.from('اردو\0\n café');
    const header = { version: 1, type: 'result', id: 'one', generation, bytes: data.length };
    const bytes = Buffer.concat([frameHeader(header), data, frameHeader({ ...header, id: 'two', bytes: 0 })]);
    for (const byte of bytes)
        decoder.push(Buffer.from([byte]));
    decoder.end();
    assert.equal(got.length, 2);
    assert.deepEqual(got[0], data);
    for (const length of [0, 8193, 0xffffffff]) {
        const bad = Buffer.alloc(4);
        bad.writeUInt32BE(length);
        assert.throws(() => new IpcDecoder('responses', () => { }).push(bad), OcrIpcError);
    }
    const truncated = new IpcDecoder('responses', () => { });
    truncated.push(Buffer.from([0]));
    assert.throws(() => truncated.end());
    assert.throws(() => frameHeader({ ...header, bytes: IPC_RESULT_LIMIT + 1 }));
    assert.throws(() => frameHeader({ ...header, bytes: -1 }));
    assert.throws(() => frameHeader({ ...header, version: 2 }));
    assert.throws(() => frameHeader({ ...header, id: '../bad' }));
    const badJson = Buffer.from([0, 0, 0, 1, 0xff]);
    assert.throws(() => new IpcDecoder('responses', () => { }).push(badJson));
});
test('IPC manager: persistent authenticated handshake, chunking, exact financial strings and scratch cleanup', async () => {
    const root = await mkdtemp(join(tmpdir(), 'uts-ipc-test-'));
    const w = worker('fragment', { scratchBase: root });
    try {
        await assert.rejects(w.extract(pdf, 'x.pdf'), status(503));
        w.start();
        w.start();
        await waitFor(() => w.available);
        assert.equal((await readdir(root)).length, 1);
        const large = Buffer.alloc(25 * 1024 * 1024);
        pdf.copy(large);
        for (const input of [pdf, large]) {
            const result = await w.extract(input, '../../café.pdf');
            assert.equal(result.manual_review_required, true);
            assert.equal(result.auto_post_allowed, false);
            assert.equal(result.document.metadata.money, '9007199254740993.01');
        }
        await assert.rejects(w.extract(Buffer.from('bad'), 'x.pdf'), status(400));
        await assert.rejects(w.extract(Buffer.concat([large, Buffer.from('x')]), 'x.pdf'), status(413));
        const a = w.stop();
        assert.equal(w.stop(), a);
        await a;
        assert.equal(w.available, false);
        assert.deepEqual(await readdir(root), []);
    }
    finally {
        await w.stop();
        await rm(root, { recursive: true, force: true });
    }
});
test('IPC manager: busy rejects immediately without queueing or replay', async () => {
    const w = worker('slow');
    try {
        w.start();
        await waitFor(() => w.available);
        const first = w.extract(pdf, 'a.pdf');
        await assert.rejects(w.extract(pdf, 'b.pdf'), status(429));
        await first;
        await w.extract(pdf, 'c.pdf');
    }
    finally {
        await w.stop();
    }
});
for (const [mode, expected] of [['wrong-id', 502], ['wrong-generation', 502], ['noise', 502], ['oversize', 502], ['unsafe', 502], ['badjson', 502], ['crash', 503], ['eof', 503], ['partial', 502], ['wrong-token', 502], ['error422', 422]]) {
    test(`IPC manager rejects ${mode} without disclosing protocol contents`, async () => {
        const w = worker(mode);
        try {
            w.start();
            await waitFor(() => w.available);
            await assert.rejects(w.extract(pdf, 'a.pdf'), status(expected));
            if (expected === 502)
                assert.equal(w.available, false, 'protocol/authentication failure invalidates readiness');
        }
        finally {
            await w.stop();
        }
    });
}
test('IPC manager: timeout kills worker, cleans scratch and restarts with a fresh generation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'uts-ipc-test-'));
    const environment = { ...process.env, OCR_IPC_FIXTURE: 'hang' };
    const w = worker('hang', { environment, requestMs: 150, scratchBase: root });
    try {
        w.start();
        await waitFor(() => w.available);
        const old = (await readdir(root))[0];
        const pending = w.extract(pdf, 'x.pdf');
        environment.OCR_IPC_FIXTURE = 'normal';
        await assert.rejects(pending, status(504));
        await waitFor(() => w.available);
        assert.ok(!(await readdir(root)).includes(old));
        await w.extract(pdf, 'retry.pdf');
    }
    finally {
        await w.stop();
        assert.deepEqual(await readdir(root), []);
        await rm(root, { recursive: true, force: true });
    }
});
test('IPC manager: diagnostics never forward worker secrets or document text', async () => {
    const logs = [], w = worker('stderr-secret', { log: (line) => logs.push(line) });
    try {
        w.start();
        await waitFor(() => w.available);
        await w.extract(pdf, 'x.pdf');
        await delay(30);
    }
    finally {
        await w.stop();
    }
    assert.ok(logs.some(x => x.includes('withheld')));
    assert.ok(logs.every(x => !x.includes('PRIVATE DOCUMENT') && !/[a-f0-9]{64}/.test(x)));
});
test('IPC manager: missing hello/invalid pong and missing executable fail closed', async () => {
    for (const mode of ['nohello', 'badpong', 'missing']) {
        const w = worker(mode, { startupMs: 150, restartMs: 10000, ...(mode === 'missing' ? { executable: 'uts-ocr-no-such-executable' } : {}) });
        try {
            w.start();
            await delay(300);
            assert.equal(w.available, false);
            await assert.rejects(w.extract(pdf, 'x.pdf'), status(503));
        }
        finally {
            await w.stop();
        }
    }
});
test('IPC manager: timeout terminates the owned descendant process tree', async () => {
    const root = await mkdtemp(join(tmpdir(), 'uts-ipc-tree-'));
    const w = worker('fork-hang', { scratchBase: root, requestMs: 1000, restartMs: 10000 });
    let pid;
    try {
        w.start();
        await waitFor(() => w.available);
        const scratch = (await readdir(root))[0];
        const request = w.extract(pdf, 'x.pdf');
        const rejected = assert.rejects(request, status(504));
        for (let i = 0; i < 100 && !pid; i++) {
            try {
                pid = Number(await readFile(join(root, scratch, 'child.pid'), 'utf8'));
            }
            catch {
                await delay(10);
            }
        }
        assert.ok(pid);
        await rejected;
        await waitFor(() => { try {
            process.kill(pid, 0);
            return false;
        }
        catch {
            return true;
        } });
        await w.stop();
        assert.deepEqual(await readdir(root), []);
    }
    finally {
        await w.stop();
        if (pid)
            try {
                process.kill(pid, 'SIGKILL');
            }
            catch { /* Already reaped. */ }
        await rm(root, { recursive: true, force: true });
    }
});
test('IPC manager: stopping in-flight rejects once; duplicate replies cannot keep readiness', async () => {
    const w = worker('hang');
    w.start();
    await waitFor(() => w.available);
    const request = assert.rejects(w.extract(pdf, 'x.pdf'), status(503));
    await w.stop();
    await request;
    assert.equal(w.available, false);
    const duplicate = worker('duplicate', { restartMs: 10000 });
    try {
        duplicate.start();
        await waitFor(() => duplicate.available);
        await duplicate.extract(pdf, 'x.pdf');
        await waitFor(() => !duplicate.available);
    }
    finally {
        await duplicate.stop();
    }
});
