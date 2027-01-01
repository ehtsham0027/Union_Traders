import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {Decimal} from 'decimal.js';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {pdfText} from './pdf-text.js';

const sample=(kind:'bills'|'invoices')=>{
 const c=syntheticPrintContext(kind,true);c.firm={name:'M/S A.K. Associates',address:'SYNTHETIC SELLER ADDRESS',phone:'SYNTHETIC PHONE',email:null,taxNumber:'SYNTHETIC-NTN',logo:null};
 c.customer.name='SYNTHETIC BUYER';c.document.number=kind==='bills'?'BIL-SAMPLE-001':'INV-SAMPLE-001';c.document.date='2026-12-28';c.document.remarks='';c.purchaseOrder={number:'PO-SAMPLE-001',date:'2026-12-12'};c.items=[{description:'Synthetic reference item',quantity:'2',unitPrice:'100.00',taxRate:'18',taxAmount:'36.00',lineTotal:'236.00'}];c.totals={subtotal:'200.00',tax:'36.00',grandTotal:'236.00'};return c;
};
const render=(c=sample('bills'),preprinted=true,top=40)=>runPdfWorker({type:'commercial-grid',context:c,options:{version:1,headerStyle:'reference',preprinted,billNumber:'BIL-SAMPLE-001',margins:{top:preprinted?top:15,bottom:25,left:15,right:15}}});

test('reference two-row heading, Seller/Buyer boxes and correct separate Bill/Invoice tables on both paper modes',async()=>{
 await mkdir('artifacts/ak-reference-implementation',{recursive:true});
 for(const kind of ['bills','invoices'] as const)for(const preprinted of [true,false]){
  const c=sample(kind),before=JSON.stringify(c),result=await render(c,preprinted),text=pdfText(result.bytes),title=kind==='bills'?'BILL':'SALE INVOICE';
  for(const value of [title,c.document.number,'28-12-2026','SELLER','BUYER',c.firm.name,c.customer.name,'PO-SAMPLE-001','12-12-2026','200.00','36.00','236.00','18%'])assert.ok(text.includes(value),value);
  assert.equal(text.split(c.firm.name).length-1,preprinted?1:2,'Only plain paper repeats firm in top header');
  assert.equal(text.includes('Synthetic reference item'),kind==='bills');if(kind==='invoices')assert.ok(text.includes('Bill No: BIL-SAMPLE-001'));
  for(const value of ['FBR','HS CODE','Cashier','Withholding','Payment status','Paid','Balance due'])assert.ok(!text.includes(value),value);
  const task=getDocument({data:new Uint8Array(result.bytes),useSystemFonts:true});
  try{
   const pdf=await task.promise,page=await pdf.getPage(1),content=await page.getTextContent(),items=content.items as any[],find=(value:string)=>{const item=items.find(i=>i.str===value);assert.ok(item,value);return item;};
   const heading=find(title),number=find(`${kind==='bills'?'Bill':'Invoice'} No: ${c.document.number}`),date=find('Date: 28-12-2026'),seller=find('SELLER'),buyer=find('BUYER');
   assert.ok(heading.height>number.height);assert.ok(heading.fontName!==number.fontName,'Heading is bold');assert.ok(heading.transform[5]>number.transform[5]);assert.ok(Math.abs(number.transform[5]-date.transform[5])<.1,'Number/date share second row');assert.ok(Math.abs(seller.transform[5]-buyer.transform[5])<.1,'Boxes share horizontal row');assert.ok(seller.transform[4]<buyer.transform[4]);assert.ok(number.transform[5]>seller.transform[5]);
   for(const item of items){if(!item.str?.trim())continue;assert.ok(item.transform[4]>=15*72/25.4-.2&&item.transform[4]+item.width<=595.28-15*72/25.4+.2,item.str);if(preprinted)assert.ok(page.view[3]-item.transform[5]>=40*72/25.4,item.str);}
  }finally{await task.destroy();}
  assert.equal(JSON.stringify(c),before);await writeFile(`artifacts/ak-reference-implementation/${kind}-${preprinted?'preprinted':'plain'}.pdf`,result.bytes);
 }
});

test('reference wraps long seller/buyer details, repeats page headers, allows top above 65 and fails impossible geometry',async()=>{
 const c=sample('bills');c.firm.address='Long seller address '.repeat(10);c.customer.name='Long buyer name '.repeat(10);c.items=Array.from({length:70},(_,i)=>({...c.items[0],description:`REFERENCE-${i} `+'Long specification '.repeat(i===10?80:3)}));
 c.totals={subtotal:new Decimal(200).mul(70).toFixed(2),tax:new Decimal(36).mul(70).toFixed(2),grandTotal:new Decimal(236).mul(70).toFixed(2)};
 const result=await render(c,true,80);assert.ok(result.pages>2);
 const task=getDocument({data:new Uint8Array(result.bytes),useSystemFonts:true});let text='';
 try{const pdf=await task.promise;assert.equal(pdf.numPages,result.pages);for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){const content=await (await pdf.getPage(pageNumber)).getTextContent();text+=content.items.map(item=>'str' in item?item.str:'').join('');}}finally{await task.destroy();}
 for(let i=0;i<70;i++)assert.ok(text.includes(`REFERENCE-${i}`),`Missing item REFERENCE-${i}`);assert.equal(text.split('SELLER').length-1,result.pages);assert.equal(text.split('Grand total').length-1,1);
 await assert.rejects(render(c,true,230));await writeFile('artifacts/ak-reference-implementation/multipage.pdf',result.bytes);
});
