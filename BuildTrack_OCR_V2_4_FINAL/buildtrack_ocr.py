"""Offline financial PDF OCR. No reference data or remote calls in extraction.
Supports native supplier ledgers and ruled purchase orders; unknown layouts
return evidence for review. Monetary values are decimal strings, not floats.
"""
import argparse, csv, io, itertools, json, os, re, subprocess, tempfile, time, sys
from datetime import datetime
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path
import cv2
import numpy as np
import pdfplumber
from purchase_postprocess import finalize_purchase_order

os.environ.setdefault('OMP_THREAD_LIMIT', '2')
TESSERACT = os.getenv('TESSERACT_CMD', 'tesseract')
MAX_PAGES = 30
MAX_PIXELS = 35_000_000

def clean(s): return ' '.join((s or '').split())
def money(s):
    s = re.sub(r'(?i)\b(?:PKR|Rs)\.?', '', clean(s)).strip()
    if s in ('-', '—', '–'): return None
    # Accept standard and South Asian grouping, but reject malformed commas.
    if not re.fullmatch(r'(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?',s): return None
    try: return format(Decimal(s.replace(',','')).quantize(Decimal('0.01')), 'f')
    except InvalidOperation: return None

def d(s): return Decimal(s) if s is not None else None

def label_value(text, pattern):
    m = re.search(pattern,text,re.I|re.M)
    return clean(m.group(1)) if m else None

def runs(mask):
    ids=np.flatnonzero(mask)
    return [(int(a[0]),int(a[-1])) for a in np.split(ids,np.where(np.diff(ids)>1)[0]+1) if len(a)]

def page_image(page):
    # Preserve original pixels for a single dominant, raw RGB/gray image.
    # Otherwise render the whole page with PDFium via pdfplumber.
    if len(page.images)==1:
        im=page.images[0]; w,h=im['srcsize']; attrs=im['stream'].attrs
        if im['width']*im['height'] >= .40*page.width*page.height and w*h<=MAX_PIXELS and im['bits']==8 and not attrs.get('SMask') and not attrs.get('Decode'):
            raw=im['stream'].get_data(); color=str(attrs.get('ColorSpace'))
            if len(raw)==w*h*3 and 'DeviceRGB' in color:
                return cv2.cvtColor(np.frombuffer(raw,np.uint8).reshape(h,w,3),cv2.COLOR_RGB2GRAY), 'embedded_image', [im['x0'],im['top'],im['x1'],im['bottom']]
            if len(raw)==w*h and 'DeviceGray' in color:
                return np.frombuffer(raw,np.uint8).reshape(h,w).copy(), 'embedded_image', [im['x0'],im['top'],im['x1'],im['bottom']]
    dpi=min(300, int(72*(MAX_PIXELS/(page.width*page.height))**.5))
    a=np.asarray(page.to_image(resolution=max(1,dpi)).original.convert('L'))
    return a,'rendered_page',[0,0,page.width,page.height]

def grids(gray):
    """Find wide ruled grids from line morphology, with no fixed cell coordinates.
    A shaded header is represented by a broad horizontal band.
    """
    h,w=gray.shape; found=[]
    for threshold in (245,230,250,200):
        binary=(gray<threshold).astype(np.uint8)*255
        hor=cv2.morphologyEx(binary,cv2.MORPH_OPEN,np.ones((1,max(30,w//6)),np.uint8))
        bands=runs((hor>0).sum(axis=1) > .55*w)
        if len(bands)<3: continue
        # Group neighboring horizontal boundaries into a continuous table.
        groups=[]
        for band in bands:
            if not groups or band[0]-groups[-1][-1][1]>h*.13: groups.append([])
            groups[-1].append(band)
        for group in groups:
            if len(group)<3: continue
            top,bottom=group[0][0],group[-1][1]
            if bottom-top<60: continue
            ver=cv2.morphologyEx(binary,cv2.MORPH_OPEN,np.ones((max(20,(bottom-top)//5),1),np.uint8))
            body=ver[group[0][1]:bottom+1]
            xs=[round((a+b)/2) for a,b in runs((body>0).sum(axis=0)>.75*len(body))]
            edge_coverage=(hor[top:bottom+1]>0).sum(axis=0)
            if len(xs)==10 and xs[0]<=w*.025 and edge_coverage[-1]>=max(3,len(group)//2) and w-1-xs[-1]>8:
                xs.append(w-1)
            ys=sorted(set([top,group[0][1]]+[round((a+b)/2) for a,b in group[1:]]))
            if len(xs)>=3 and len(ys)>=3 and min(np.diff(xs))>=8 and min(np.diff(ys))>=8:
                found.append((xs,ys,threshold))
    return sorted(found,key=lambda g:(len(g[0])*len(g[1]),g[2]==245),reverse=True)

def trim(img, last_line=False):
    # Dark ink mask excludes pale gridlines and shaded background.
    if last_line:
        bands=runs((img<170).sum(axis=1)>0)
        if bands:
            # Merge dots and small gaps into a single line.
            merged=[]
            for a,b in bands:
                if merged and a-merged[-1][1]<=4: merged[-1][1]=b
                else: merged.append([a,b])
            a,b=merged[-1]; img=img[max(0,a-2):b+3,:]
    yy,xx=np.where(img<170)
    if len(xx): img=img[max(0,yy.min()-1):yy.max()+2,max(0,xx.min()-1):xx.max()+2]
    return img

NUM_MODES=[(2,'gray'),(2,'fixed'),(3,'gray'),(3,'fixed'),(5,'gray'),(5,'otsu'),(5,'fixed')]
TEXT_MODES=[(3,'gray'),(3,'otsu'),(4,'fixed')]

def recognize(tasks,numeric=False, line=False, psm_override=None):
    """Batch many independent cell crops in one Tesseract process."""
    if not tasks: return {}
    modes=NUM_MODES if numeric else ([(2,"gray"),(2,"fixed"),(2,"otsu")]+[(s,m) for s in (4,5,6,8) for m in ("gray","fixed","otsu")] if line else TEXT_MODES)
    with tempfile.TemporaryDirectory() as tmp:
        files=[]; refs=[]
        for key,img,kind,box in tasks:
            img=trim(img,last_line=kind=='money')
            if not img.size: continue
            for scale,mode in modes:
                if img.size*scale*scale>MAX_PIXELS: scale=1
                a=cv2.resize(img,None,fx=scale,fy=scale,interpolation=cv2.INTER_CUBIC)
                if mode=='fixed': a=cv2.threshold(a,180,255,cv2.THRESH_BINARY)[1]
                elif mode=='otsu': a=cv2.threshold(a,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)[1]
                elif mode=='adaptive':
                    block=31 if min(a.shape)>=31 else max(3,(min(a.shape)//2)*2-1)
                    a=cv2.adaptiveThreshold(a,255,cv2.ADAPTIVE_THRESH_GAUSSIAN_C,cv2.THRESH_BINARY,block,11)
                a=cv2.copyMakeBorder(a,25,25,25,25,cv2.BORDER_CONSTANT,value=255)
                f=Path(tmp)/f'{len(files):05}.png'; cv2.imwrite(str(f),a); files.append(str(f));refs.append((key,kind,box,f'{scale}x_{mode}'))
        if not files:return {}
        listing=Path(tmp)/'list.txt';listing.write_text('\n'.join(files)+'\n',encoding='utf8')
        cmd=[TESSERACT,str(listing),'stdout','-l','eng','--psm',str(psm_override or ('7' if numeric or line else '6'))]
        if numeric: cmd+=['-c','tessedit_char_whitelist=0123456789,.']
        proc=subprocess.run(cmd+['tsv'],capture_output=True,text=True,encoding='utf8',errors='replace',timeout=180,check=True)
        words={}
        for row in csv.DictReader(io.StringIO(proc.stdout),delimiter='\t'):
            if row['level']=='5' and (row.get('text') or '').strip(): words.setdefault(int(row['page_num']),[]).append((row['text'],float(row['conf']),(row['block_num'],row['par_num'],row['line_num'])))
        out={}
        for i,(key,kind,box,mode) in enumerate(refs,1):
            ws=words.get(i,[]); raw=''; prior_line=None
            for t,c,line_id in ws:
                sep='' if numeric or not raw or (raw.endswith('-') and prior_line!=line_id) else ' '
                raw+=sep+t; prior_line=line_id
            conf=round(sum(c for t,c,_ in ws)/len(ws),2) if ws else -1
            value=None
            if kind=='money':
                if re.fullmatch(r'[\d,]+\.\d{2}',raw): value=money(raw)
            elif kind=='integer':
                if re.fullmatch(r'\d+',raw): value=str(int(raw))
            elif raw.strip():value=clean(raw)
            e=out.setdefault(key,{'bbox_pixels':box,'candidates':[]});e['candidates'].append({'variant':mode,'raw':raw,'confidence':conf,'value':value})
        for e in out.values():
            valid=[c for c in e['candidates'] if c['value'] is not None]
            def canonical(v): return clean(v).casefold() if isinstance(v,str) and not numeric else v
            counts=Counter(canonical(c['value']) for c in valid)
            weights=Counter()
            for c in valid:
                # For small header lines, favor large binarized glyphs over grayscale.
                scale=int(c['variant'].split('x')[0]); mode=c['variant'].split('_')[-1]
                weights[canonical(c['value'])]+=4 if line and scale>=4 and mode in ('fixed','otsu','adaptive') else 1
            best=max(valid,key=lambda c:(weights[canonical(c['value'])],counts[canonical(c['value'])],c['confidence'])) if valid else None
            selected_count=counts[canonical(best['value'])] if best else 0
            ratio=selected_count/len(valid) if valid else 0
            confidence=best['confidence'] if best else None
            runner=max((n for val,n in counts.items() if not best or val!=canonical(best['value'])),default=0)
            # Do not flag harmless capitalization differences. For line metadata,
            # accept a clear majority only when confidence and separation are strong.
            if not best:
                review=True
            elif len(counts)==1:
                review=confidence<(70 if numeric else 80) or len(valid)<2
            elif line:
                runner_conf=max((c['confidence'] for c in valid if canonical(c['value'])!=canonical(best['value'])),default=-1)
                strong_majority=(ratio>=0.80 and confidence>=85)
                separated_majority=(ratio>=0.65 and confidence>=85 and selected_count>=2*runner and confidence-runner_conf>=12)
                review=not (strong_majority or separated_majority)
            elif numeric:
                unanimous=(ratio==1.0 and len(valid)>=3 and confidence>=70)
                strong_majority=(ratio>=0.80 and confidence>=90)
                review=not (unanimous or strong_majority)
            else:
                review=not (ratio>=0.80 and selected_count>=2 and confidence>=90)
            e.update(value=best['value'] if best else None,method='ocr_weighted_line_consensus' if line else 'ocr_consensus',agreement=selected_count,confidence=confidence,review_required=review,consensus_ratio=round(ratio,3),distinct_candidates=len(counts))
        return out

def crop(gray,box):
    x1,y1,x2,y2=box; return gray[y1:y2,x1:x2]

def whole_ocr(gray):
    scale=min(3,(MAX_PIXELS/gray.size)**.5)
    a=cv2.resize(gray,None,fx=scale,fy=scale,interpolation=cv2.INTER_CUBIC)
    a=cv2.threshold(a,180,255,cv2.THRESH_BINARY)[1]
    ok, buf=cv2.imencode('.png',a)
    p=subprocess.run([TESSERACT,'stdin','stdout','-l','eng','--psm','6'],input=buf.tobytes(),capture_output=True,timeout=120,check=True)
    return p.stdout.decode('utf8',errors='replace')

def check(a,b): return a==b if a is not None and b is not None else False

def ledger(table,text):
    rows=[]; issues=[]
    for row in table[1:]:
        if not any(row): continue
        if len(row)!=8:issues.append('Unexpected ledger row width');continue
        date,typ,desc,bill,site,deb,cred,bal=map(clean,row)
        try: datetime.strptime(date,'%d/%m/%Y')
        except ValueError: issues.append('Unrecognized ledger date: '+date)
        vals=[money(x) for x in (deb,cred,bal)]
        for name,raw,val in zip(('debit','credit','balance'),(deb,cred,bal),vals):
            if val is None and raw not in ('-','—','–'): issues.append(f'{date}: unresolved {name}')
        rows.append(dict(date=date,type=typ,description=desc,bill_number=bill,site=site,debit=vals[0],credit=vals[1],printed_balance=vals[2],raw_amounts=[deb,cred,bal]))
    debit=sum((d(r['debit']) or Decimal(0) for r in rows),Decimal(0));credit=sum((d(r['credit']) or Decimal(0) for r in rows),Decimal(0))
    return {'type':'supplier_ledger','supplier':label_value(text,r'^Supplier:\s*([^\n]+)'), 'generated_on':label_value(text,r'^Generated on:\s*([^\n]+)'), 'transactions':rows,'calculated_totals':{'debit':format(debit,'.2f') if not issues else None,'credit':format(credit,'.2f') if not issues else None,'net_debit_minus_credit':format(debit-credit,'.2f') if not issues else None},'validation':{'net_matches_a_printed_balance':not issues and any(d(r['printed_balance'])==debit-credit for r in rows)},'issues':issues,'manual_review_required':True}

def purchase_legacy(gray):
    gs=grids(gray)
    if not gs:return None
    for xs,ys,threshold in gs:
        if len(xs)!=11 or not 3<=len(ys)<=102: continue
        # Detect schema by OCR of header cells, not file name or pixel constants.
        hdr=[(str(j),crop(gray,[xs[j]+2,ys[0]+2,xs[j+1]-2,ys[1]-2]),'text',[xs[j]+2,ys[0]+2,xs[j+1]-2,ys[1]-2]) for j in range(10)]
        hh=recognize(hdr); headers=[(hh.get(str(j),{}).get('value') or '').lower() for j in range(10)]
        joined_headers=' '.join(re.sub(r'[^a-z0-9]+',' ',x).strip() for x in headers)
        # A quoted-price sheet has Item/Product + Specification(s), one delivery
        # date, and a tax-inclusive amount column. Do not mislabel it as a PO,
        # whose established 10-column schema includes both delivery-date fields.
        if 'product' in re.sub(r'[^a-z0-9]+',' ',headers[0]) and 'quoted delivery' not in joined_headers:
            continue
        if not all(word in headers[j] for j,word in ((1,'specification'),(4,'price'),(5,'quantity'),(6,'amount'),(7,'tax'))):continue
        break
    else:return None
    keys=['description','item','unit','pack_size','price','quantity','amount','tax','delivery_date','quoted_delivery_date']
    tasks=[]; texts=[]
    for i,(y1,y2) in enumerate(zip(ys[1:],ys[2:])):
        for j,k in enumerate(keys):
            box=[xs[j]+3,y1+3,xs[j+1]-3,y2-3];kind='money' if k in ('price','amount','tax') else 'integer' if k in ('pack_size','quantity') else 'text'
            (texts if kind=='text' else tasks).append((f'{i}.{k}',crop(gray,box),kind,box))
    # Find footer total lines from dark ink rows, limited to the right half.
    foot_x=xs[5]; foot_y=ys[-1]; area=gray[foot_y:min(gray.shape[0],foot_y+round((ys[-1]-ys[0])*.6)),foot_x:xs[-1]]
    bands=runs((area<170).sum(axis=1)>3); merged=[]
    for a,b in bands:
        if merged and a-merged[-1][1]<=4:merged[-1][1]=b
        else:merged.append([a,b])
    for n,(a,b) in enumerate(merged[:3]):
        # OCR total label + amount separately using whitespace gap.
        line=area[max(0,a-2):b+3]; ink=(line<170).sum(0)>0; spaces=runs(~ink); gaps=[(u,v) for u,v in spaces if u>line.shape[1]*.2 and v<line.shape[1]*.85]
        if not gaps:continue
        u,v=max(gaps,key=lambda pair:pair[1]-pair[0]); split=(u+v)//2
        # Strip currency prefix with numeric whitelist; keep number crop.
        box=[foot_x+split,foot_y+max(0,a-2),xs[-1],foot_y+b+3]
        tasks.append((f'total.{n}',crop(gray,box),'money',box))
        labelbox=[foot_x,box[1],foot_x+split,box[3]];texts.append((f'total_label.{n}',crop(gray,labelbox),'text',labelbox))
    fields={**recognize(tasks,True),**recognize(texts)}
    # Item descriptions benefit from sparse-text segmentation (PSM 11) in addition
    # to the normal block segmentation (PSM 6). Accept the alternate only when
    # its variants agree and the primary pass independently contains the same
    # candidate at high confidence. Preserve both passes in the evidence.
    item_tasks=[t for t in texts if t[0].endswith('.item')]
    for key,alternate in recognize(item_tasks,psm_override=11).items():
        primary=fields.get(key,{})
        alt_value=alternate.get('value')
        alt_valid=[c for c in alternate.get('candidates',[]) if c.get('value') is not None]
        primary_support=[c for c in primary.get('candidates',[]) if c.get('value')==alt_value]
        primary_conf=max((c.get('confidence',-1) for c in primary_support),default=-1)
        if (alt_value is not None and not alternate.get('review_required')
                and alternate.get('agreement',0)>=2 and alternate.get('confidence',-1)>=90
                and primary_conf>=90):
            primary.setdefault('candidates',[]).extend([{**c,'variant':'psm11_'+c['variant']} for c in alternate['candidates']])
            primary.update(value=alt_value,method='ocr_cross_psm_consensus',agreement=alternate['agreement'],confidence=alternate['confidence'],review_required=False,resolution={'type':'independent_page_segmentation_agreement','primary_psm':6,'secondary_psm':11,'primary_support_confidence':primary_conf})
    # Unrestricted OCR handles inline currency labels that a digit whitelist
    # may turn into spurious punctuation. Only parse an observed money string.
    retry=[(k,img,'text',box) for k,img,kind,box in tasks if kind=='money' and fields.get(k,{}).get('value') is None]
    for k,e in recognize(retry).items():
        target=fields[k]; candidates=[]
        for c in e['candidates']:
            m=re.search(r'(?:^|\bPKR\.?\s*)([\d,]+\.\d{2})$',c['raw'],re.I)
            v=money(m.group(1)) if m else None
            candidates.append({**c,'variant':'currency_text_'+c['variant'],'value':v})
        target['candidates'].extend(candidates)
        valid=[c for c in candidates if c['value'] is not None]; counts=Counter(c['value'] for c in valid)
        if valid:
            best=max(valid,key=lambda c:(counts[c['value']],c['confidence']))
            support=counts[best['value']]
            ratio=support/len(valid)
            # Currency-aware OCR is not inherently uncertain: clear the warning
            # when independent preprocessing variants agree with high confidence.
            resolved=(len(counts)==1 and support>=2 and best['confidence']>=85) or (ratio>=0.80 and best['confidence']>=90)
            target.update(value=best['value'],method='ocr_currency_text_consensus',agreement=support,confidence=best['confidence'],consensus_ratio=round(ratio,3),distinct_candidates=len(counts),review_required=not resolved)
    # Item names are free text: a strong alternative may beat a narrow majority.
    # Preserve all candidates and mark the result for manual review.
    for k,e in fields.items():
        if not k.endswith('.item') or not e.get('review_required'):continue
        valid=[c for c in e['candidates'] if c['value'] is not None]
        if not valid:continue
        best=max(valid,key=lambda c:c['confidence'])
        if best['value']!=e['value'] and best['confidence']>=92 and best['confidence']>= (e['confidence'] or 0)+3:
            e.update(value=best['value'],method='ocr_high_confidence_text_candidate',confidence=best['confidence'],agreement=sum(c['value']==best['value'] for c in valid),review_required=True)
    def value(k):return fields.get(k,{}).get('value')
    # Resolve numerical disagreements only when exactly one combination of
    # OCR-observed candidates satisfies quantity × unit price = line amount.
    # No value is invented from arithmetic: every selected value must exist in OCR evidence.
    for i in range(len(ys)-2):
        kk=[f'{i}.{k}' for k in ('price','quantity','amount')]
        opts=[sorted({c['value'] for c in fields.get(k,{}).get('candidates',[]) if c['value'] is not None}) for k in kk]
        matches=[v for v in itertools.product(*opts) if d(v[0])*d(v[1])==d(v[2])]
        if len(matches)==1:
            selected=matches[0]; evidence=[]; robust=True
            for k,v in zip(kk,selected):
                observed=[c for c in fields[k]['candidates'] if c['value']==v]
                support=len(observed); conf=max((c['confidence'] for c in observed),default=-1)
                evidence.append((k,v,support,conf))
                if not observed or conf<80 or (support<2 and conf<90): robust=False
            if robust:
                for k,v,support,conf in evidence:
                    fields[k].update(value=v,method='ocr_candidate_arithmetic_verified',confidence=conf,agreement=support,review_required=False,resolution={'type':'unique_ocr_candidate_arithmetic','formula':'quantity * price = amount'})
    rows=[{k:value(f'{i}.{k}') for k in keys} for i in range(len(ys)-2)]
    totals={}
    total_keys={}
    for n in range(3):
        label=(value(f'total_label.{n}') or '').lower()
        if 'exclusive' in label: totals['subtotal']=value(f'total.{n}'); total_keys['subtotal']=f'total.{n}'
        elif 'inclusive' in label: totals['grand_total']=value(f'total.{n}'); total_keys['grand_total']=f'total.{n}'
        elif 'tax' in label: totals['tax_total']=value(f'total.{n}'); total_keys['tax_total']=f'total.{n}'

    def resolve_column_from_printed_total(column,total_name):
        # Use a printed OCR-observed total to select a unique set of OCR candidates.
        # This is evidence-based reconciliation: it never manufactures a cell value.
        total_key=total_keys.get(total_name); target=d(totals.get(total_name))
        if not total_key or target is None:return False
        total_e=fields.get(total_key,{})
        total_support=[c for c in total_e.get('candidates',[]) if c.get('value')==totals[total_name]]
        if not total_support or max(c.get('confidence',-1) for c in total_support)<80:return False
        options=[]
        for i in range(len(ys)-2):
            key=f'{i}.{column}'; e=fields.get(key,{})
            valid=[c for c in e.get('candidates',[]) if c.get('value') is not None and c.get('confidence',-1)>=55]
            vals=sorted({c['value'] for c in valid},key=lambda x:Decimal(x))
            if not vals:return False
            options.append(vals)
        # Dynamic programming counts distinct candidate paths (capped at 2).
        states={Decimal('0'):(1,[])}
        for vals in options:
            nxt={}
            for subtotal,(ways,path) in states.items():
                for val in vals:
                    amount=d(val); new_sum=subtotal+amount
                    old=nxt.get(new_sum)
                    if old is None:nxt[new_sum]=(ways,path+[val])
                    else:nxt[new_sum]=(min(2,old[0]+ways),old[1])
            states=nxt
            if len(states)>20000:return False
        found=states.get(target)
        if not found or found[0]!=1:return False
        chosen=found[1]
        for i,val in enumerate(chosen):
            e=fields[f'{i}.{column}']; matching=[c for c in e.get('candidates',[]) if c.get('value')==val]
            support=len(matching); confidence=max((c.get('confidence',-1) for c in matching),default=-1)
            if not matching or confidence<80 or (support<2 and confidence<90):return False
        for i,val in enumerate(chosen):
            e=fields[f'{i}.{column}']; matching=[c for c in e.get('candidates',[]) if c.get('value')==val]
            e.update(value=val,method='ocr_candidate_total_reconciliation',agreement=len(matching),confidence=max(c['confidence'] for c in matching),review_required=False,resolution={'type':'unique_ocr_candidate_total_reconciliation','total_field':total_name})
        return True

    # Reconcile line amounts and taxes against the printed totals, then rerun
    # arithmetic arbitration. This can resolve otherwise tied OCR candidates.
    resolve_column_from_printed_total('amount','subtotal')
    resolve_column_from_printed_total('tax','tax_total')
    for i in range(len(ys)-2):
        kk=[f'{i}.{k}' for k in ('price','quantity','amount')]
        opts=[sorted({c['value'] for c in fields.get(k,{}).get('candidates',[]) if c['value'] is not None}) for k in kk]
        matches=[v for v in itertools.product(*opts) if d(v[0])*d(v[1])==d(v[2])]
        if len(matches)==1:
            selected=matches[0]; evidence=[]; robust=True
            for k,v in zip(kk,selected):
                observed=[c for c in fields[k]['candidates'] if c['value']==v]
                support=len(observed); conf=max((c['confidence'] for c in observed),default=-1)
                evidence.append((k,v,support,conf))
                if not observed or conf<80 or (support<2 and conf<90): robust=False
            if robust:
                for k,v,support,conf in evidence:
                    fields[k].update(value=v,method='ocr_candidate_arithmetic_verified',confidence=conf,agreement=support,review_required=False,resolution={'type':'unique_ocr_candidate_arithmetic','formula':'quantity * price = amount'})
    rows=[{k:value(f'{i}.{k}') for k in keys} for i in range(len(ys)-2)]
    def sumcol(k):return sum((d(r[k]) for r in rows),Decimal(0)) if all(r[k] is not None for r in rows) else None
    validation={f'row_{i+1}_quantity_times_price':check(d(r['quantity'])*d(r['price']) if r['quantity'] and r['price'] else None,d(r['amount'])) for i,r in enumerate(rows)}
    validation.update(subtotal=check(sumcol('amount'),d(totals.get('subtotal'))),tax_total=check(sumcol('tax'),d(totals.get('tax_total'))),grand_total=check(d(totals['subtotal'])+d(totals['tax_total']) if totals.get('subtotal') and totals.get('tax_total') else None,d(totals.get('grand_total'))))
    return {'type':'purchase_order','rows':rows,'totals':totals,'validation':validation,'grid':{'x':xs,'y':ys,'threshold':threshold,'headers':headers},'field_evidence':fields,'manual_review_required':True}


def detect_dark_header_grid(gray):
    """Detect purchase-order tables with a dark, full-width header.

    The header band establishes the table's top and bottom. Body separators are
    detected independently, missing separators are interpolated only when the
    observed row pitch strongly supports exactly one/two omitted rules, and
    vertical boundaries are found from long line morphology in the body.
    """
    h, w = gray.shape
    dark_ratio = (gray < 115).sum(axis=1) / float(w)
    header_bands = [
        (a, b) for a, b in runs(dark_ratio > 0.25)
        if b - a >= 25 and float(dark_ratio[a:b + 1].mean()) >= 0.45
    ]
    if not header_bands:
        return None
    # Prefer the broadest high-contrast band; ordinary text lines are much shorter.
    hs, he = max(header_bands, key=lambda q: (q[1] - q[0], float(dark_ratio[q[0]:q[1] + 1].mean())))
    return _detect_header_body_grid(gray, hs, he, 'dark_header_and_body_rules')


def detect_light_header_grid(gray):
    """Recognize a shaded header even when a single item gives only two bands.

    Require observed body rules and column boundaries; the caller additionally
    validates the OCR header schema before extracting any financial values.
    """
    h, w = gray.shape
    # Count shaded pixels directly: long horizontal morphology can split a
    # pale band at its text lines after raster scaling/JPEG compression.
    bands = runs((gray < 245).sum(axis=1) > .55 * w)
    for hs, he in bands:
        if not 20 <= he - hs <= min(w * .12, h * .15):
            continue
        if float(np.median(gray[hs:he + 1])) < 145:
            continue
        detected = _detect_header_body_grid(gray, hs, he, 'light_header_and_body_rules')
        if detected:
            return detected
    return None


def _detect_header_body_grid(gray, hs, he, method):
    h, w = gray.shape

    # Find horizontal rules below the header, excluding the footer totals panel.
    body_after_header = gray[min(h, he + 1):, :]
    if body_after_header.size == 0:
        return None
    binary = (body_after_header < 250).astype(np.uint8) * 255
    h_kernel = max(30, w // 6)
    horizontal = cv2.morphologyEx(binary, cv2.MORPH_OPEN, np.ones((1, h_kernel), np.uint8))
    row_mask = (horizontal > 0).sum(axis=1) > 0.55 * w
    raw_bands = runs(row_mask)
    line_bands = []
    for a, b in raw_bands:
        ya, yb = a + he + 1, b + he + 1
        if yb <= he + 5:
            continue
        if line_bands and ya - line_bands[-1][1] <= 5:
            line_bands[-1] = (line_bands[-1][0], yb)
        else:
            line_bands.append((ya, yb))
    bottoms = [b for a, b in line_bands if b > he + 5]
    if not bottoms:
        return None

    # A missed faint horizontal rule may create a 2x/3x gap. Interpolate only
    # when a stable median pitch is present; never extrapolate beyond the last rule.
    if len(bottoms) >= 3:
        diffs = np.diff(bottoms).astype(float)
        base = float(np.median(diffs))
        ordinary = [float(x) for x in diffs if x <= 1.45 * base]
        pitch = float(np.median(ordinary)) if ordinary else base
        if pitch >= 25:
            filled = [bottoms[0]]
            for nxt in bottoms[1:]:
                gap = nxt - filled[-1]
                steps = int(round(gap / pitch)) if pitch else 1
                if 1.45 * pitch < gap < 3.45 * pitch and steps in (2, 3):
                    for step in range(1, steps):
                        guess = int(round(filled[-1] + gap * step / steps))
                        if guess - filled[-1] >= 25 and nxt - guess >= 25:
                            filled.append(guess)
                filled.append(nxt)
            bottoms = filled

    table_bottom = bottoms[-1]
    body = gray[min(h, he + 1):min(h, table_bottom + 1), :]
    if body.shape[0] < 25:
        return None

    # Vertical separators are light grey in the body, so test a small range of
    # thresholds/kernel lengths. Reject candidates that do not span the table.
    candidates = []
    light_header = method == 'light_header_and_body_rules'
    for threshold in (250, 245, 240, 235):
        vb = (body < threshold).astype(np.uint8) * 255
        for kh in ((max(12, body.shape[0] // 2),) if light_header else (12, 16, 20, 24, 28, 32)):
            if kh > body.shape[0]:
                continue
            vertical = cv2.morphologyEx(vb, cv2.MORPH_OPEN, np.ones((kh, 1), np.uint8))
            for frac in ((.75, .85, .90) if light_header else (0.30, 0.35, 0.40, 0.45, 0.50)):
                mask = (vertical > 0).sum(axis=0) > max(6, body.shape[0] * frac)
                intervals = runs(mask)
                # Merge tiny gaps in anti-aliased vertical rules.
                merged = []
                for a, b in intervals:
                    if merged and a - merged[-1][1] <= 3:
                        merged[-1] = (merged[-1][0], b)
                    else:
                        merged.append((a, b))
                xs = [int(round((a + b) / 2)) for a, b in merged]
                if len(xs) not in (11, 12, 13):
                    continue
                if xs[0] > 0.12 * w or xs[-1] < 0.88 * w:
                    continue
                diffs_x = np.diff(xs)
                if len(diffs_x) and (min(diffs_x) < 35 or max(diffs_x) > 3.5 * np.median(diffs_x)):
                    continue
                score = (abs(len(xs) - 12), threshold != 250, kh, abs(frac - 0.38))
                candidates.append((score, xs, threshold, kh, frac))
    if not candidates:
        return None
    candidates.sort(key=lambda x: x[0])
    _, xs, x_threshold, x_kernel, x_fraction = candidates[0]

    # Header top/bottom plus one bottom per item row.
    ys = [int(hs), int(he)] + [int(x) for x in bottoms]
    if len(xs) not in (11, 12, 13) or len(ys) < 3 or len(ys) > 102:
        return None
    if any(b <= a for a, b in zip(ys, ys[1:])):
        return None
    return xs, ys, {
        'method': method,
        'header_band': [int(hs), int(he)],
        'row_bottoms': [int(x) for x in bottoms],
        'vertical_threshold': int(x_threshold),
        'vertical_kernel': int(x_kernel),
        'vertical_fraction': float(x_fraction),
        'columns': len(xs) - 1,
        'rows': len(ys) - 2,
    }


def _header_key(text):
    value = re.sub(r'[^a-z0-9]+', ' ', clean(text).lower()).strip()
    if ('serial' in value) or (re.search(r'\bsr\b', value) and re.search(r'\bno\b', value)):
        return 'serial_no'
    if 'quoted' in value and 'delivery' in value:
        return 'quoted_delivery_date'
    if 'delivery' in value and 'date' in value:
        return 'delivery_date'
    if 'item' in value and 'description' in value:
        return 'description'
    if 'specification' in value:
        return 'item'
    if 'unit' in value and ('measure' in value or len(value.split()) <= 3):
        return 'unit'
    if 'pack' in value and 'size' in value:
        return 'pack_size'
    if 'price' in value:
        return 'price'
    if 'quantity' in value or re.search(r'\bqty\b', value):
        return 'quantity'
    if 'tax' in value:
        return 'tax'
    if 'amount' in value:
        return 'amount'
    return None


def purchase_dark_header(gray, detected):
    xs, ys, detector_info = detected
    header_tasks = []
    for j in range(len(xs) - 1):
        box = [xs[j] + 2, ys[0] + 2, xs[j + 1] - 2, ys[1] - 2]
        cell = crop(gray, box)
        # White lettering on the dark header must be inverted for Tesseract.
        if cell.size and float(np.median(cell)) < 145:
            cell = cv2.bitwise_not(cell)
        header_tasks.append((str(j), cell, 'text', box))
    header_evidence = recognize(header_tasks)
    headers = [(header_evidence.get(str(j), {}).get('value') or '') for j in range(len(xs) - 1)]
    light_header = detector_info.get('method') == 'light_header_and_body_rules'
    if light_header:
        # A majority text spelling may be weaker than a clear alternate (e.g.
        # "Tex Amount"). Use only an observed, high-confidence header candidate.
        for j in range(len(headers)):
            candidates = header_evidence.get(str(j), {}).get('candidates', [])
            supported = [c for c in candidates if c.get('confidence', -1) >= 85 and _header_key(c.get('value') or '')]
            if supported:
                headers[j] = max(supported, key=lambda c: c['confidence'])['value']
    joined_headers = ' '.join(re.sub(r'[^a-z0-9]+', ' ', x.lower()).strip() for x in headers)
    if len(headers) == 10 and 'product' in re.sub(r'[^a-z0-9]+', ' ', headers[0].lower()) and 'quoted delivery' not in joined_headers:
        return None
    col_map = {}
    for j, text in enumerate(headers):
        key = _header_key(text)
        if key and key not in col_map.values():
            col_map[j] = key

    required = {'description', 'item', 'unit', 'pack_size', 'price', 'quantity', 'amount', 'tax', 'delivery_date', 'quoted_delivery_date'}
    # Conservative positional fallback: only the two known schemas, and only
    # after independent OCR has confirmed the key financial header labels.
    if not required.issubset(set(col_map.values())):
        if light_header:
            return None
        norm = [re.sub(r'[^a-z0-9]+', ' ', x.lower()) for x in headers]
        if len(headers) == 11:
            positional = ['serial_no','description','item','unit','pack_size','price','quantity','amount','tax','delivery_date','quoted_delivery_date']
        elif len(headers) == 10:
            positional = ['description','item','unit','pack_size','price','quantity','amount','tax','delivery_date','quoted_delivery_date']
        else:
            return None
        joined = ' | '.join(norm)
        if not all(token in joined for token in ('price', 'quantity', 'amount', 'tax')):
            return None
        col_map = {j: key for j, key in enumerate(positional)}
    if not required.issubset(set(col_map.values())):
        return None

    tasks, texts = [], []
    row_keys = ['description','item','unit','pack_size','price','quantity','amount','tax','delivery_date','quoted_delivery_date']
    if 'serial_no' in col_map.values():
        row_keys = ['serial_no'] + row_keys
    for i, (y1, y2) in enumerate(zip(ys[1:], ys[2:])):
        for j, key in col_map.items():
            if key not in row_keys:
                continue
            box = [xs[j] + 3, y1 + 3, xs[j + 1] - 3, y2 - 3]
            kind = 'money' if key in ('price','amount','tax') else 'integer' if key in ('serial_no','pack_size','quantity') else 'text'
            (texts if kind == 'text' else tasks).append((f'{i}.{key}', crop(gray, box), kind, box))

    # Footer is aligned with the right-hand half of the table. Its left edge is
    # derived from the schema rather than assuming a fixed column count.
    foot_x = xs[max(0, len(xs) - 6)]
    foot_y = ys[-1]
    row_height = float(np.median(np.diff(ys[1:]))) if len(ys) > 2 else 80.0
    area = gray[foot_y:min(gray.shape[0], foot_y + max(280, int(row_height * 3.6))), foot_x:xs[-1]]
    bands = runs((area < 170).sum(axis=1) > 3)
    merged = []
    for a, b in bands:
        if merged and a - merged[-1][1] <= 4:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    for n, (a, b) in enumerate(merged[:3]):
        line = area[max(0, a - 2):b + 3]
        ink = (line < 170).sum(0) > 0
        spaces = runs(~ink)
        gaps = [(u, v) for u, v in spaces if u > line.shape[1] * (.1 if light_header else .2) and v < line.shape[1] * .85]
        if not gaps:
            continue
        u, v = max(gaps, key=lambda pair: pair[1] - pair[0])
        split = (u + v) // 2
        box = [foot_x + split, foot_y + max(0, a - 2), xs[-1], foot_y + b + 3]
        tasks.append((f'total.{n}', crop(gray, box), 'money', box))
        labelbox = [foot_x, box[1], foot_x + split, box[3]]
        texts.append((f'total_label.{n}', crop(gray, labelbox), 'text', labelbox))

    fields = {**recognize(tasks, True), **recognize(texts)}
    # Narrow one-character pack-size cells often receive artificially low Tesseract
    # confidence because the glyph occupies very few pixels. Clear only when at
    # least three preprocessing variants return the same valid integer and no
    # variant returns a competing numeric value. The source candidates remain stored.
    for key, evidence in fields.items():
        if not key.endswith('.pack_size'):
            continue
        valid = [c for c in evidence.get('candidates', []) if c.get('value') is not None]
        distinct = {c['value'] for c in valid}
        best_conf = max((c.get('confidence', -1) for c in valid), default=-1)
        if len(distinct) == 1 and len(valid) >= 3 and best_conf >= 50:
            evidence.update(
                review_required=False,
                resolution={'type':'unanimous_preprocessing_consensus_for_narrow_integer_cell',
                            'candidate_count':len(valid), 'distinct_values':1}
            )
    # Second independent segmentation for item descriptions.
    item_tasks = [t for t in texts if t[0].endswith('.item')]
    for key, alternate in recognize(item_tasks, psm_override=11).items():
        primary = fields.get(key, {})
        alt_value = alternate.get('value')
        primary_support = [c for c in primary.get('candidates', []) if c.get('value') == alt_value]
        primary_conf = max((c.get('confidence', -1) for c in primary_support), default=-1)
        if (alt_value is not None and not alternate.get('review_required')
                and alternate.get('agreement', 0) >= 2 and alternate.get('confidence', -1) >= 90
                and primary_conf >= 90):
            primary.setdefault('candidates', []).extend([{**c, 'variant': 'psm11_' + c['variant']} for c in alternate['candidates']])
            primary.update(value=alt_value, method='ocr_cross_psm_consensus', agreement=alternate['agreement'], confidence=alternate['confidence'], review_required=False,
                           resolution={'type':'independent_page_segmentation_agreement','primary_psm':6,'secondary_psm':11,'primary_support_confidence':primary_conf})

    retry = [(k, img, 'text', box) for k, img, kind, box in tasks if kind == 'money' and fields.get(k, {}).get('value') is None]
    for key, evidence in recognize(retry).items():
        target = fields[key]; candidates = []
        for c in evidence['candidates']:
            m = re.search(r'(?:^|\bPKR\.?\s*)([\d,]+\.\d{2})$', c['raw'], re.I)
            candidates.append({**c, 'variant':'currency_text_' + c['variant'], 'value':money(m.group(1)) if m else None})
        target['candidates'].extend(candidates)
        valid = [c for c in candidates if c['value'] is not None]
        counts = Counter(c['value'] for c in valid)
        if valid:
            best = max(valid, key=lambda c:(counts[c['value']], c['confidence']))
            support = counts[best['value']]; ratio = support / len(valid)
            resolved = (len(counts) == 1 and support >= 2 and best['confidence'] >= 85) or (ratio >= .80 and best['confidence'] >= 90)
            target.update(value=best['value'], method='ocr_currency_text_consensus', agreement=support, confidence=best['confidence'], consensus_ratio=round(ratio,3), distinct_candidates=len(counts), review_required=not resolved)

    for key, evidence in fields.items():
        if not key.endswith('.item') or not evidence.get('review_required'):
            continue
        valid = [c for c in evidence['candidates'] if c['value'] is not None]
        if not valid:
            continue
        best = max(valid, key=lambda c:c['confidence'])
        if best['value'] != evidence['value'] and best['confidence'] >= 92 and best['confidence'] >= (evidence['confidence'] or 0) + 3:
            evidence.update(value=best['value'], method='ocr_high_confidence_text_candidate', confidence=best['confidence'], agreement=sum(c['value']==best['value'] for c in valid), review_required=True)

    def value(key):
        return fields.get(key, {}).get('value')

    # Resolve unique arithmetic-consistent OCR-observed candidate tuples.
    for i in range(len(ys) - 2):
        kk = [f'{i}.{k}' for k in ('price','quantity','amount')]
        opts = [sorted({c['value'] for c in fields.get(k, {}).get('candidates', []) if c['value'] is not None}) for k in kk]
        if all(opts):
            matches = [v for v in itertools.product(*opts) if d(v[0]) * d(v[1]) == d(v[2])]
            if len(matches) == 1:
                selected = matches[0]; evidence_rows = []; robust = True
                for key, val in zip(kk, selected):
                    observed = [c for c in fields[key]['candidates'] if c['value'] == val]
                    support = len(observed); conf = max((c['confidence'] for c in observed), default=-1)
                    evidence_rows.append((key, val, support, conf))
                    if not observed or not (conf >= 80 or (support >= 3 and len({c['value'] for c in fields[key]['candidates'] if c.get('value') is not None}) == 1 and conf >= 50) or (support >= 2 and conf >= 90)):
                        robust = False
                if robust:
                    for key, val, support, conf in evidence_rows:
                        fields[key].update(value=val, method='ocr_candidate_arithmetic_verified', confidence=conf, agreement=support, review_required=False,
                                           resolution={'type':'unique_ocr_candidate_arithmetic','formula':'quantity * price = amount'})

    rows = []
    for i in range(len(ys) - 2):
        row = {key:value(f'{i}.{key}') for key in row_keys}
        rows.append(row)

    totals, total_keys = {}, {}
    for n in range(3):
        label = (value(f'total_label.{n}') or '').lower()
        if 'exclusive' in label:
            totals['subtotal'] = value(f'total.{n}'); total_keys['subtotal'] = f'total.{n}'
        elif 'inclusive' in label:
            totals['grand_total'] = value(f'total.{n}'); total_keys['grand_total'] = f'total.{n}'
        elif 'tax' in label:
            totals['tax_total'] = value(f'total.{n}'); total_keys['tax_total'] = f'total.{n}'

    def resolve_column_from_printed_total(column, total_name):
        total_key = total_keys.get(total_name); target = d(totals.get(total_name))
        if not total_key or target is None:
            return False
        total_support = [c for c in fields.get(total_key, {}).get('candidates', []) if c.get('value') == totals[total_name]]
        if not total_support or max(c.get('confidence', -1) for c in total_support) < 80:
            return False
        options = []
        for i in range(len(rows)):
            e = fields.get(f'{i}.{column}', {})
            vals = sorted({c['value'] for c in e.get('candidates', []) if c.get('value') is not None and c.get('confidence', -1) >= 55}, key=Decimal)
            if not vals:
                return False
            options.append(vals)
        states = {Decimal('0'):(1, [])}
        for vals in options:
            nxt = {}
            for subtotal, (ways, path) in states.items():
                for val in vals:
                    new_sum = subtotal + Decimal(val)
                    old = nxt.get(new_sum)
                    if old is None:
                        nxt[new_sum] = (ways, path + [val])
                    else:
                        nxt[new_sum] = (min(2, old[0] + ways), old[1])
            states = nxt
            if len(states) > 20000:
                return False
        found = states.get(target)
        if not found or found[0] != 1:
            return False
        chosen = found[1]
        for i, val in enumerate(chosen):
            matching = [c for c in fields[f'{i}.{column}']['candidates'] if c.get('value') == val]
            conf = max((c.get('confidence', -1) for c in matching), default=-1)
            if not matching or not (conf >= 80 or (len(matching) >= 3 and len({c['value'] for c in fields[f'{i}.{column}']['candidates'] if c.get('value') is not None}) == 1 and conf >= 50) or (len(matching) >= 2 and conf >= 90)):
                return False
        for i, val in enumerate(chosen):
            matching = [c for c in fields[f'{i}.{column}']['candidates'] if c.get('value') == val]
            fields[f'{i}.{column}'].update(value=val, method='ocr_candidate_total_reconciliation', agreement=len(matching), confidence=max(c['confidence'] for c in matching), review_required=False,
                                            resolution={'type':'unique_ocr_candidate_total_reconciliation','total_field':total_name})
        return True

    resolve_column_from_printed_total('amount', 'subtotal')
    resolve_column_from_printed_total('tax', 'tax_total')
    for i in range(len(rows)):
        kk = [f'{i}.{k}' for k in ('price','quantity','amount')]
        opts = [sorted({c['value'] for c in fields.get(k, {}).get('candidates', []) if c['value'] is not None}) for k in kk]
        if all(opts):
            matches = [v for v in itertools.product(*opts) if Decimal(v[0]) * Decimal(v[1]) == Decimal(v[2])]
            if len(matches) == 1:
                evidence_rows = []; robust = True
                for key, val in zip(kk, matches[0]):
                    observed = [c for c in fields[key]['candidates'] if c.get('value') == val]
                    support = len(observed); conf = max((c.get('confidence', -1) for c in observed), default=-1)
                    evidence_rows.append((key,val,support,conf))
                    if not observed or not (conf >= 80 or (support >= 3 and len({c['value'] for c in fields[key]['candidates'] if c.get('value') is not None}) == 1 and conf >= 50) or (support >= 2 and conf >= 90)): robust = False
                if robust:
                    for key,val,support,conf in evidence_rows:
                        fields[key].update(value=val, method='ocr_candidate_arithmetic_verified', confidence=conf, agreement=support, review_required=False,
                                           resolution={'type':'unique_ocr_candidate_arithmetic','formula':'quantity * price = amount'})

    rows = [{key:value(f'{i}.{key}') for key in row_keys} for i in range(len(ys)-2)]
    def sumcol(key):
        return sum((Decimal(r[key]) for r in rows), Decimal(0)) if rows and all(r.get(key) is not None for r in rows) else None
    validation = {f'row_{i+1}_quantity_times_price': check(Decimal(r['quantity']) * Decimal(r['price']) if r.get('quantity') and r.get('price') else None, Decimal(r['amount']) if r.get('amount') else None) for i,r in enumerate(rows)}
    validation.update(
        subtotal=check(sumcol('amount'), d(totals.get('subtotal'))),
        tax_total=check(sumcol('tax'), d(totals.get('tax_total'))),
        grand_total=check(d(totals['subtotal']) + d(totals['tax_total']) if totals.get('subtotal') and totals.get('tax_total') else None, d(totals.get('grand_total')))
    )
    return {
        'type':'purchase_order', 'rows':rows, 'totals':totals, 'validation':validation,
        'grid':{'x':xs,'y':ys,'threshold':detector_info,'headers':headers,'header_evidence':header_evidence,'column_map':{str(k):v for k,v in col_map.items()}},
        'field_evidence':fields, 'manual_review_required':True,
        'layout_schema':'purchase_order_11_column' if 'serial_no' in row_keys else 'purchase_order_10_column'
    }


def purchase(gray):
    detected = detect_dark_header_grid(gray)
    if detected:
        doc = purchase_dark_header(gray, detected)
        if doc is not None:
            return doc
    detected = detect_light_header_grid(gray)
    if detected:
        doc = purchase_dark_header(gray, detected)
        if doc is not None:
            return doc
    return purchase_legacy(gray)

def po_metadata(gray, grid_top):
    """Separate header lines and columns by whitespace; preserve OCR alternatives."""
    top=gray[:grid_top]; width=top.shape[1]; tasks=[]; lines=[]
    for n,(a,b) in enumerate(runs((top<175).sum(axis=1)>1)):
        line=top[a:b+1]; gaps=[(u,v) for u,v in runs((line<175).sum(axis=0)==0) if v-u>=max(15,round(width*.019)) and u>0 and v<width-1]
        bounds=[0]+[(u+v)//2 for u,v in gaps]+[width]; keys=[]
        for j,(x1,x2) in enumerate(zip(bounds,bounds[1:])):
            box=[x1,max(0,a-2),x2,b+3]; key=f'{n}.{j}'; keys.append(key); tasks.append((key,crop(gray,box),'text',box))
        lines.append(keys)
    evidence=recognize(tasks,line=True)
    mapping={'pof':'po_number','po#':'po_number','po':'po_number','po date':'po_date','activity name':'activity','supplier':'supplier','mobile':'mobile','generated by':'generated_by','email':'email','validity date':'validity_date'}
    result={}; selected={}; headings=[]; terms=False
    for keys in lines:
        vals=[evidence.get(k,{}).get('value') or '' for k in keys]
        if len(vals)==1:
            v=vals[0]
            if 'condition' in v.lower() and 'term' in v.lower(): terms=True;continue
            if 'purchase order'==v.lower():terms=False;continue
            if terms:
                result['terms']=clean(result.get('terms','')+' '+v);selected['terms']=evidence.get(keys[0]);continue
            if not result and v: headings.append((v,keys[0]))
        for i,v in enumerate(vals):
            m=re.match(r'(?i)^(PO\s*#|PO Date|Supplier|Mobile|Email|Generated By|Validity Date|Activity Name)\s*[:#]?\s+(.+)$',v)
            if m and m.group(2):
                key=mapping.get(m.group(1).lower().replace('po #','po#'))
                if key:result[key]=m.group(2);selected[key]=evidence[keys[i]]
        for i in range(len(vals)-1):
            key=mapping.get(vals[i].lower().rstrip(':').strip())
            if key:result[key]=vals[i+1] or None;selected[key]=evidence[keys[i+1]]
    for (v,k),field in zip(headings,('department','location')):result[field]=v;selected[field]=evidence[k]
    expected=('department','location','po_number','activity','mobile','email','po_date','supplier','generated_by','validity_date','terms')
    for key in expected:result.setdefault(key,None)
    return result,selected



def _raw_line_candidate(gray, bbox, scale=1, threshold=None):
    """Run a single untrimmed PSM-7 pass on a metadata line.

    The normal multi-pass recognizer trims glyph bounds and adds padding. That is
    usually useful, but can distort tiny confusable characters such as O/0 in
    email addresses. This independent pass preserves the original line geometry.
    """
    x1, y1, x2, y2 = [int(round(v)) for v in bbox]
    pad_x = 10
    pad_y = 10
    x1, x2 = max(0, x1 - pad_x), min(gray.shape[1], x2 + pad_x)
    y1, y2 = max(0, y1 - pad_y), min(gray.shape[0], y2 + pad_y)
    crop_img = gray[y1:y2, x1:x2].copy()
    if crop_img.size == 0:
        return {'raw': '', 'confidence': -1.0, 'value': None}
    if scale != 1:
        crop_img = cv2.resize(crop_img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    if threshold == 'fixed':
        crop_img = cv2.threshold(crop_img, 180, 255, cv2.THRESH_BINARY)[1]
    elif threshold == 'otsu':
        crop_img = cv2.threshold(crop_img, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    with tempfile.TemporaryDirectory() as tmp:
        image_path = Path(tmp) / 'line.png'
        cv2.imwrite(str(image_path), crop_img)
        proc = subprocess.run(
            [TESSERACT, str(image_path), 'stdout', '-l', 'eng', '--psm', '7', 'tsv'],
            capture_output=True, text=True, encoding='utf8', errors='replace', timeout=45, check=True,
        )
    words = []
    for row in csv.DictReader(io.StringIO(proc.stdout), delimiter='\t'):
        if row.get('level') == '5' and clean(row.get('text')):
            try:
                conf = float(row.get('conf', -1))
            except (TypeError, ValueError):
                conf = -1.0
            words.append((row['text'], conf))
    raw = clean(' '.join(word for word, _ in words))
    conf = round(sum(c for _, c in words) / len(words), 2) if words else -1.0
    return {'raw': raw, 'confidence': conf, 'value': raw or None}


def refine_uncertain_metadata(gray, metadata_evidence, metadata=None):
    """Add original-geometry PSM-7 evidence to uncertain email / PO-number lines.

    It may improve the selected candidate, but it does not erase a warning when
    independent recognizers still disagree. A PO number is cleared only when the
    existing multi-pass consensus and both raw-line passes agree on a valid ID.
    """
    if not metadata_evidence:
        return
    for field in ('email', 'po_number'):
        evidence = metadata_evidence.get(field)
        if not evidence or not evidence.get('review_required'):
            continue
        bbox = evidence.get('bbox_pixels')
        if not bbox:
            continue
        passes = [
            ('psm7_original_geometry_1x', 1, None),
            ('psm7_original_geometry_3x_fixed', 3, 'fixed'),
        ]
        added = []
        for variant, scale, threshold in passes:
            candidate = _raw_line_candidate(gray, bbox, scale=scale, threshold=threshold)
            raw = clean(candidate['raw'])
            value = raw
            if field == 'email':
                match = re.search(r'[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}', raw, re.I)
                value = match.group(0) if match else None
            elif field == 'po_number':
                match = re.search(r'(?i)(?:PETTY-\d{6}|RFQ-\d{6}|\b\d{7}\b)', raw)
                value = match.group(0) if match else None
            item = {'variant': variant, 'raw': raw, 'confidence': candidate['confidence'], 'value': value}
            evidence.setdefault('candidates', []).append(item)
            added.append(item)
        vals = [x['value'] for x in added if x.get('value')]
        if len(vals) == 2 and vals[0] == vals[1]:
            old_value = evidence.get('value')
            if field == 'email':
                # Prefer the untrimmed, independently agreed reading, but retain
                # manual review if it conflicts with any earlier high-confidence
                # candidate (e.g. capital O versus zero in the local part).
                evidence['value'] = vals[0]
                if metadata is not None:
                    metadata[field] = vals[0]
                conflict = any(
                    c.get('value') and c.get('value') != vals[0] and c.get('confidence', -1) >= 70
                    for c in evidence.get('candidates', []) if c not in added
                )
                evidence['review_required'] = bool(conflict)
                evidence['method'] = 'psm7_original_geometry_consensus'
                evidence['resolution'] = {
                    'type': 'untrimmed_line_consensus',
                    'passes': [x['variant'] for x in added],
                    'conflicting_high_confidence_candidate': conflict,
                    'previous_value': old_value,
                    'manual_review_retained': bool(conflict),
                }
            else:
                old_candidates = [c for c in evidence.get('candidates', []) if c not in added]
                valid_old = [c for c in old_candidates if c.get('value') is not None]
                support = sum(c.get('value') == vals[0] for c in valid_old)
                ratio = support / len(valid_old) if valid_old else 0.0
                best_conf = max((c.get('confidence', -1) for c in valid_old if c.get('value') == vals[0]), default=-1)
                if re.fullmatch(r'(?i)(?:PETTY-\d{6}|RFQ-\d{6}|\d{7})', vals[0]) and support >= 10 and ratio >= 0.80 and best_conf >= 80:
                    evidence['value'] = vals[0]
                    if metadata is not None:
                        metadata[field] = vals[0]
                    evidence['review_required'] = False
                    evidence['method'] = 'multi_pass_plus_untrimmed_psm7_consensus'
                    evidence['resolution'] = {
                        'type': 'format_and_multi_pass_consensus',
                        'raw_line_passes': [x['variant'] for x in added],
                        'existing_candidate_support': support,
                        'existing_candidate_ratio': round(ratio, 3),
                        'existing_candidate_confidence': best_conf,
                    }

def enrich_wrapped_metadata(metadata, raw_text):
    """Recover a supplier-name continuation printed beside the mobile field.

    Some Punjab e-Procurement PDFs wrap the supplier name onto the next visual
    line; the final uppercase word can appear after the mobile number in whole-page
    OCR. Only append a clearly observed trailing uppercase token.
    """
    metadata = dict(metadata or {})
    lines = [clean(x) for x in (raw_text or '').splitlines() if clean(x)]
    supplier = metadata.get('supplier') or ''
    for line in lines:
        if re.search(r'\bMobile\s*:', line, re.I):
            m = re.search(r'\bMobile\s*:\s*[+0-9][+0-9 ()-]{5,}?(?:\s+(.+))?$', line, re.I)
            if m and supplier:
                tail = clean(m.group(1) or '')
                tail = re.split(r'\b(?:Email|Generated\s+By|Validity\s+Date|PO\s+Date)\s*:', tail, flags=re.I)[0].strip()
                # Require uppercase continuation so phone OCR debris is not appended.
                if tail and tail.upper() == tail and re.fullmatch(r'[A-Z][A-Z &.-]{1,40}', tail):
                    if tail.casefold() not in supplier.casefold():
                        metadata['supplier'] = clean(supplier + ' ' + tail)
            break
    return metadata

def shared_raster(pdf):
    """Recover a continuous image across page boundaries, only with full visible coverage."""
    if len(pdf.pages)<2:return None
    ims=[]; intervals=[]; boxes=[]
    for p in pdf.pages:
        if len(p.images)!=1 or p.chars or p.lines or p.rects or p.curves:return None
        im=p.images[0]; ims.append(im)
        if im['x0']<-.5 or im['x1']>p.width+.5 or im['height']<=0:return None
        if im['top']>=p.height or im['bottom']<=0:return None
        intervals.append((max(0,-im['top']/im['height']),min(1,(p.height-im['top'])/im['height'])))
        boxes.append([im['x0'],im['top'],im['x1'],im['bottom']])
    ref=ims[0]; stream=ref['stream']; w,h=ref['srcsize']
    if w*h>MAX_PIXELS or ref['bits']!=8 or stream.attrs.get('Decode') or stream.objid is None:return None
    if any(im['srcsize']!=(w,h) or im['stream'].objid!=stream.objid for im in ims):return None
    end=0
    for a,b in intervals:
        if a>end+1/h or b<=end:return None
        end=max(end,b)
    if end<1-1/h:return None
    raw=stream.get_data(); color=str(stream.attrs.get('ColorSpace'))
    if len(raw)==w*h*3 and 'DeviceRGB' in color:gray=cv2.cvtColor(np.frombuffer(raw,np.uint8).reshape(h,w,3),cv2.COLOR_RGB2GRAY)
    elif len(raw)==w*h and 'DeviceGray' in color:gray=np.frombuffer(raw,np.uint8).reshape(h,w).copy()
    else:return None
    mask=stream.attrs.get('SMask')
    if mask:
        ms=mask.resolve(); alpha=ms.get_data()
        if len(alpha)!=w*h or ms.attrs.get('BitsPerComponent')!=8 or ms.attrs.get('Decode'):return None
        alpha=np.frombuffer(alpha,np.uint8).reshape(h,w)/255
        gray=np.rint(gray*alpha+255*(1-alpha)).astype(np.uint8)
    return gray,intervals,boxes

def shared_document(pdf):
    shared=shared_raster(pdf)
    if shared is None:return None
    gray,intervals,boxes=shared; doc=purchase(gray)
    if doc is None:return None
    doc['metadata'],doc['metadata_evidence']=po_metadata(gray,doc['grid']['y'][0])
    refine_uncertain_metadata(gray, doc['metadata_evidence'], doc['metadata'])
    raw = whole_ocr(gray)
    doc['metadata'] = enrich_wrapped_metadata(doc['metadata'], raw)
    doc = finalize_purchase_order(doc)
    doc['issues']=[f'Missing metadata: {k}' for k,v in doc['metadata'].items() if not v and k!='activity']+[f'Uncertain metadata: {k}' for k,e in doc['metadata_evidence'].items() if e and e['review_required']]+[f'Uncertain cell: {k}' for k,e in doc['field_evidence'].items() if e['review_required']]+[f'Failed validation: {k}' for k,v in doc['validation'].items() if not v]+doc.get('postprocess_warnings',[])+['Human review required before financial use; OCR output is not authorization to post.']
    doc['manual_review_required']=True
    doc.update(method='shared_embedded_raster',image_size=[gray.shape[1],gray.shape[0]],raw_text=raw,source_pages=list(range(1,len(pdf.pages)+1)))
    ys=doc['grid']['y']; h=gray.shape[0]
    doc['row_source_pages']=[[j+1 for j,(a,b) in enumerate(intervals) if y2>a*h and y1<b*h] for y1,y2 in zip(ys[1:],ys[2:])]
    pages=[]
    for i,((a,b),box) in enumerate(zip(intervals,boxes),1):
        pages.append({'page':i,'type':'purchase_order' if i==1 else 'purchase_order_continuation','method':'shared_embedded_raster','source_bbox_pdf':box,'visible_image_fraction':[a,b],'document_row_indices':[j for j,pp in enumerate(doc['row_source_pages']) if i in pp],'manual_review_required':True})
    return doc,pages

def process_pdf(path):
    start=time.perf_counter();pages=[]
    if Path(path).stat().st_size > 25*1024*1024:raise ValueError('PDF exceeds 25 MiB')
    # Prefer native table/text extraction for digitally generated Punjab
    # e-Procurement quoted-price and comparative-statement PDFs. Purchase-order
    # OCR and supplier-ledger parsing below remain the fallback and are unchanged.
    try:
        from native_financial_docs import process_native_financial_pdf
    except ImportError:
        native_result = None
    else:
        native_result = process_native_financial_pdf(path)
    if native_result is not None:
        native_result['elapsed_seconds'] = round(time.perf_counter()-start, 3)
        return native_result
    with pdfplumber.open(path) as pdf:
        if not pdf.pages or len(pdf.pages)>MAX_PAGES:raise ValueError('PDF must have 1–30 pages')
        shared=shared_document(pdf)
        if shared:
            doc,pages=shared
            return {'engine_version':'2.4.0','file':Path(path).name,'pages':pages,'document':doc,'elapsed_seconds':round(time.perf_counter()-start,3),'manual_review_required':True,'auto_post_allowed':False}
        for p in pdf.pages:
            text=p.extract_text() or ''; tables=p.extract_tables(); doc=None
            for t in tables:
                if t and [clean(x).lower() for x in t[0]]==['date','type','description','bill #','site','debit','credit','balance']:
                    doc=ledger(t,text);break
            if doc:
                doc.update(method='native_pdf_table',raw_text=text)
            else:
                gray,source,box=page_image(p)
                doc=purchase(gray)
                if doc is None and source=='embedded_image':
                    dpi=min(300,int(72*(MAX_PIXELS/(p.width*p.height))**.5))
                    gray=np.asarray(p.to_image(resolution=max(1,dpi)).original.convert('L')); source='rendered_page';box=[0,0,p.width,p.height];doc=purchase(gray)
                raw=whole_ocr(gray)
                if doc is None: doc={'type':'unknown','issues':['Unsupported or unrecognized layout; manual extraction required'],'manual_review_required':True}
                else:
                    doc['metadata'],doc['metadata_evidence']=po_metadata(gray,doc['grid']['y'][0])
                    refine_uncertain_metadata(gray, doc['metadata_evidence'], doc['metadata'])
                    doc['metadata'] = enrich_wrapped_metadata(doc['metadata'], raw)
                    doc = finalize_purchase_order(doc)
                    doc['issues']=[f'Missing metadata: {k}' for k,v in doc['metadata'].items() if not v and k!='activity']+[f'Uncertain metadata: {k}' for k,e in doc['metadata_evidence'].items() if e and e['review_required']]+[f'Uncertain cell: {k}' for k,e in doc['field_evidence'].items() if e['review_required']]+[f'Failed validation: {k}' for k,v in doc['validation'].items() if not v]+doc.get('postprocess_warnings',[])+['Human review required before financial use; OCR output is not authorization to post.']
                    doc['manual_review_required']=True
                doc.update(method=source,source_bbox_pdf=box,image_size=[gray.shape[1],gray.shape[0]],raw_text=raw,native_text=text,native_tables=tables)
            doc['page']=p.page_number;pages.append(doc)
    return {'engine_version':'2.4.0','file':Path(path).name,'pages':pages,'document':pages[0] if len(pages)==1 else None,'elapsed_seconds':round(time.perf_counter()-start,3),'manual_review_required':True,'auto_post_allowed':False}

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('pdf',type=Path);ap.add_argument('-o','--output',type=Path);args=ap.parse_args()
    result=json.dumps(process_pdf(args.pdf),indent=2,ensure_ascii=False)
    if args.output:args.output.write_text(result+'\n',encoding='utf8')
    else:print(result)
if __name__=='__main__':main()
