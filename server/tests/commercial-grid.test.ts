import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {Decimal} from 'decimal.js';
import {PDFDocument} from '@cantoo/pdf-lib';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {commercialTaxGroups} from '../src/services/commercial-grid-pdf.service.js';
import {pdfText} from './pdf-text.js';

const options=(preprinted=false)=>({version:1,preprinted,billNumber:'BIL-30450',margins:{top:preprinted?40:15,bottom:25,left:15,right:15}});
function sample(kind:'bills'|'invoices'){
 const c=syntheticPrintContext(kind,true);c.document.number=kind==='bills'?'BIL-30450':'INV-00998';
 c.customer.name='SYNTHETIC DISTRICT CUSTOMER';c.firm.name='Synthetic firm header';c.firm.address='Synthetic firm address';c.document.remarks='';
 c.items=[['Anti Scalant','90','1250.00','20250.00','132750.00'],['Bio Cide','90','1000.00','16200.00','106200.00'],['PPF Filter','40','2000.00','14400.00','94400.00']].map(([description,quantity,unitPrice,taxAmount,lineTotal])=>({description,quantity,unitPrice,taxRate:'18',taxAmount,lineTotal}));
 c.totals={subtotal:'282500.00',tax:'50850.00',grandTotal:'333350.00'};return c;
}
const render=(c=sample('bills'),preprinted=false)=>runPdfWorker({type:'commercial-grid',context:c,options:options(preprinted)});

test('bordered Bill is itemized and Invoice is a linked-bill tax summary with exact example totals',async()=>{
 await mkdir('artifacts/commercial-grid',{recursive:true});
 for(const kind of ['bills','invoices'] as const){
  const c=sample(kind),before=JSON.stringify(c),result=await render(c),text=pdfText(result.bytes);
  for(const v of ['282,500.00','50,850.00','333,350.00','18%','SYNTHETIC DISTRICT CUSTOMER'])assert.ok(text.includes(v),kind+v);
  if(kind==='bills'){for(const v of ['Anti Scalant','Bio Cide','PPF Filter','112,500.00','90,000.00','80,000.00'])assert.ok(text.includes(v));}
  else{assert.ok(text.includes('SALES TAX INVOICE'));assert.ok(text.includes('Bill No: BIL-30450'));assert.ok(text.includes('INV-00998'));assert.ok(!text.includes('Anti Scalant'));}
  for(const v of ['FBR','HS Code','DISTRICT & SESSIONS JUDGE RYK'])assert.ok(!text.includes(v));
  assert.equal(text.includes('Withholding Tax (1/5)'),kind==='invoices');assert.equal(text.includes('Balance Sales Tax (4/5)'),kind==='invoices');if(kind==='invoices')for(const v of ['10,170.00','40,680.00'])assert.ok(text.includes(v));
  assert.equal(JSON.stringify(c),before);const parsed=await PDFDocument.load(result.bytes);assert.equal(parsed.getPageCount(),1);
  assert.ok(Math.abs(parsed.getPage(0).getWidth()-595.28)<1);assert.ok(Math.abs(parsed.getPage(0).getHeight()-841.89)<1);
  await writeFile(`artifacts/commercial-grid/${kind}-plain.pdf`,result.bytes);
 }
});

test('both formats omit firm branding and respect physical letter-pad margins on every page',async()=>{
 for(const kind of ['bills','invoices'] as const){
  const c=sample(kind),result=await render(c,true),text=pdfText(result.bytes);
  assert.ok(!text.includes(c.firm.name)&&!text.includes(c.firm.address));assert.ok(text.includes(c.customer.name));
  const task=getDocument({data:new Uint8Array(result.bytes),useSystemFonts:true});
  try{const pdf=await task.promise;for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),content=await page.getTextContent();for(const item of content.items as any[]){if(!item.str?.trim())continue;const x=item.transform[4],y=page.view[3]-item.transform[5];assert.ok(x>=15*72/25.4-.2&&x+item.width<=595.28-15*72/25.4+.2,item.str);assert.ok(y>=40*72/25.4&&y<=841.89-25*72/25.4,item.str);}}}finally{await task.destroy();}
  await writeFile(`artifacts/commercial-grid/${kind}-letterpad.pdf`,result.bytes);
 }
});

test('mixed, zero and unknown rates remain distinct; saved tax is allocated without changing tax rates',async()=>{
 const c=sample('invoices');c.items[1].taxRate='0';c.items[1].taxAmount='0.00';c.items[1].lineTotal='90000.00';c.items[2].taxRate=null as any;
 c.totals.tax='34650.00';c.totals.grandTotal='317150.00';
 assert.equal(commercialTaxGroups(c).length,3);const text=pdfText((await render(c)).bytes);
 for(const value of ['18%','0%','Unknown','Mixed','317,150.00'])assert.ok(text.includes(value),value);
 for(const value of ['Withholding Tax (1/5)','Balance Sales Tax (4/5)','6,930.00','27,720.00'])assert.ok(text.includes(value),value);
});

test('long Bill rows and many items paginate completely within bounded resources',async()=>{
 const c=sample('bills');c.items=Array.from({length:65},(_,i)=>({...c.items[0],description:`ROW-${String(i).padStart(3,'0')} `+'Synthetic long specification '.repeat(i===20?65:4)}));
 c.totals={subtotal:new Decimal('112500').mul(65).toFixed(2),tax:new Decimal('20250').mul(65).toFixed(2),grandTotal:new Decimal('132750').mul(65).toFixed(2)};
 const result=await render(c,true),text=pdfText(result.bytes);assert.ok(result.pages>2);
 for(let i=0;i<65;i++)assert.ok(text.includes(`ROW-${String(i).padStart(3,'0')}`));
 assert.ok(text.split('Detail of Items').length-1>=result.pages-1);assert.equal(text.split('Grand total').length-1,1);
 await writeFile('artifacts/commercial-grid/bills-multipage.pdf',result.bytes);
});

test('large authoritative decimals retain cents; inconsistent amounts and invalid margins fail closed',async()=>{
 const c=sample('bills');c.items=[{...c.items[0],quantity:'1',unitPrice:'999999999999.99',taxAmount:'0.00',taxRate:'0',lineTotal:'999999999999.99'}];c.totals={subtotal:'999999999999.99',tax:'0.00',grandTotal:'999999999999.99'};
 assert.ok(pdfText((await render(c)).bytes).includes('999,999,999,999.99'));
 c.totals.grandTotal='1.00';assert.throws(()=>commercialTaxGroups(c),/disagree/);await assert.rejects(render(c));
 await assert.rejects(runPdfWorker({type:'commercial-grid',context:sample('bills'),options:{...options(true),margins:{top:0}}}));
});


test('Delivery Challan matches supplied structure, retains PO/date and never prints financial columns',async()=>{
 const c=syntheticPrintContext('delivery-challans',true);c.document.number='DC-30450';c.document.remarks='';
 c.customer.name='DISTRICT & SESSIONS JUDGE RYK';c.purchaseOrder={number:'PO-34423',date:'2026-12-12'};
 c.items=[{...c.items[0],description:'Anti Scalant (France)',quantity:'90'},{...c.items[0],description:'Bio Cide',quantity:'90'},{...c.items[0],description:'PPF Filter',quantity:'40'}];
 for(const preprinted of [false,true]){
  const before=JSON.stringify(c),r=await render(c,preprinted),t=pdfText(r.bytes);
  for(const v of ['DELIVERY CHALLAN','DC-30450',c.customer.name,'Dear Sir,','PO-34423','12-12-2026','Name of items','Qty.','Anti Scalant (France)','Bio Cide','PPF Filter'])assert.ok(t.includes(v),v);
  for(const v of ['Currency:','Subtotal','Grand total','GST','Unit price','Total S.T','22.00','20.00','10.00'])assert.ok(!t.includes(v),v);
  assert.equal(t.includes(c.firm.name),!preprinted);assert.equal(JSON.stringify(c),before);
  await writeFile(`artifacts/commercial-grid/delivery-challans-${preprinted?'letterpad':'plain'}.pdf`,r.bytes);
 }
 c.purchaseOrder={number:null,date:null};const missing=pdfText((await render(c,true)).bytes);assert.ok(missing.includes('Not provided'));assert.ok(!missing.includes('12-12-2026'));
 c.items=Array.from({length:80},(_,i)=>({...c.items[0],description:`DC-ROW-${i} `+'Long synthetic description '.repeat(i===15?70:4)}));
 const multi=await render(c,true),t=pdfText(multi.bytes);assert.ok(multi.pages>2);
 for(let i=0;i<80;i++)assert.ok(t.includes(`DC-ROW-${i}`));
 const task=getDocument({data:new Uint8Array(multi.bytes),useSystemFonts:true});
 try{const pdf=await task.promise;for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),content=await page.getTextContent();for(const item of content.items as any[]){if(!item.str?.trim())continue;const x=item.transform[4],y=page.view[3]-item.transform[5];assert.ok(x>=15*72/25.4-.2&&x+item.width<=595.28-15*72/25.4+.2,item.str);assert.ok(y>=40*72/25.4&&y<=841.89-25*72/25.4,item.str);}}}finally{await task.destroy();}
 await writeFile('artifacts/commercial-grid/delivery-challans-multipage.pdf',multi.bytes);
});
