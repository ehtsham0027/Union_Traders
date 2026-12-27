// Synthetic pipe peer; never imports the application or opens a database/socket.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const generation = process.env.OCR_IPC_GENERATION;
const mode = process.env.OCR_IPC_FIXTURE || 'normal';
function send(type, id, payload = Buffer.alloc(0), extra = {}) {
  const h = Buffer.from(JSON.stringify({ version: 1, type, id, generation, bytes: payload.length, ...extra }));
  const n = Buffer.alloc(4); n.writeUInt32BE(h.length);
  const frame = Buffer.concat([n, h, payload]);
  if (mode === 'fragment') { for (let i = 0; i < frame.length; i += 7) process.stdout.write(frame.subarray(i, i + 7)); }
  else process.stdout.write(frame);
}
if (mode !== 'nohello') send('hello', 'hello');
let input = Buffer.alloc(0);
let pending;
let remaining = 0;
process.stdin.on('data', chunk => {
  input = Buffer.concat([input, chunk]);
  while (true) {
    if (pending) {
      const consumed = Math.min(remaining, input.length);
      input = input.subarray(consumed); remaining -= consumed;
      if (remaining) return;
      const header = pending; pending = undefined; receive(header); continue;
    }
    if (input.length < 4) return;
    const length = input.readUInt32BE(); if (input.length < 4 + length) return;
    pending = JSON.parse(input.subarray(4, 4 + length)); remaining = pending.bytes;
    input = input.subarray(4 + length);
  }
});
function receive(h) {
    if (h.token !== process.env.OCR_API_TOKEN) { send('error', h.id, undefined, { status: 401 }); return; }
    if (h.type === 'ping') { send('pong', mode === 'badpong' ? 'wrong' : h.id); return; }
    if (h.type !== 'extract') return;
    if (mode === 'hang') return;
    if (mode === 'eof') { process.exit(0); }
    if (mode === 'fork-hang') {
      const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore', windowsHide: true });
      writeFileSync(join(process.env.OCR_IPC_SCRATCH, 'child.pid'), String(child.pid));
      return;
    }
    if (mode === 'crash') { process.exit(2); }
    if (mode === 'noise') { process.stdout.write('THIS IS NOT A FRAME'); return; }
    if (mode === 'partial') { process.stdout.write(Buffer.from([0, 0])); process.exit(); }
    if (mode === 'error422' || mode === 'wrong-token') { send('error', h.id, undefined, { status: mode === 'error422' ? 422 : 401 }); return; }
    if (mode === 'stderr-secret') process.stderr.write(process.env.OCR_API_TOKEN + '\nPRIVATE DOCUMENT CONTENT\n');
    if (mode === 'oversize') { const head = Buffer.from(JSON.stringify({ ...h, type: 'result', token: undefined, bytes: 10485761 })); const n = Buffer.alloc(4); n.writeUInt32BE(head.length); process.stdout.write(Buffer.concat([n, head])); return; }
    const result = mode === 'badjson' ? Buffer.from('{') : Buffer.from(JSON.stringify({ document: { rows: [], metadata: { label: 'اردو / café', money: '9007199254740993.01' } }, pages: [], manual_review_required: mode !== 'unsafe', auto_post_allowed: mode === 'unsafe' }));
    const deliver = () => {
      send('result', mode === 'wrong-id' ? 'wrong' : h.id, result, mode === 'wrong-generation' ? { generation: 'a'.repeat(32) } : {});
      if (mode === 'duplicate') send('result', h.id, result);
    };
    if (mode === 'slow') setTimeout(deliver, 200); else deliver();
}
process.stdin.on('end', () => process.exit(0));
