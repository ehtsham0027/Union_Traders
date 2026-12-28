import sys,zlib
from pathlib import Path
sys.path.insert(0,str(Path.cwd()/'BuildTrack_OCR_V2_4_FINAL'))
from test_light_header_po import synthetic_po
image=synthetic_po()
pixels=zlib.compress(image.tobytes())
w,h=image.size
content=f'q {w} 0 0 {h} 0 0 cm /Im0 Do Q'.encode()
objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
 f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>'.encode(),
 f'<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length {len(pixels)} >>\nstream\n'.encode()+pixels+b'\nendstream',
 f'<< /Length {len(content)} >>\nstream\n'.encode()+content+b'\nendstream']
pdf=bytearray(b'%PDF-1.4\n');offsets=[0]
for i,obj in enumerate(objects,1):
 offsets.append(len(pdf));pdf.extend(f'{i} 0 obj\n'.encode()+obj+b'\nendobj\n')
xref=len(pdf);pdf.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode())
for off in offsets[1:]:pdf.extend(f'{off:010d} 00000 n \n'.encode())
pdf.extend(f'trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode())
out=Path('artifacts/ocr-light-header/synthetic-light-header.pdf');out.write_bytes(pdf)
import buildtrack_ocr as e
with e.pdfplumber.open(out) as p:
 gray,source,_=e.page_image(p.pages[0]);assert source=='embedded_image'
print({'bytes':len(pdf),'source':source,'image_size':gray.shape})
