import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {totals} from '../src/services/workflow-policy.service.js';
import {renderCommercialGrid} from '../src/services/commercial-grid-pdf.service.js';
import {amountInWords} from '../src/shared/amount-in-words.js';
import {pdfText} from './pdf-text.js';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
const rows=[{description:'AK-GOODS',quantity:'2',price:'5000',taxRate:'18',lineSection:'items'},{description:'AK-WORKS',quantity:'1',price:'2000',taxRate:'16',lineSection:'works'}];
const sample=(kind:'bills'|'invoices',lines=rows)=>{const c=syntheticPrintContext(kind,true),t=totals(lines);c.firm={name:'M/S A.K. Associates',address:'Sample address',taxNumber:'SAMPLE-NTN',phone:null,email:null,logo:null};c.document={...c.document,number:kind==='bills'?'BIL-SAMPLE-001':'INV-SAMPLE-001',date:'2027-01-01',remarks:''};c.customer.name='Sample Buyer';c.items=t.items.map(r=>({description:r.description,quantity:r.quantity,unitPrice:r.price,taxRate:r.taxRate,taxAmount:r.tax,lineTotal:r.lineTotal}));c.totals={subtotal:t.subtotal,tax:t.taxTotal,grandTotal:t.amount};return c;};
const options=(preprinted=false)=>({version:1,headerStyle:'reference',sectionedTaxes:true,lineMeta:rows.map(r=>({section:r.lineSection,taxInclusive:false})),preprinted,billNumber:'BIL-SAMPLE-001',margins:{top:preprinted?40:15,bottom:25,left:15,right:15},tableRows:{minimumRows:4,rowHeightMm:7}});
test('AK split Bill and goods-only Invoice have exact totals on both papers without mutating contexts',async()=>{
 await mkdir('artifacts/ak-split-tax',{recursive:true});
 for(const kind of ['bills','invoices'] as const)for(const paper of [false,true]){
  const c=sample(kind),before=JSON.stringify(c),bytes=await renderCommercialGrid(c,options(paper)),text=pdfText(bytes);
  if(kind==='bills')for(const expected of ['ITEMS / GOODS','LABOR / WORKS','AK-GOODS','AK-WORKS','GST 18%','PST 16%','11,800.00','2,320.00','14,120.00','Fourteen thousand one hundred twenty rupees only.'])assert.ok(text.includes(expected),expected);
  else{for(const expected of ['11,800.00','10,000.00','1,800.00','18%','BIL-SAMPLE-001'])assert.ok(text.includes(expected),expected);for(const absent of ['16%','PST','14,120.00','2,320.00'])assert.ok(!text.includes(absent),absent);}
  assert.ok(!text.includes('Received by'));assert.ok(!text.includes('Authorized by'));assert.equal(JSON.stringify(c),before);await writeFile(`artifacts/ak-split-tax/${kind}-${paper?'letterpad':'plain'}.pdf`,bytes);
 }
});
test('explicit sections override rate inference; inclusive prices print before-tax unit rates',async()=>{
 const c=sample('bills',[{description:'Inclusive goods',quantity:'1',price:'118',taxRate:'18',lineSection:'items',taxInclusive:true} as any,{description:'18 percent work',quantity:'1',price:'100',taxRate:'18',lineSection:'works'}]);
 const opts={...options(),lineMeta:[{section:'items',taxInclusive:true},{section:'works',taxInclusive:false}]};
 const bill=pdfText(await renderCommercialGrid(c,opts));assert.ok(bill.includes('100.00'));assert.ok(bill.includes('236.00'));
 const invoice=pdfText(await renderCommercialGrid({...c,document:{...c.document,kind:'invoices'}},opts));assert.ok(invoice.includes('118.00'));assert.ok(!invoice.includes('236.00'));assert.ok(!invoice.includes('200.00'));
});
test('works-only invoices show zero GST items and inconsistent input is rejected',async()=>{
 const c=sample('invoices',[rows[1]]),opts={...options(),lineMeta:[{section:'works',taxInclusive:false}]};
 const text=pdfText(await renderCommercialGrid(c,opts));assert.ok(text.includes('No GST items on this bill.'));assert.ok(!text.includes('2,320.00'));assert.ok(!text.includes('16%'));
 await assert.rejects(renderCommercialGrid({...c,totals:{...c.totals,grandTotal:'1.00'}},opts),/disagree/);
 await assert.rejects(renderCommercialGrid(c,options()),/classifications/);
});
test('long split Bills paginate with section continuation headings and text inside page bounds',async()=>{
 const lines=Array.from({length:36},(_,i)=>({...rows[i%2],description:`AK-LONG-${i} `+'Detailed specification '.repeat(i===4?60:4)}));
 const c=sample('bills',lines),opts={...options(true),lineMeta:lines.map(row=>({section:row.lineSection,taxInclusive:false}))};
 const bytes=await renderCommercialGrid(c,opts),task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true});
 try{const doc=await task.promise;assert.ok(doc.numPages>1);let text='';for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n),content=await page.getTextContent();for(const item of content.items as any[]){if(!item.str?.trim())continue;text+=item.str;assert.ok(item.transform[4]>=0&&item.transform[4]+item.width<=page.view[2]+.5,item.str);assert.ok(item.transform[5]>=0&&item.transform[5]<=page.view[3],item.str);}}for(let i=0;i<36;i++)assert.ok(text.includes(`AK-LONG-${i}`));assert.ok(text.includes('(continued)'));assert.equal(text.split('GRAND TOTAL PAYABLE').length-1,1);}finally{await task.destroy();}
 await writeFile('artifacts/ak-split-tax/multipage.pdf',bytes);
});
test('amount-in-words is derived from the actual bill total',()=>{assert.equal(amountInWords('14120'),'Fourteen thousand one hundred twenty rupees only.');assert.equal(amountInWords('0'),'Zero rupees only.');assert.equal(amountInWords('11800.50'),'Eleven thousand eight hundred rupees and fifty paisa only.');assert.throws(()=>amountInWords('-1'));});
