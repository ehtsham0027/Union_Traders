import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {PDFDocument} from '@cantoo/pdf-lib';
import {akInvoiceLayout} from '../src/services/ak-invoice-design.service.js';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {pdfText} from './pdf-text.js';

function context(){
 const c=syntheticPrintContext('invoices');
 c.rendering={...c.rendering,mode:'custom',publishedVersionId:'fixture-version',publishedVersionOrdinal:1,templateName:akInvoiceLayout().name,templateHash:'c'.repeat(64),rendererVersion:'studio-pdfkit-v1',templateSchemaVersion:1};
 c.document.title='Invoice';c.document.number='INV-SYNTHETIC-0040';
 c.firm={name:'M/S A.K. Associates',address:'Synthetic seller address only',taxNumber:'TEST-NTN-001',phone:'0000000000',email:'synthetic@example.test',logo:null};
 c.dependencies=c.dependencies.filter(d=>d.role==='builtin-font');
 c.customer.name='Synthetic buyer for layout verification';
 c.purchaseOrder={number:'PO-SYNTHETIC-001',date:'2026-12-29'};
 c.items=[{description:'Synthetic A4 paper',quantity:'40',unitPrice:'2434.81',taxRate:'18',taxAmount:'17530.63',lineTotal:'114923.03'}];
 c.totals={subtotal:'97392.40',tax:'17530.63',grandTotal:'114923.03'};
 return c;
}
const render=(c=context())=>runPdfWorker({type:'custom',layout:akInvoiceLayout(),context:c,images:{}});

test('A.K. reference invoice uses supported data only, exact totals and compact flow',async()=>{
 const c=context(),before=JSON.stringify(c),result=await render(c),text=pdfText(result.bytes);
 assert.equal(JSON.stringify(c),before);
 for(const value of ['SELLER','BUYER','INV-SYNTHETIC-0040','Synthetic buyer','PO-SYNTHETIC-001','TEST-NTN-001','97,392.40','17,530.63','114,923.03','Grand total','18%'])assert.ok(text.includes(value),value);
 for(const absent of ['FBR','HS CODE','QR','Cashier','Discount','Paid','Balance due','Bank / Cash','9976660','9021554'])assert.ok(!text.includes(absent),absent);
 const pdf=await PDFDocument.load(result.bytes);assert.equal(pdf.getPageCount(),1);
 assert.ok(Math.abs(pdf.getPage(0).getWidth()-595.28)<1);assert.ok(Math.abs(pdf.getPage(0).getHeight()-841.89)<1);
 const bounds=result.bounds![0],items=bounds.filter(b=>b.blockId==='items'),summary=bounds.filter(b=>b.blockId==='subtotal-label');
 assert.ok(summary[0].y-Math.max(...items.map(b=>b.y+b.height))<24,'Summary follows actual rows without a fixed empty table area');
 const seller=bounds.find(b=>b.blockId==='seller-label')!,buyer=bounds.find(b=>b.blockId==='buyer-label')!;
 assert.equal(seller.y,buyer.y);assert.ok(buyer.x>seller.x);
 for(const b of bounds)assert.ok(b.x>=44&&b.x+b.width<=552&&b.y>=0&&b.y+b.height<=842,'All content fits A4');
 await mkdir('artifacts/ak-invoice',{recursive:true});await writeFile('artifacts/ak-invoice/reference-preview.pdf',result.bytes);
});

test('A.K. invoice omits absent optional fields and keeps large decimal values exact',async()=>{
 const c=context();c.firm.address=null;c.firm.phone=null;c.firm.email=null;c.firm.taxNumber=null;c.purchaseOrder={number:null,date:null};
 c.totals.grandTotal='999999999999.99';const result=await render(c),text=pdfText(result.bytes);
 for(const absent of ['NTN:','Phone:','Email:','PO reference:','PO date:','null','undefined'])assert.ok(!text.includes(absent),absent);
 assert.ok(text.includes('999,999,999,999.99'));
});

test('A.K. invoice distinguishes unknown, zero and fractional tax rates without deriving values',async()=>{
 for(const [rate,expected] of [[null,null],['0','0%'],['17.125','17.125%']] as const){
  const c=context();c.items[0].taxRate=rate;const original=JSON.stringify(c);
  const text=pdfText((await render(c)).bytes);
  if(expected)assert.ok(text.includes(expected));else assert.ok(!text.includes('%'),'Unknown rate stays blank');
  assert.ok(text.includes('17,530.63')&&text.includes('114,923.03'),'Authoritative amounts unchanged');assert.equal(JSON.stringify(c),original);
 }
});

test('A.K. invoice wraps and paginates long rows with repeated headers and one final summary',async()=>{
 const c=context();c.customer.name='Synthetic long buyer '.repeat(10);
 c.items=Array.from({length:70},(_,i)=>({...c.items[0],description:`ROW-${String(i).padStart(3,'0')} `+'Synthetic long item specification '.repeat(i===20?55:3)}));
 c.document.remarks='Synthetic remarks '.repeat(80);
 const result=await render(c),text=pdfText(result.bytes);assert.ok(result.pages>2);
 for(let i=0;i<70;i++)assert.ok(text.includes(`ROW-${String(i).padStart(3,'0')}`));
 assert.equal(text.split('Grand total').length-1,1);
 assert.ok(text.split('DESCRIPTION').length-1>=result.pages-1);
 const pages=await PDFDocument.load(result.bytes);assert.equal(pages.getPageCount(),result.pages);
 for(const page of result.bounds!)for(const b of page)assert.ok(b.x>=44&&b.x+b.width<=552&&b.y>=0&&b.y+b.height<=842);
 await writeFile('artifacts/ak-invoice/multipage-preview.pdf',result.bytes);
});
