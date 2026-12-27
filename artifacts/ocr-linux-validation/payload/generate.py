import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import pdfplumber
from test_stdio_worker import ledger_pdf

root = Path(__file__).resolve().parent
image = Image.new('RGB', (1200, 1500), 'white')
draw = ImageDraw.Draw(image)
font = ImageFont.load_default(size=38)
for i, text in enumerate(['SYNTHETIC OCR TEST', 'PURCHASE ORDER', 'Quantity: 25', 'Unit Price: 120.01', 'Total Amount: 3000.25']):
    draw.text((80, 100+i*90), text, font=font, fill='black')
path = root/'scan.pdf'
image.save(path, 'PDF', resolution=150)
with pdfplumber.open(path) as pdf:
    assert len(pdf.pages) == 1 and not pdf.pages[0].extract_text()
    assert len(pdf.pages[0].images) == 1
ledger_pdf(root/'ledger.pdf')
print(json.dumps({'image_only_pdf': True, 'pages': 1, 'pixels': 1800000, 'pdf_bytes': path.stat().st_size}))
