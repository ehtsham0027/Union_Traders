"""Local HTTP interface. Set OCR_API_TOKEN and bind to a private interface."""
import hmac
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from threading import BoundedSemaphore
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from pdfminer.pdfexceptions import PDFException
from buildtrack_ocr import process_pdf, TESSERACT

app = FastAPI(title='BuildTrack OCR', version='2.4.0')
slots = BoundedSemaphore(1)
MAX_BYTES = 25 * 1024 * 1024

@app.get('/health')
def health():
    if not shutil.which(TESSERACT):
        raise HTTPException(503, 'Tesseract executable is unavailable')
    return {'status': 'ok', 'engine': 'BuildTrack OCR 2.4.0 / Tesseract + native PDF tables', 'auto_post_allowed': False, 'supported_document_types': ['purchase_order', 'supplier_ledger', 'quoted_price', 'comparative_statement']}

@app.post('/ocr')
def ocr(file: UploadFile = File(...), x_ocr_token: str = Header(default='')):
    token = os.environ.get('OCR_API_TOKEN', '')
    if not token:
        raise HTTPException(503, 'OCR_API_TOKEN is not configured')
    if not hmac.compare_digest(x_ocr_token.encode('utf-8'), token.encode('utf-8')):
        raise HTTPException(401, 'Unauthorized')
    if not slots.acquire(blocking=False):
        raise HTTPException(429, 'OCR engine busy; retry later')
    try:
        with tempfile.TemporaryDirectory(prefix='buildtrack-') as tmp:
            path = Path(tmp) / 'document.pdf'
            first = file.file.read(1024)
            if b'%PDF-' not in first:
                raise HTTPException(415, 'A valid PDF is required')
            total = len(first)
            with path.open('wb') as dest:
                dest.write(first)
                while block := file.file.read(1024 * 1024):
                    total += len(block)
                    if total > MAX_BYTES:
                        raise HTTPException(413, 'PDF exceeds 25 MiB')
                    dest.write(block)
            try:
                result = process_pdf(path)
            except (PDFException, ValueError):
                raise HTTPException(422, 'Invalid, encrypted, or unsupported PDF') from None
            except subprocess.TimeoutExpired:
                raise HTTPException(504, 'OCR processing timed out') from None
            except (OSError, subprocess.CalledProcessError):
                raise HTTPException(503, 'OCR runtime error') from None
            result['file'] = (file.filename or 'document.pdf').replace('\\', '/').split('/')[-1]
            return result
    finally:
        slots.release()
        file.file.close()
