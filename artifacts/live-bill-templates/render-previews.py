from pathlib import Path
import pypdfium2 as pdfium
root=Path('artifacts/live-bill-templates')
for name in ['FIR-000001','FIR-000002','FIR-000003']:
 pdf=pdfium.PdfDocument(root/(name+'-preview.pdf'))
 assert len(pdf)>=1
 page=pdf[0]
 assert abs(page.get_width()-595.28)<1 and abs(page.get_height()-841.89)<1
 page.render(scale=1.2).to_pil().save(root/(name+'-preview.png'))
 print(name,len(pdf),'portrait A4')
 page.close();pdf.close()
