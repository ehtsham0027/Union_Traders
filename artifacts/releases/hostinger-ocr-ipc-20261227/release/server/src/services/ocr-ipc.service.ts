import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { frameHeader, IpcDecoder, OcrIpcError, type IpcHeader } from './ocr-ipc-protocol.js';

type Pending = { id: string; timer: ReturnType<typeof setTimeout>; resolve: (result: Record<string, unknown>) => void; reject: (error: OcrIpcError) => void };
type Session = {
  child: ChildProcessWithoutNullStreams; generation: string; token: string; scratch: string;
  ready: boolean; failed: boolean; hello: boolean; pingId: string; pending?: Pending;
  startup: ReturnType<typeof setTimeout>; closed: Promise<void>;
};
export type OcrIpcOptions = {
  executable: string; args: string[]; cwd: string; environment: NodeJS.ProcessEnv;
  startupMs?: number; requestMs?: number; restartMs?: number; shutdownMs?: number;
  scratchBase?: string; log?: (message: string) => void;
};

/** One persistent, authenticated worker. No business records or automatic request replay. */
export class OcrIpcWorker {
  private session?: Session;
  private restart?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private stopping?: Promise<void>;
  constructor(private options: OcrIpcOptions) {}
  get available(): boolean { return !!this.session?.ready && !this.session.failed && !this.stopped; }
  start(): void {
    if (this.stopped || this.session || this.restart) return;
    let scratch: string | undefined;
    try {
      scratch = mkdtempSync(join(this.options.scratchBase || tmpdir(), 'uts-ocr-ipc-')); chmodSync(scratch, 0o700);
      const generation = randomBytes(16).toString('hex'), token = randomBytes(32).toString('hex');
      const child = spawn(this.options.executable, this.options.args, {
        cwd: this.options.cwd, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...this.options.environment, OCR_API_TOKEN: token, OCR_IPC_GENERATION: generation, OCR_IPC_SCRATCH: scratch, PYTHONUNBUFFERED: '1' },
      });
      let close!: () => void;
      const session: Session = { child, generation, token, scratch, ready: false, failed: false, hello: false,
        pingId: randomUUID(), startup: setTimeout(() => this.fail(session, 503), this.options.startupMs ?? 30000),
        closed: new Promise<void>(done => { close = done; }) };
      this.session = session;
      const decoder = new IpcDecoder('responses', (header, payload) => this.receive(session, header, payload));
      child.stdout.on('data', (chunk: Buffer) => { if (!session.failed) try { decoder.push(chunk); } catch { this.fail(session, 502); } });
      child.stdout.on('end', () => {
        if (session.failed) return;
        try { decoder.end(); } catch { this.fail(session, 502); return; }
        if (!this.stopped) this.fail(session, 503);
      });
      // Drain continuously, but never forward arbitrary worker/document output or tokens to logs.
      let reported = false;
      child.stderr.on('data', () => { if (!reported) { reported = true; this.options.log?.('Local OCR worker reported a diagnostic (content withheld).'); } });
      child.stdin.on('error', () => this.fail(session, 503));
      child.stdout.on('error', () => this.fail(session, 503));
      child.stderr.on('error', () => this.fail(session, 503));
      child.on('error', () => this.fail(session, 503));
      child.on('close', () => {
        clearTimeout(session.startup); session.ready = false;
        this.reject(session, 503);
        // Remove any surviving members of the dedicated POSIX process group before deleting scratch.
        if (process.platform !== 'win32' && child.pid) try { process.kill(-child.pid, 'SIGKILL'); } catch { /* Already reaped. */ }
        try { rmSync(session.scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
        catch { this.options.log?.('Local OCR scratch cleanup failed; private temporary files may remain.'); }
        if (this.session === session) { this.session = undefined; this.schedule(); }
        close();
      });
    } catch {
      if (scratch) try { rmSync(scratch, { recursive: true, force: true }); } catch { /* Report availability failure below. */ }
      this.options.log?.('Local OCR worker could not start.'); this.schedule();
    }
  }
  private schedule(): void {
    if (this.stopped || this.restart) return;
    this.restart = setTimeout(() => { this.restart = undefined; this.start(); }, this.options.restartMs ?? 15000);
    this.restart.unref();
  }
  private reject(session: Session, status: number): void {
    const pending = session.pending; session.pending = undefined;
    if (pending) { clearTimeout(pending.timer); pending.reject(new OcrIpcError(status)); }
  }
  private kill(session: Session): void {
    const pid = session.child.pid;
    if (!pid) return;
    if (process.platform !== 'win32') { try { process.kill(-pid, 'SIGKILL'); } catch { session.child.kill('SIGKILL'); } }
    else {
      // The Python supervisor also owns a kill-on-close Windows Job Object.
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => { session.child.kill(); });
      killer.on('exit', code => { if (code) session.child.kill(); });
    }
  }
  private fail(session: Session, status: number): void {
    if (this.session !== session || session.failed) return;
    session.failed = true; session.ready = false; clearTimeout(session.startup);
    this.reject(session, status); this.kill(session);
  }
  private async write(session: Session, header: IpcHeader, payload?: Buffer): Promise<void> {
    const write = (data: Buffer) => new Promise<void>((done, reject) => {
      if (session.failed || this.session !== session || session.child.stdin.destroyed) { reject(new OcrIpcError()); return; }
      session.child.stdin.write(data, error => error ? reject(new OcrIpcError()) : done());
    });
    await write(frameHeader(header));
    // Small writes honor backpressure without creating another complete PDF copy.
    if (payload) for (let at = 0; at < payload.length; at += 65536) await write(payload.subarray(at, at + 65536));
  }
  private receive(session: Session, h: IpcHeader, payload: Buffer): void {
    if (this.session !== session || session.failed || h.generation !== session.generation || h.token !== undefined) throw new OcrIpcError(502);
    if (h.type === 'hello' && !session.hello && !session.ready && h.id === 'hello') {
      session.hello = true;
      void this.write(session, { version: 1, type: 'ping', id: session.pingId, generation: session.generation, bytes: 0, token: session.token }).catch(() => this.fail(session, 503));
      return;
    }
    if (h.type === 'pong' && session.hello && !session.ready && h.id === session.pingId) {
      session.ready = true; clearTimeout(session.startup); this.options.log?.('Bundled BuildTrack OCR ready (private stdio service).'); return;
    }
    const pending = session.pending;
    if (!session.ready || !pending || pending.id !== h.id || !['result', 'error'].includes(h.type)) throw new OcrIpcError(502);
    if (h.type === 'error') {
      if ([400, 401, 502].includes(h.status!)) throw new OcrIpcError(502);
      session.pending = undefined; clearTimeout(pending.timer);
      pending.reject(new OcrIpcError([413, 415, 422, 429, 503, 504].includes(h.status!) ? h.status : 502)); return;
    }
    let result: Record<string, unknown>;
    try {
      result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload));
      if (!result || typeof result !== 'object' || Array.isArray(result) || (!result.document && !Array.isArray(result.pages))
        || result.manual_review_required !== true || result.auto_post_allowed !== false) throw new Error();
    } catch { throw new OcrIpcError(502); }
    session.pending = undefined; clearTimeout(pending.timer); pending.resolve(result);
  }
  extract(pdf: Buffer, fileName: string): Promise<Record<string, unknown>> {
    const session = this.session;
    if (!this.available || !session) return Promise.reject(new OcrIpcError(503));
    if (session.pending) return Promise.reject(new OcrIpcError(429));
    if (!pdf.length || !pdf.subarray(0, 1024).includes(Buffer.from('%PDF-'))) return Promise.reject(new OcrIpcError(400));
    if (pdf.length > 25 * 1024 * 1024) return Promise.reject(new OcrIpcError(413));
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      session.pending = { id, resolve, reject, timer: setTimeout(() => this.fail(session, 504), this.options.requestMs ?? 180000) };
      void this.write(session, { version: 1, type: 'extract', id, generation: session.generation, token: session.token, bytes: pdf.length,
        fileName: fileName.replace(/^.*[\\/]/, '').slice(0, 255) }, pdf).catch(() => this.fail(session, 503));
    });
  }
  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    this.stopped = true;
    if (this.restart) { clearTimeout(this.restart); this.restart = undefined; }
    const session = this.session;
    this.stopping = session ? (async () => {
      session.ready = false; clearTimeout(session.startup); this.reject(session, 503);
      const force = setTimeout(() => this.kill(session), this.options.shutdownMs ?? 7000);
      try { session.child.stdin.end(); await session.closed; } finally { clearTimeout(force); }
    })() : Promise.resolve();
    return this.stopping;
  }
}
