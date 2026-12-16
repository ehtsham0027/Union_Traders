"""Independent inspection of synthetic PDFs saved by Studio browser acceptance.
Test-only PDFium/Pillow from the existing OCR environment; no production dependency.
"""
import json
import sys
from pathlib import Path
import pypdfium2 as pdfium
from PIL import ImageChops

root = Path(sys.argv[1]).resolve()
results = []
for name in ['baseline-proposed.pdf', 'editor-multipage.pdf', 'reapplication-proposed.pdf']:
    file = root / name
    pdf = pdfium.PdfDocument(str(file))
    assert 0 < len(pdf) <= 100, name
    text, rasters = '', []
    for index, page in enumerate(pdf):
        width, height = page.get_size()
        textpage = page.get_textpage()
        text += textpage.get_text_range()
        for i in range(textpage.count_chars()):
            if not textpage.get_text_range(i, 1).strip():
                continue
            x0, y0, x1, y1 = textpage.get_charbox(i)
            assert -.1 <= x0 <= x1 <= width + .1, (name, index, i, 'horizontal clipping')
            assert -.1 <= y0 <= y1 <= height + .1, (name, index, i, 'vertical clipping')
        if index in {0, len(pdf)//2, len(pdf)-1}:
            image = page.render(scale=1).to_pil().convert('RGB')
            ink = ImageChops.difference(image, image.copy().point(lambda _: 255)).getbbox()
            assert ink, (name, index, 'blank page')
            target = f'{file.stem}-page-{index+1}.png'
            image.save(root / target)
            rasters.append(target)
        textpage.close()
        page.close()
    if name == 'editor-multipage.pdf':
        assert len(pdf) > 1
        for row in range(1, 101):
            assert f'Synthetic row {row}:' in text, (name, 'missing row', row)
    results.append({'file': name, 'pages': len(pdf), 'clipping': 'PASS',
                    'textCharacters': len(text), 'rasters': rasters})
    pdf.close()
(root/'pdf-inspection.json').write_text(json.dumps(results, indent=2), encoding='utf-8')
print(json.dumps({'pdfs': len(results), 'boundsAndText': 'PASS'}))
