"""Independent PDFium raster/glyph geometry + MuPDF RTL extraction + pypdf objects.
Test tooling only; no production Python renderer or font fallback.
"""
import json
import sys
from pathlib import Path
import pymupdf
import pypdfium2 as pdfium
from pypdf import PdfReader
from pypdf.generic import ContentStream
from PIL import Image, ImageOps, ImageDraw

root = Path(sys.argv[1]).resolve()
matrix = json.loads((root/'format-matrix.json').read_text(encoding='utf-8'))
corpus = json.loads((root/'rtl-corpus.json').read_text(encoding='utf-8'))
results, thumbnails = [], []
for entry in matrix + [{'name': 'multipage'}, {'name': 'tall-row'}, {'name': 'ui-multipage'}, {'name': 'stamp-signature'}]:
    file = root/(entry['name']+'.pdf')
    reader, raster, document = PdfReader(file), pdfium.PdfDocument(str(file)), pymupdf.open(file)
    layout=json.loads((root/(entry['name']+'-layout.json')).read_text(encoding='utf-8')) if entry in matrix else None
    extracted = '\n'.join(page.get_text() for page in document)
    if entry in matrix:
        normalized = ' '.join(extracted.split())
        for text in corpus.values():
            assert text in normalized, (entry['name'], 'logical RTL extraction', ascii(text), ascii(normalized))
        actual = []
        for page in reader.pages:
            for operands, operator in ContentStream(page.get_contents(), reader).operations:
                if operator == b'BDC' and len(operands) > 1 and '/ActualText' in operands[1]:
                    actual.append(str(operands[1]['/ActualText']))
        for text in corpus.values():
            assert text in actual, (entry['name'], 'standard ActualText', ascii(text))
        assert any(font[3].startswith('Amiri') or 'Amiri' in font[3] for font in document[0].get_fonts()), 'expected selected face'
        for font in document[0].get_fonts():
            if 'Amiri' in font[3]:
                assert len(document.extract_font(font[0])[3]) > 1000, 'font bytes must be embedded'
    characters = 0
    for index, page in enumerate(raster):
        w, h = page.get_size()
        if entry in matrix:
            assert abs(w-entry['width']) < .02 and abs(h-entry['height']) < .02
        text = page.get_textpage()
        for i in range(text.count_chars()):
            char = text.get_text_range(i, 1)
            if not char.strip():
                continue
            assert '\ufffd' not in char, 'replacement glyph'
            x0, y0, x1, y1 = text.get_charbox(i)
            assert -.1 <= x0 <= x1 <= w+.1 and -.1 <= y0 <= y1 <= h+.1, (entry['name'], index, i, 'glyph boundary', [x0,y0,x1,y1])
            if layout:
                rectangles=[p['first'] if index==0 else p['continuation'] for p in layout['design']['placements'] if (p['on']!='first' or index==0) and (p['on']!='last' or index==len(raster)-1)]
                top,bottom=h-y1,h-y0
                assert any(r['x']-.5<=x0 and x1<=r['x']+r['width']+.5 and r['y']-.5<=top and bottom<=r['y']+r['height']+.5 for r in rectangles), (entry['name'],index,i,'glyph escapes declared element box',[x0,top,x1,bottom])
            characters += 1
        for span in document[index].get_texttrace():
            for unicode, gid, origin, bbox in span['chars']:
                assert gid != 0 or chr(unicode).isspace(), (entry['name'], 'notdef glyph', unicode)
        if index in {0, len(raster)-1}:
            image = page.render(scale=1.5).to_pil().convert('RGB')
            image.save(root/f"{entry['name']}-page-{index+1}.png")
            if index == 0 and (entry['name'].startswith('bills-') or entry['name']=='ui-multipage'):
                thumb = ImageOps.contain(image,(310,410))
                tile = Image.new('RGB',(330,445),'#e9eef4');tile.paste(thumb,((330-thumb.width)//2,28));ImageDraw.Draw(tile).text((10,8),entry['name'],fill='#17324f');thumbnails.append(tile)
        text.close();page.close()
    if entry['name']=='multipage':
        for i in range(1,101):
            assert f'Fixed item {i}' in extracted, ('missing row', i)
    results.append({'file':file.name,'pages':len(document),'glyphsChecked':characters,'pageBounds':'PASS','rtlExtraction':'PASS (MuPDF + ActualText)' if entry in matrix else 'n/a'})
    raster.close();document.close()
sheet = Image.new('RGB',(330*3,445*((len(thumbnails)+2)//3)),'white')
for i,tile in enumerate(thumbnails):sheet.paste(tile,((i%3)*330,(i//3)*445))
sheet.save(root/'independent-contact-sheet.png')
(root/'independent-pdf-inspection.json').write_text(json.dumps(results,indent=2))
print(json.dumps({'pdfs':len(results),'glyphs':sum(r['glyphsChecked'] for r in results),'geometry':'PASS','rtlExtraction':'PASS','fontEmbedding':'PASS'}))
