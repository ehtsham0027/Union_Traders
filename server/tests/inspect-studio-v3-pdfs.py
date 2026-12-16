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
for entry in matrix + [{'name': n} for n in ['multipage-full','multipage-preprinted-aligned','multipage-page2-suppressed','image-cropped-rotated-watermark','stamp-signature-full','stamp-signature-preprinted','letterhead-corrected','large-passive-vector']]:
    pymupdf.TOOLS.reset_mupdf_warnings()
    file = root/(entry['name']+'.pdf')
    reader, raster, document = PdfReader(file), pdfium.PdfDocument(str(file)), pymupdf.open(file)
    layout=None
    extracted = '\n'.join(page.get_text() for page in document)
    if entry in matrix:
        normalized = ' '.join(extracted.split())
        for text in corpus.values():
            assert text in normalized, (entry['name'], 'logical RTL extraction', ascii(text), ascii(normalized))
        actual = []
        def collect(stream, resources, visited):
            if stream is None: return
            for operands, operator in ContentStream(stream, reader).operations:
                if operator == b'BDC' and len(operands)>1 and '/ActualText' in operands[1]: actual.append(str(operands[1]['/ActualText']))
                if operator == b'Do':
                    obj=resources.get('/XObject',{}).get(operands[0])
                    if obj is not None:
                        obj=obj.get_object()
                        if id(obj) not in visited:
                            visited.add(id(obj))
                            if obj.get('/Subtype')=='/Form': collect(obj,obj.get('/Resources',resources),visited)
        for page in reader.pages: collect(page.get_contents(),page.get('/Resources',{}),set())
        for text in corpus.values():
            assert text in actual, (entry['name'], 'standard ActualText', ascii(text))
        assert any(font[3].startswith('Amiri') or 'Amiri' in font[3] for font in document[0].get_fonts()), 'expected selected face'
        for font in document[0].get_fonts():
            if 'Amiri' in font[3]:
                assert len(document.extract_font(font[0])[3]) > 1000, 'font bytes must be embedded'
    if entry in matrix: assert ('STATIONERY-3' in extracted)==entry['name'].endswith('-full'), 'print mode background suppression'
    if entry['name']=='multipage-full':
        for idx,p in enumerate(document):
            expected='STATIONERY-3' if idx==len(document)-1 else 'STATIONERY-1' if idx==0 else 'STATIONERY-2'
            assert expected in p.get_text(), ('wrong source page',idx)
    if entry['name']=='multipage-page2-suppressed': assert 'STATIONERY-' not in document[1].get_text(), 'explicit page suppression'
    if entry['name'].startswith('stamp-signature-'): assert len(document[0].get_image_info())>=2, 'dynamic stamp/signature images lost'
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
            if index == 0 and (entry['name'].startswith('bills-') or entry['name']=='multipage-full'):
                thumb = ImageOps.contain(image,(310,410))
                tile = Image.new('RGB',(330,445),'#e9eef4');tile.paste(thumb,((330-thumb.width)//2,28));ImageDraw.Draw(tile).text((10,8),entry['name'],fill='#17324f');thumbnails.append(tile)
        text.close();page.close()
    if entry['name']=='multipage-full':
        for i in range(1,101):
            assert f'Stationery item {i}' in extracted, ('missing row', i)
    assert not pymupdf.TOOLS.mupdf_warnings(), (entry['name'], 'independent parser warnings')
    results.append({'file':file.name,'pages':len(document),'glyphsChecked':characters,'pageBounds':'PASS','rtlExtraction':'PASS (MuPDF + ActualText)' if entry in matrix else 'n/a'})
    raster.close();document.close()
sheet = Image.new('RGB',(330*3,445*((len(thumbnails)+2)//3)),'white')
for i,tile in enumerate(thumbnails):sheet.paste(tile,((i%3)*330,(i//3)*445))
sheet.save(root/'independent-contact-sheet.png')
(root/'independent-pdf-inspection.json').write_text(json.dumps(results,indent=2))
legacy=pdfium.PdfDocument(str(root/'letterhead-legacy-comparison.pdf'));outside=0
for p in legacy:
    t=p.get_textpage();w,h=p.get_size()
    for i in range(t.count_chars()):
        if t.get_text_range(i,1).strip():
            x0,y0,x1,y1=t.get_charbox(i)
            outside+=int(x1>w+.1 or x0<-.1)
    t.close();p.close()
legacy.close();assert outside>0, 'comparison must reproduce the accepted Letterhead clipping defect'
(root/'letterhead-comparison.json').write_text(json.dumps({'legacyOutOfPageGlyphs':outside,'correctedOutOfPageGlyphs':0},indent=2))
print(json.dumps({'pdfs':len(results),'glyphs':sum(r['glyphsChecked'] for r in results),'geometry':'PASS','rtlExtraction':'PASS','fontEmbedding':'PASS','modes':'64-case matrix'}))

ui=root/'ui'
if ui.is_dir():
    checks=[]
    for file in sorted(ui.glob('*.pdf')):
        pymupdf.TOOLS.reset_mupdf_warnings()
        doc=pymupdf.open(file);raster=pdfium.PdfDocument(str(file));characters=0
        for page in raster:
            w,h=page.get_size();text=page.get_textpage()
            for i in range(text.count_chars()):
                if text.get_text_range(i,1).strip():
                    x0,y0,x1,y1=text.get_charbox(i)
                    assert -.1<=x0<=x1<=w+.1 and -.1<=y0<=y1<=h+.1,(file.name,i,'UI PDF glyph outside page')
                    characters+=1
            text.close();page.close()
        content='\n'.join(p.get_text() for p in doc)
        assert ('STATIONERY-' in content)==(file.stem in ['full-multipage','historical-original']), ('UI print mode',file.name)
        assert not pymupdf.TOOLS.mupdf_warnings(),('UI parser warnings',file.name)
        checks.append({'file':file.name,'pages':len(doc),'glyphsChecked':characters,'result':'PASS'})
        doc.close();raster.close()
    original=pymupdf.open(ui/'historical-original.pdf');proposed=pymupdf.open(ui/'proposed-preprinted.pdf')
    normalize=lambda d:' '.join(line for p in d for line in p.get_text().splitlines() if not line.startswith('STATIONERY-'))
    assert normalize(original)==normalize(proposed),'reapplication changed extracted authoritative content'
    original.close();proposed.close()
    (ui/'independent-inspection.json').write_text(json.dumps({'pdfs':checks,'reapplicationAuthoritativeText':'UNCHANGED'},indent=2))
    print(json.dumps({'uiPdfs':len(checks),'uiGlyphs':sum(c['glyphsChecked'] for c in checks),'modes':'PASS','reapplicationText':'UNCHANGED'}))
