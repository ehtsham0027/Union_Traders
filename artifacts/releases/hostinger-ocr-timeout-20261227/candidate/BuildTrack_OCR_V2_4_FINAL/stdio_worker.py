"""Private, versioned Node/Python pipe transport. Extraction remains in process_pdf."""
import hmac
import io
import json
import os
import queue
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

HEADER_LIMIT = 8 * 1024
PDF_LIMIT = 25 * 1024 * 1024
RESULT_LIMIT = 10 * 1024 * 1024


class ProtocolError(Exception):
    pass


def read_exact(stream, size, allow_eof=False):
    data = bytearray(size)
    view = memoryview(data)
    at = 0
    while at < size:
        count = stream.readinto(view[at:])
        if not count:
            if not at and allow_eof:
                return None
            raise ProtocolError('Truncated frame')
        at += count
    return data


def read_frame(stream):
    prefix = read_exact(stream, 4, allow_eof=True)
    if prefix is None:
        return None
    length = struct.unpack('!I', prefix)[0]
    if not 0 < length <= HEADER_LIMIT:
        raise ProtocolError('Invalid header length')
    try:
        h = json.loads(read_exact(stream, length).decode('utf-8'))
    except (UnicodeError, ValueError):
        raise ProtocolError('Invalid header') from None
    if (not isinstance(h, dict) or type(h.get('version')) is not int or h['version'] != 1
            or h.get('type') not in ('ping', 'extract', 'shutdown')
            or not isinstance(h.get('id'), str) or not re.fullmatch(r'[a-zA-Z0-9-]{1,80}', h['id'])
            or not isinstance(h.get('generation'), str) or not re.fullmatch(r'[a-f0-9]{32}', h['generation'])
            or type(h.get('bytes')) is not int or h['bytes'] < 0
            or h['bytes'] > (PDF_LIMIT if h['type'] == 'extract' else 0)
            or ('token' in h and (not isinstance(h['token'], str) or len(h['token']) > 128))
            or ('fileName' in h and (not isinstance(h['fileName'], str) or len(h['fileName']) > 255))):
        raise ProtocolError('Invalid frame')
    return h, read_exact(stream, h['bytes'])


def json_payload(result):
    """Bound serialization as well as reception; preserve financial strings and UTF-8."""
    output = io.BytesIO()
    for text in json.JSONEncoder(ensure_ascii=False, allow_nan=False, separators=(',', ':')).iterencode(result):
        chunk = text.encode('utf-8')
        if output.tell() + len(chunk) > RESULT_LIMIT:
            raise ProtocolError('Result too large')
        output.write(chunk)
    return output.getvalue()


def safe_scratch():
    root = Path(os.environ['OCR_IPC_SCRATCH'])
    if root.is_symlink() or not root.is_dir() or not root.name.startswith('uts-ocr-ipc-'):
        raise ProtocolError('Invalid private scratch directory')
    if os.name != 'nt' and (root.stat().st_uid != os.getuid() or root.stat().st_mode & 0o077):
        raise ProtocolError('Scratch directory is not private')
    return root


def cleanup(root):
    for attempt in range(5):
        try:
            shutil.rmtree(root)
            return
        except FileNotFoundError:
            return
        except OSError:
            time.sleep(.1 * (attempt + 1))
    # Never include paths or document contents in diagnostics.
    sys.stderr.write('OCR private scratch cleanup failed.\n')


def windows_supervisor(root):
    """Keep a kill-on-close Job Object outside the processing child.

    If Node dies, the processing child observes pipe EOF and exits. This supervisor
    then kills all job descendants, waits for handles to close and removes scratch.
    A force-killed supervisor also closes the job handle in the Windows kernel.
    """
    import ctypes
    from ctypes import wintypes as w

    class Basic(ctypes.Structure):
        _fields_ = [('process_time', ctypes.c_longlong), ('job_time', ctypes.c_longlong), ('flags', w.DWORD),
                    ('min_set', ctypes.c_size_t), ('max_set', ctypes.c_size_t), ('active', w.DWORD),
                    ('affinity', ctypes.c_size_t), ('priority', w.DWORD), ('scheduling', w.DWORD)]

    class Counters(ctypes.Structure):
        _fields_ = [(name, ctypes.c_ulonglong) for name in ('read_ops', 'write_ops', 'other_ops', 'read_bytes', 'write_bytes', 'other_bytes')]

    class Extended(ctypes.Structure):
        _fields_ = [('basic', Basic), ('io', Counters), ('process_memory', ctypes.c_size_t), ('job_memory', ctypes.c_size_t),
                    ('peak_process', ctypes.c_size_t), ('peak_job', ctypes.c_size_t)]

    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateJobObjectW.argtypes = [ctypes.c_void_p, w.LPCWSTR]; kernel.CreateJobObjectW.restype = w.HANDLE
    kernel.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD]; kernel.SetInformationJobObject.restype = w.BOOL
    kernel.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]; kernel.AssignProcessToJobObject.restype = w.BOOL
    kernel.TerminateJobObject.argtypes = [w.HANDLE, w.UINT]; kernel.TerminateJobObject.restype = w.BOOL
    kernel.CloseHandle.argtypes = [w.HANDLE]; kernel.CloseHandle.restype = w.BOOL
    job = kernel.CreateJobObjectW(None, None)
    if not job:
        raise ProtocolError('Cannot create Windows process job')
    child = None
    try:
        limits = Extended(); limits.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not kernel.SetInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits)):
            raise ProtocolError('Cannot protect Windows process job')
        # Child does not load OCR or spawn Tesseract until assignment is confirmed.
        child = subprocess.Popen([sys.executable, '-u', str(Path(__file__).resolve()), '--job-child'],
                                 stdin=sys.stdin.buffer, stdout=sys.stdout.buffer, stderr=sys.stderr)
        if not kernel.AssignProcessToJobObject(job, w.HANDLE(int(child._handle))):
            child.kill(); child.wait()
            raise ProtocolError('Cannot assign Windows process job')
        (root / '.job-ready').touch(mode=0o600, exist_ok=False)
        return child.wait()
    finally:
        kernel.TerminateJobObject(job, 1)
        kernel.CloseHandle(job)
        if child:
            child.wait()
        cleanup(root)


def serve(protocol, root):
    token = os.environ.get('OCR_API_TOKEN', '')
    generation = os.environ.get('OCR_IPC_GENERATION', '')
    if not re.fullmatch(r'[a-f0-9]{64}', token) or not re.fullmatch(r'[a-f0-9]{32}', generation):
        raise ProtocolError('Missing private channel credentials')
    if os.name != 'nt' and os.getpgrp() != os.getpid():
        os.setsid()  # Own only this worker and its Tesseract descendants.
    from buildtrack_ocr import process_pdf, TESSERACT
    from pdfminer.pdfexceptions import PDFException
    from pdfplumber.utils.exceptions import PdfminerException
    if not shutil.which(TESSERACT):
        raise ProtocolError('Tesseract unavailable')
    languages = subprocess.run([TESSERACT, '--list-langs'], capture_output=True, text=True, check=True, timeout=10)
    if 'eng' not in languages.stdout.split():
        raise ProtocolError('English trained data unavailable')
    output_lock = threading.Lock()
    busy = threading.Event()
    jobs = queue.Queue(maxsize=1)

    def send(kind, request_id, payload=b'', status=None):
        h = {'version': 1, 'type': kind, 'id': request_id, 'generation': generation, 'bytes': len(payload)}
        if status is not None:
            h['status'] = status
        header = json.dumps(h, separators=(',', ':')).encode('utf-8')
        with output_lock:
            protocol.write(struct.pack('!I', len(header))); protocol.write(header)
            if payload:
                protocol.write(payload)
            protocol.flush()

    def abort():
        if os.name == 'nt':
            os._exit(1)  # Supervisor kills the job descendants and cleans scratch.
        cleanup(root)
        os.killpg(os.getpgrp(), 9)

    def reader():
        try:
            while True:
                frame = read_frame(sys.stdin.buffer)
                if frame is None:
                    if busy.is_set():
                        abort()
                    jobs.put_nowait(None)
                    return
                h, payload = frame
                if h['generation'] != generation or not hmac.compare_digest(h.get('token', '').encode('utf-8'), token.encode('utf-8')):
                    send('error', h['id'], status=401)
                    continue
                if h['type'] == 'shutdown':
                    if busy.is_set():
                        abort()
                    jobs.put_nowait(None)
                    return
                if h['type'] == 'ping':
                    send('pong', h['id'])
                    continue
                if busy.is_set():
                    send('error', h['id'], status=429)
                    continue
                busy.set(); jobs.put_nowait((h, payload))
        except BaseException:
            # Truncation, pipe failures and malformed frames cannot be resynchronized.
            abort()

    def extract(h, payload):
        try:
            if not payload or b'%PDF-' not in payload[:1024]:
                return 'error', b'', 415
            with tempfile.TemporaryDirectory(prefix='job-', dir=root) as tmp:
                path = Path(tmp) / 'document.pdf'
                fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                with os.fdopen(fd, 'wb') as f:
                    f.write(payload)
                del payload
                result = process_pdf(path)
                if result.get('manual_review_required') is not True or result.get('auto_post_allowed') is not False:
                    return 'error', b'', 502
                result['file'] = h.get('fileName', 'document.pdf').replace('\\', '/').split('/')[-1]
                return 'result', json_payload(result), None
        except (PDFException, PdfminerException, ValueError):
            return 'error', b'', 422
        except subprocess.TimeoutExpired:
            return 'error', b'', 504
        except (OSError, subprocess.CalledProcessError):
            return 'error', b'', 503
        except ProtocolError:
            return 'error', b'', 502
        except Exception:
            return 'error', b'', 503

    send('hello', 'hello')
    threading.Thread(target=reader, daemon=True).start()
    while True:
        job = jobs.get()
        if job is None:
            return
        h, payload = job
        kind, body, status = extract(h, payload)
        del payload, job
        # Finish processing and temporary-file cleanup before advertising completion.
        # A client may submit its next job as soon as the response reaches its pipe.
        busy.clear()
        send(kind, h['id'], body, status)


def main():
    root = safe_scratch()
    # The unchanged engine creates its own crop/listing temporary directories.
    # Keep those, and native child scratch, inside the same owned cleanup scope.
    tempfile.tempdir = str(root)
    os.environ.update(TMPDIR=str(root), TEMP=str(root), TMP=str(root))
    if os.name == 'nt':
        import msvcrt
        msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)
        msvcrt.setmode(sys.stdout.fileno(), os.O_BINARY)
        if '--job-child' not in sys.argv:
            return windows_supervisor(root)
        deadline = time.monotonic() + 10
        while not (root / '.job-ready').exists():
            if time.monotonic() > deadline:
                raise ProtocolError('Windows process protection unavailable')
            time.sleep(.01)
    # Preserve a private protocol descriptor; redirect all normal stdout, including
    # native-library/import diagnostics, to stderr before importing the OCR engine.
    protocol = os.fdopen(os.dup(sys.stdout.fileno()), 'wb', buffering=0)
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    sys.stdout = sys.stderr
    try:
        serve(protocol, root)
        return 0
    finally:
        protocol.close()
        if os.name != 'nt':
            cleanup(root)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        sys.stderr.write('Private OCR worker failed; verify runtime dependencies and channel configuration.\n')
        sys.exit(1)
