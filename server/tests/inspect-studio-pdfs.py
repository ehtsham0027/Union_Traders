"""Test-only PDFium raster/text acceptance using the existing OCR test runtime.
No production renderer dependency or real document input. Outputs PNG evidence.
"""
import json
import sys
from pathlib import Path
import pypdfium2 as pdfium
from PIL import ImageChops

directory = Path(sys.argv[1]).resolve()
report = []
for file in sorted(directory.glob('*.pdf')):
    for old in directory.glob(file.stem+'-page-*.png'):
        assert old.parent.resolve()==directory
        old.unlink()
    pdf = pdfium.PdfDocument(str(file))
    assert 0 < len(pdf) <= 100, file.name
    text = ''
    bounds = []
    clipping = []
    for number, page in enumerate(pdf):
        textpage = page.get_textpage()
        text += textpage.get_text_range()
        w, h = page.get_size()
        for i in range(textpage.count_chars()):
            char = textpage.get_text_range(i, 1)
            if not char.strip():
                continue
            x0, y0, x1, y1 = textpage.get_charbox(i)
            if not (-0.1 <= x0 <= x1 <= w + .1 and -0.1 <= y0 <= y1 <= h + .1):
                issue = {'page':number+1, 'character':char, 'bounds':[x0,y0,x1,y1]}
                assert '-baseline-' in file.name, (file.name, issue, 'custom layout clipping')
                clipping.append(issue)
        if number in {0, len(pdf)//2, len(pdf)-1}:
            image = page.render(scale=1).to_pil().convert('RGB')
            image.save(directory / f'{file.stem}-page-{number+1}.png')
            ink = ImageChops.difference(image, image.copy().point(lambda _:255)).getbbox()
            assert ink is not None, (file.name, number, 'blank page')
            bounds.append({'page': number+1, 'inkBounds': ink})
        textpage.close()
        page.close()
    if 'multipage' in file.name:
        assert len(pdf) > 2, file.name
        for i in range(100):
            assert f'Synthetic row {i}:' in text, (file.name, i, 'missing PDFium text')
    report.append({'file':file.name, 'pages':len(pdf), 'textCharacters':len(text), 'rasterChecks':bounds, 'clipping':'EXISTING BUILT-IN DEFECT' if clipping else 'PASS', 'clippingIssues':clipping})
    pdf.close()

for file in directory.glob('*-baseline-original.pdf'):
    other=directory / file.name.replace('-baseline-original.pdf','-baseline-preserved.pdf')
    left,right=pdfium.PdfDocument(str(file)),pdfium.PdfDocument(str(other))
    assert len(left)==len(right)
    for index in range(len(left)):
        a,b=left[index].render(scale=1).to_pil(),right[index].render(scale=1).to_pil()
        assert ImageChops.difference(a,b).getbbox() is None, (file.name,index,'built-in visual parity')
    original_report=next(item for item in report if item.get('file')==file.name)
    preserved_report=next(item for item in report if item.get('file')==other.name)
    assert original_report['clippingIssues']==preserved_report['clippingIssues'], (file.name,'changed built-in clipping')
    left.close();right.close()
    report.append({'baseline':file.name,'visualParity':'PASS'})

(directory/'visual-validation.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps({'pdfs':len(list(directory.glob('*.pdf'))),'customClippingAndBuiltinParity':'PASS','existingBuiltinClipping':sum(bool(item.get('clippingIssues')) for item in report),'report':'visual-validation.json'}))
