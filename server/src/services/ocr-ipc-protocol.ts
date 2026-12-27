export const IPC_VERSION = 1;
export const IPC_HEADER_LIMIT = 8 * 1024;
export const IPC_PDF_LIMIT = 25 * 1024 * 1024;
export const IPC_RESULT_LIMIT = 10 * 1024 * 1024;
export type IpcType = 'hello' | 'ping' | 'pong' | 'extract' | 'result' | 'error' | 'shutdown';
export type IpcHeader = {
  version: 1; type: IpcType; id: string; generation: string; bytes: number;
  token?: string; fileName?: string; status?: number;
};
export class OcrIpcError extends Error {
  constructor(public status = 503) { super('Local OCR transport failed.'); }
}

function validate(value: unknown, direction: 'requests' | 'responses'): IpcHeader {
  const h = value as IpcHeader;
  const allowed = direction === 'requests' ? ['ping', 'extract', 'shutdown'] : ['hello', 'pong', 'result', 'error'];
  if (!h || typeof h !== 'object' || Array.isArray(h) || h.version !== IPC_VERSION || !allowed.includes(h.type)
    || typeof h.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(h.id)
    || typeof h.generation !== 'string' || !/^[a-f0-9]{32}$/.test(h.generation)
    || !Number.isSafeInteger(h.bytes) || h.bytes < 0
    || h.bytes > (h.type === 'extract' ? IPC_PDF_LIMIT : h.type === 'result' ? IPC_RESULT_LIMIT : 0)
    || (h.token !== undefined && (typeof h.token !== 'string' || h.token.length > 128))
    || (h.fileName !== undefined && (typeof h.fileName !== 'string' || h.fileName.length > 255))
    || (h.type === 'error' && ![400, 401, 413, 415, 422, 429, 502, 503, 504].includes(h.status!))) throw new OcrIpcError(502);
  return h;
}

export function frameHeader(header: IpcHeader): Buffer {
  validate(header, ['ping', 'extract', 'shutdown'].includes(header.type) ? 'requests' : 'responses');
  const json = Buffer.from(JSON.stringify(header), 'utf8');
  if (!json.length || json.length > IPC_HEADER_LIMIT) throw new OcrIpcError(502);
  const prefix = Buffer.alloc(4); prefix.writeUInt32BE(json.length);
  return Buffer.concat([prefix, json]);
}

/** Allocates only validated, bounded header/payload buffers. Never accumulates arbitrary chunks. */
export class IpcDecoder {
  private target: Buffer = Buffer.alloc(4);
  private offset = 0;
  private phase: 'length' | 'header' | 'payload' = 'length';
  private header?: IpcHeader;
  constructor(private direction: 'requests' | 'responses', private receive: (header: IpcHeader, payload: Buffer) => void) {}
  push(chunk: Buffer): void {
    let at = 0;
    while (at < chunk.length) {
      const count = Math.min(chunk.length - at, this.target.length - this.offset);
      chunk.copy(this.target, this.offset, at, at + count); at += count; this.offset += count;
      if (this.offset !== this.target.length) continue;
      if (this.phase === 'length') {
        const size = this.target.readUInt32BE();
        if (!size || size > IPC_HEADER_LIMIT) throw new OcrIpcError(502);
        this.target = Buffer.alloc(size); this.offset = 0; this.phase = 'header';
      } else if (this.phase === 'header') {
        try { this.header = validate(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(this.target)), this.direction); }
        catch { throw new OcrIpcError(502); }
        if (this.header.bytes) { this.target = Buffer.alloc(this.header.bytes); this.offset = 0; this.phase = 'payload'; }
        else this.complete(Buffer.alloc(0));
      } else this.complete(this.target);
    }
  }
  private complete(payload: Buffer): void {
    const header = this.header!;
    this.target = Buffer.alloc(4); this.offset = 0; this.phase = 'length'; this.header = undefined;
    this.receive(header, payload);
  }
  end(): void { if (this.phase !== 'length' || this.offset) throw new OcrIpcError(502); }
}
