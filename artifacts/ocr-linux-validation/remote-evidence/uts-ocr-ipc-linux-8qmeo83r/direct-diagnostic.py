"""Synthetic-only diagnostic; no application/environment/database imports."""
from pathlib import Path
import json
import tempfile
import cv2
from buildtrack_ocr import process_pdf

root=Path(__file__).resolve().parent
assert cv2.getNumThreads()==1
print('OPENCV_THREADS',cv2.getNumThreads(),flush=True)
with tempfile.TemporaryDirectory(prefix='direct-',dir=root/'tmp') as tmp:
    tempfile.tempdir=tmp
    result=process_pdf(root/'scan.pdf')
    print(json.dumps(result,ensure_ascii=False))
