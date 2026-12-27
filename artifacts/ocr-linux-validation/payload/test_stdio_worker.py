"""Permanent pipe boundary and real-engine parity tests; no application/database access.

Run with the configured OCR Python: python -m unittest -v test_stdio_worker
"""
import copy
import io
import json
import os
import queue
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import stdio_worker as ipc

ROOT = Path(__file__).resolve().parent
TESSERACT = os.environ.get('TESSERACT_CMD') or ('C:/Program Files/Tesseract-OCR/tesseract.exe' if os.name == 'nt' else 'tesseract')
os.environ.update(TESSERACT_CMD=TESSERACT, OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', OMP_THREAD_LIMIT='1')
GENERATION = 'a' * 32
TOKEN = 'b' * 64  # Synthetic, per-test channel credential.


def frame(kind='ping', request_id='test', payload=b'', **extra):
    h = {'version': 1, 'type': kind, 'id': request_id, 'generation': GENERATION, 'bytes': len(payload), 'token': TOKEN, **extra}
    raw = json.dumps(h).encode('utf-8')
    return struct.pack('!I', len(raw)) + raw + payload


class Worker:
    def __init__(self):
        self.scratch = Path(tempfile.mkdtemp(prefix='uts-ocr-ipc-'))
        self.process = subprocess.Popen([sys.executable, '-u', str(ROOT / 'stdio_worker.py')], cwd=ROOT,
                                        env=dict(os.environ, OCR_API_TOKEN=TOKEN, OCR_IPC_GENERATION=GENERATION, OCR_IPC_SCRATCH=str(self.scratch)),
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.responses = queue.Queue()
        self.errors = bytearray()
        def read():
            try:
                while True:
                    prefix = ipc.read_exact(self.process.stdout, 4, allow_eof=True)
                    if prefix is None:
                        return
                    size = struct.unpack('!I', prefix)[0]
                    assert 0 < size <= ipc.HEADER_LIMIT
                    header = json.loads(ipc.read_exact(self.process.stdout, size))
                    assert 0 <= header['bytes'] <= ipc.RESULT_LIMIT
                    self.responses.put((header, bytes(ipc.read_exact(self.process.stdout, header['bytes']))))
            except BaseException as e:
                self.responses.put(e)
        def stderr():
            while chunk := self.process.stderr.read(1024):
                self.errors.extend(chunk[:max(0, 4096 - len(self.errors))])
        self.reader = threading.Thread(target=read, daemon=True); self.reader.start()
        self.diagnostics = threading.Thread(target=stderr, daemon=True); self.diagnostics.start()
        try:
            hello, _ = self.read(timeout=35)
            assert hello['type'] == 'hello' and hello['generation'] == GENERATION
            self.send(frame()); pong, _ = self.read(timeout=5); assert pong['type'] == 'pong'
        except BaseException:
            self.close()
            raise

    def send(self, data):
        self.process.stdin.write(data); self.process.stdin.flush()

    def read(self, timeout=180):
        result = self.responses.get(timeout=timeout)
        if isinstance(result, BaseException):
            raise result
        return result

    def extract(self, path, name=None):
        self.send(frame('extract', payload=path.read_bytes(), fileName=name or path.name))
        header, payload = self.read()
        assert header['type'] == 'result', header
        return json.loads(payload)

    def close(self):
        if not self.process.stdin.closed:
            try: self.process.stdin.close()
            except BrokenPipeError: pass
        try:
            self.process.wait(timeout=12)
        except subprocess.TimeoutExpired:
            self.process.kill(); self.process.wait(timeout=5)
            raise
        self.reader.join(timeout=2); self.diagnostics.join(timeout=2)
        self.process.stdout.close(); self.process.stderr.close()


def ledger_pdf(path):
    """Small synthetic native table with exact values, not customer/master data."""
    xs = [25, 90, 155, 300, 355, 465, 510, 555, 590]
    ys = [730, 700, 670, 640]
    lines = ['BT /F1 10 Tf 25 790 Td (Supplier: Synthetic Supplier) Tj ET']
    for x in xs: lines.append(f'{x} 640 m {x} 730 l S')
    for y in ys: lines.append(f'25 {y} m 590 {y} l S')
    rows = [['Date', 'Type', 'Description', 'Bill #', 'Site', 'Debit', 'Credit', 'Balance'],
            ['27/12/2026', 'PURCHASE', 'Synthetic work', '-', 'Test', '100.01', '-', '100.01'],
            ['27/12/2026', 'PAYMENT', 'Synthetic cash', '-', 'Test', '-', '25.00', '75.01']]
    for row, y in zip(rows, ys):
        for value, x in zip(row, xs): lines.append(f'BT /F1 7 Tf 1 0 0 1 {x+2} {y-18} Tm ({value}) Tj ET')
    stream = '\n'.join(lines).encode('ascii')
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
               b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
               b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream']
    output = bytearray(b'%PDF-1.4\n'); offsets = [0]
    for number, obj in enumerate(objects, 1):
        offsets.append(len(output)); output.extend(f'{number} 0 obj\n'.encode()+obj+b'\nendobj\n')
    start = len(output); output.extend(f'xref\n0 {len(objects)+1}\n0000000000 65535 f \n'.encode())
    for offset in offsets[1:]: output.extend(f'{offset:010d} 00000 n \n'.encode())
    output.extend(f'trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'.encode()); path.write_bytes(output)


def process_tree(parent):
    """Observe only the test worker's descendants, without psutil dependencies."""
    entries = []
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes as w
        class Entry(ctypes.Structure):
            _fields_ = [('size', w.DWORD), ('usage', w.DWORD), ('pid', w.DWORD), ('heap', ctypes.c_size_t),
                        ('module', w.DWORD), ('threads', w.DWORD), ('parent', w.DWORD), ('priority', w.LONG),
                        ('flags', w.DWORD), ('name', w.WCHAR * 260)]
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.CreateToolhelp32Snapshot.argtypes = [w.DWORD, w.DWORD]; kernel.CreateToolhelp32Snapshot.restype = w.HANDLE
        kernel.Process32FirstW.argtypes = [w.HANDLE, ctypes.POINTER(Entry)]; kernel.Process32FirstW.restype = w.BOOL
        kernel.Process32NextW.argtypes = [w.HANDLE, ctypes.POINTER(Entry)]; kernel.Process32NextW.restype = w.BOOL
        kernel.CloseHandle.argtypes = [w.HANDLE]
        snapshot = kernel.CreateToolhelp32Snapshot(2, 0)
        try:
            e = Entry(); e.size = ctypes.sizeof(e)
            more = kernel.Process32FirstW(snapshot, ctypes.byref(e))
            while more:
                entries.append((e.pid, e.parent, e.name.lower()))
                more = kernel.Process32NextW(snapshot, ctypes.byref(e))
        finally:
            kernel.CloseHandle(snapshot)
    else:
        for p in Path('/proc').glob('[0-9]*'):
            try:
                name, rest = (p/'stat').read_text().split(') ', 1)
                entries.append((int(p.name), int(rest.split()[1]), name.split('(', 1)[1]))
            except (OSError, ValueError):
                continue
    tree = {parent}
    while True:
        added = {pid for pid, ppid, _ in entries if ppid in tree} - tree
        if not added:
            break
        tree.update(added)
    return [(pid, name) for pid, _, name in entries if pid in tree and pid != parent]


def running(pid):
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes as w
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]; kernel.OpenProcess.restype = w.HANDLE
        kernel.GetExitCodeProcess.argtypes = [w.HANDLE, ctypes.POINTER(w.DWORD)]
        kernel.CloseHandle.argtypes = [w.HANDLE]
        handle = kernel.OpenProcess(0x1000, False, pid)
        if not handle:
            return False
        try:
            code = w.DWORD(); kernel.GetExitCodeProcess(handle, ctypes.byref(code))
            return code.value == 259
        finally:
            kernel.CloseHandle(handle)
    try:
        return (Path('/proc')/str(pid)/'stat').read_text().split(') ', 1)[1].split()[0] != 'Z'
    except OSError:
        return False


class ProtocolTests(unittest.TestCase):
    def test_fragmented_and_coalesced_frames(self):
        class Fragmented(io.BytesIO):
            def readinto(self, b): return super().readinto(b[:1])
        stream = Fragmented(frame() + frame('extract', payload=b'%PDF-\x00\n', fileName='café.pdf'))
        self.assertEqual(ipc.read_frame(stream)[0]['type'], 'ping')
        h, payload = ipc.read_frame(stream); self.assertEqual(h['fileName'], 'café.pdf'); self.assertEqual(payload, b'%PDF-\x00\n')
        self.assertIsNone(ipc.read_frame(stream))

    def test_lengths_invalid_headers_and_truncation_fail_before_payload(self):
        for n in [0, 8193, 0xffffffff]:
            with self.assertRaises(ipc.ProtocolError): ipc.read_frame(io.BytesIO(struct.pack('!I', n)))
        for extra in [{'version': 2}, {'bytes': -1}, {'bytes': True}, {'bytes': 26214401}, {'type': 'unknown'}, {'generation': 'wrong'}, {'id': '../path'}]:
            with self.assertRaises(ipc.ProtocolError): ipc.read_frame(io.BytesIO(frame(**extra)))
        for data in [b'\0', frame()[:-1], b'\0\0\0\1\xff']:
            with self.assertRaises(ipc.ProtocolError): ipc.read_frame(io.BytesIO(data))

    def test_result_serialization_is_bounded_and_keeps_financial_strings(self):
        value = {'money': '9007199254740993.01', 'label': 'اردو'}
        self.assertEqual(json.loads(ipc.json_payload(value)), value)
        with patch.object(ipc, 'RESULT_LIMIT', 10):
            with self.assertRaises(ipc.ProtocolError): ipc.json_payload(value)
        with self.assertRaises(ValueError): ipc.json_payload({'number': float('nan')})


class NativeWorkerTests(unittest.TestCase):
    def test_authentication_errors_invalid_pdf_and_private_cleanup(self):
        worker = Worker()
        try:
            for extra in [{'token': ''}, {'token': 'wrong'}, {'generation': 'c' * 32}]:
                worker.send(frame(**extra)); h, _ = worker.read(); self.assertEqual(h['status'], 401)
            worker.send(frame('extract', payload=b'invalid')); h, _ = worker.read(); self.assertEqual(h['status'], 415)
            worker.send(frame('extract', payload=b'%PDF-1.7 broken')); h, _ = worker.read(); self.assertEqual(h['status'], 422)
            worker.send(frame()); h, _ = worker.read(); self.assertEqual(h['type'], 'pong')
        finally:
            worker.close()
        self.assertFalse(worker.scratch.exists())
        self.assertNotIn(TOKEN.encode(), worker.errors)

    def test_scanned_pdf_and_engine_parity_for_all_document_paths(self):
        from PIL import Image, ImageDraw, ImageFont
        from buildtrack_ocr import process_pdf
        import pdfplumber
        worker = Worker()
        try:
            with tempfile.TemporaryDirectory(prefix='uts-ocr-fixtures-') as tmp:
                scan = Path(tmp) / 'scanned.pdf'
                image = Image.new('RGB', (1400, 1800), 'white'); draw = ImageDraw.Draw(image); font = ImageFont.load_default(size=38)
                for i, text in enumerate(['UNION TRADERS', 'PURCHASE ORDER', 'PO Number: OCR-TEST-001', 'Total Amount: 3000.00']): draw.text((100, 100+i*85), text, font=font, fill='black')
                image.save(scan, 'PDF', resolution=150)
                with pdfplumber.open(scan) as p: self.assertFalse(p.pages[0].extract_text())
                ledger = Path(tmp) / 'ledger.pdf'; ledger_pdf(ledger)
                blank = Path(tmp) / 'blank.pdf'; Image.new('RGB', (250, 350), 'white').save(blank, 'PDF')
                paths = [scan, ledger, blank, ROOT/'test_samples/Purchase Order (35).pdf', ROOT/'test_samples/Quoted Price (3).pdf', ROOT/'test_samples/Comparative Statement (38).pdf']
                types = set()
                for path in paths:
                    with self.subTest(file=path.name):
                        expected = process_pdf(path)
                        actual = worker.extract(path, '../café.pdf')
                        self.assertEqual(actual['file'], 'café.pdf')
                        self.assertIs(actual['manual_review_required'], True); self.assertIs(actual['auto_post_allowed'], False)
                        types.update(p['type'] for p in actual['pages'])
                        expected.pop('elapsed_seconds'); actual.pop('elapsed_seconds'); expected.pop('file'); actual.pop('file')
                        self.assertEqual(actual, expected)
                        if path == scan: self.assertIn('3000.00', actual['pages'][0]['raw_text'])
                        if path == ledger: self.assertEqual(actual['pages'][0]['calculated_totals']['net_debit_minus_credit'], '75.01')
                self.assertTrue({'supplier_ledger', 'purchase_order', 'quoted_price', 'comparative_statement', 'unknown'}.issubset(types))
        finally:
            worker.close()
        self.assertFalse(worker.scratch.exists())

    def test_busy_and_parent_eof_during_processing(self):
        worker = Worker()
        observed = []
        try:
            worker.send(frame('extract', request_id='first', payload=(ROOT/'test_samples/Purchase Order (35).pdf').read_bytes()))
            worker.send(frame('extract', request_id='second', payload=b'%PDF-1.7 busy'))
            h, _ = worker.read(); self.assertEqual(h['id'], 'second'); self.assertEqual(h['status'], 429)
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline and not observed:
                observed = [pid for pid, name in process_tree(worker.process.pid) if 'tesseract' in name]
                time.sleep(.02)
            self.assertTrue(observed, 'Must observe an actual owned Tesseract process before testing parent EOF')
            self.assertTrue(any(worker.scratch.rglob('*.png')), 'Engine crop scratch must stay inside the owned session root')
        finally:
            worker.close()  # EOF must stop processing, descendants and remove private scratch.
        deadline = time.monotonic() + 5
        while any(running(pid) for pid in observed) and time.monotonic() < deadline:
            time.sleep(.02)
        self.assertFalse(any(running(pid) for pid in observed))
        self.assertFalse(worker.scratch.exists())

    def test_malformed_or_incomplete_channel_exits(self):
        for data in [b'\0\0\x20\x01', b'\0\0\0\1\xff', frame('extract', payload=b'%PDF-1.7')[:-3]]:
            worker = Worker()
            worker.send(data); worker.close()
            self.assertFalse(worker.scratch.exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
