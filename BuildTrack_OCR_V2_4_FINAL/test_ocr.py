"""Ground truth transcribed from the supplied PDFs; NEVER imported by the engine.
Run: python test_ocr.py --po /path/po.pdf --ledger /path/ledger.pdf
"""
import argparse
import io
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from fastapi.testclient import TestClient
from PIL import Image
from buildtrack_ocr import process_pdf, money
from api import app

PO_META = dict(department='District & Sessions Judge, Rahim Yar Khan - LHC',location='Rahim yar khan',po_number='Petty-58825',activity='National Celebrations',mobile='3048999407',email='ahmionly5668@gmail.com',po_date='13 Aug, 2026, 10:39:13 PM',supplier='M/S A.K. ASSOCIATES',generated_by='Ehtsham Ul Haq',validity_date='15 Aug, 2026',terms='Follow the PPRA rules.')
PO_ROWS = []
for i,(item,qty,price,amount,tax) in enumerate([
    ('Lightening Strings Rent','200','100.00','20000.00','0.00'),
    ('Sweets','8','1175.00','9400.00','1692.00'),
    ('Flag','1','500.00','500.00','90.00'),
    ('Small Flags','30','50.00','1500.00','270.00'),
    ('Chocolates','30','50.00','1500.00','270.00'),
    ('Rope String','1','350.00','350.00','63.00'),
]):
    day='Aug 13, 2026' if i==0 else 'Aug 14, 2026'
    PO_ROWS.append(dict(description='Other',item=item,unit='KILOGRAM ACT. INGRD. (KGAI)' if i==1 else 'ACTIVITY UNIT (AU)',pack_size='1',price=price,quantity=qty,amount=amount,tax=tax,delivery_date=day,quoted_delivery_date=day))
PO_TOTALS=dict(subtotal='33250.00',tax_total='2385.00',grand_total='35635.00')
LEDGER_ROWS=[]
for date,typ,debit,credit,balance in [
 ('24/09/2026','PAYMENT',None,'250000.00',None),('07/08/2026','PURCHASE','1880000.00',None,'980000.00'),
 ('31/07/2026','PAYMENT',None,'150000.00',None),('21/07/2026','PAYMENT',None,'100000.00',None),
 ('16/07/2026','PAYMENT',None,'200000.00',None),('03/07/2026','PAYMENT',None,'160000.00',None),('27/06/2026','PAYMENT',None,'40000.00',None)]:
    desc='Excavation & Backfill Work(Subcontract)'+(' - Settlement via Online (Askari)' if typ=='PAYMENT' else '')
    LEDGER_ROWS.append(dict(date=date,type=typ,description=desc,bill_number='-',site='Construction of 8x SUHs 160-163 & 220-223',debit=debit,credit=credit,printed_balance=balance))


def verify_po(result):
    p=result['pages'][0]; assert len(result['pages'])==1 and p['type']=='purchase_order'; assert len(p['rows'])==6
    checks=[]
    for k,v in PO_META.items(): checks.append((f'metadata.{k}',p['metadata'].get(k),v))
    for i, row in enumerate(PO_ROWS):
        for k,v in row.items(): checks.append((f'row.{i}.{k}',p['rows'][i].get(k),v))
    for k,v in PO_TOTALS.items(): checks.append((f'totals.{k}',p['totals'].get(k),v))
    # Every financial value must be an actual observed OCR candidate, never a fabricated arithmetic result.
    for i,row in enumerate(PO_ROWS):
        for k in ('quantity','price','amount','tax','pack_size'):
            e=p['field_evidence'][f'{i}.{k}']; assert e['value'] in [c['value'] for c in e['candidates']]
    for i in range(3):
        e=p['field_evidence'][f'total.{i}']; assert e['value'] in [c['value'] for c in e['candidates']]
    assert len(p['validation'])==9 and all(p['validation'].values())
    assert result['manual_review_required'] and not result['auto_post_allowed']
    return tally(checks)

def verify_ledger(result):
    p=result['pages'][0]; assert len(result['pages'])==1 and p['type']=='supplier_ledger'; assert len(p['transactions'])==7
    checks=[('supplier',p['supplier'],'Hazrat Wali'),('generated_on',p['generated_on'],'11/19/2026, 6:01:30 PM')]
    for i,row in enumerate(LEDGER_ROWS):
        for k,v in row.items():checks.append((f'row.{i}.{k}',p['transactions'][i].get(k),v))
    assert p['calculated_totals']=={'debit':'1880000.00','credit':'900000.00','net_debit_minus_credit':'980000.00'}
    assert p['validation']['net_matches_a_printed_balance'] and not p['issues']
    assert not result['auto_post_allowed']
    return tally(checks)

def tally(checks):
    errors=[{'field':k,'actual':a,'expected':b} for k,a,b in checks if a!=b]
    assert not errors, errors
    return {'correct':len(checks)-len(errors),'tested':len(checks),'errors':errors}


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--po',type=Path,required=True);ap.add_argument('--ledger',type=Path,required=True);ap.add_argument('--output-dir',type=Path,default=Path('test_outputs'));a=ap.parse_args();a.output_dir.mkdir(parents=True,exist_ok=True)
    report={}
    for name,path,verify in [('purchase_order',a.po,verify_po),('supplier_ledger',a.ledger,verify_ledger)]:
        result=process_pdf(path);report[name]={**verify(result),'elapsed_seconds':result['elapsed_seconds']}
        (a.output_dir/f'{name}.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    assert money('Rs. 18,80,000')=='1880000.00' and money('PKR. 0.00')=='0.00' and money('3,2,5') is None and money('-') is None
    os.environ['OCR_API_TOKEN']='local-regression-token'
    with TestClient(app) as client:
        assert client.get('/health').status_code==200
        assert client.post('/ocr',files={'file':('x.pdf',b'not a pdf')}).status_code==401
        headers={'X-OCR-Token':os.environ['OCR_API_TOKEN']}
        assert client.post('/ocr',headers=headers,files={'file':('x.pdf',b'not a pdf')}).status_code==415
        for path,verify in [(a.po,verify_po),(a.ledger,verify_ledger)]:
            with path.open('rb') as f: response=client.post('/ocr',headers=headers,files={'file':(path.name,f,'application/pdf')})
            assert response.status_code==200,response.text[:200];verify(response.json())
        with TemporaryDirectory() as tmp:
            path=Path(tmp)/'blank.pdf';Image.new('RGB',(250,350),'white').save(path,'PDF');unknown=process_pdf(path)
            assert unknown['pages'][0]['type']=='unknown' and unknown['manual_review_required']
        report['additional_tests']={'currency_parser':'pass','health':'pass','unauthorized':'pass','invalid_upload':'pass','api_purchase_order':'pass','api_supplier_ledger':'pass','unknown_layout':'pass'}
    report['total_source_fields']={'correct':sum(report[k]['correct'] for k in ('purchase_order','supplier_ledger')),'tested':sum(report[k]['tested'] for k in ('purchase_order','supplier_ledger'))}
    (a.output_dir/'test_report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8');print(json.dumps(report,indent=2))
if __name__=='__main__':main()
