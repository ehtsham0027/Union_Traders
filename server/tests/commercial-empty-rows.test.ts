import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inflateSync} from 'node:zlib';
import {Decimal} from 'decimal.js';
import {mkdir,writeFile} from 'node:fs/promises';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {pdfText} from './pdf-text.js';

function rectangles(bytes:Buffer){let count=0;for(const m of bytes.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)){let b;try{b=inflateSync(Buffer.from(m[1],'latin1'))}catch{continue}count+=(b.toString('latin1').match(/\bre\s/g)||[]).length;}return count;}

test('Bill, Invoice and DC have fifteen bordered item slots; blanks contain no synthetic values',async()=>{
 await mkdir('artifacts/empty-document-rows',{recursive:true});
 for(const kind of ['bills','invoices','delivery-challans'] as const){
  const c=syntheticPrintContext(kind,true);c.document.remarks='';
  const before=JSON.stringify(c),result=await runPdfWorker({type:'commercial-grid',context:c,options:{version:1,preprinted:true,billNumber:'BIL-SYNTHETIC',margins:{top:40,bottom:25,left:15,right:15}}});
  assert.equal(result.pages,1);const columns=kind==='bills'?5:kind==='invoices'?7:3;
  const chrome=kind==='delivery-challans'?0:4,summaryRows=kind==='bills'?3:kind==='invoices'?1:0;
  assert.equal(rectangles(result.bytes),chrome+columns*(1+15+summaryRows),'Each blank slot has every column bordered: '+kind);
  const text=pdfText(result.bytes);assert.ok(!text.includes('Placeholder'));assert.ok(!/(?<![0-9])0\.00/.test(text));assert.equal(JSON.stringify(c),before);
  if(kind!=='delivery-challans')assert.equal(text.split(kind==='bills'?'Grand total':'Total').length>1,true);
  await writeFile(`artifacts/empty-document-rows/${kind}.pdf`,result.bytes);
 }
});

test('reference Bill/Invoice keep blanks after actual data and retain all rows above fifteen',async()=>{
 for(const kind of ['bills','invoices'] as const)for(const count of [1,3,15,17]){
  const c=syntheticPrintContext(kind,true);c.document.remarks='';c.firm.logo=null;c.firm.address=null;c.purchaseOrder={number:null,date:null};
  c.items=Array.from({length:count},(_,i)=>({...c.items[0],description:`ACTUAL-ROW-${i}`,taxRate:String(i)}));
  c.totals={subtotal:new Decimal(20).mul(count).toFixed(2),tax:new Decimal(2).mul(count).toFixed(2),grandTotal:new Decimal(22).mul(count).toFixed(2)};
  const before=JSON.stringify(c),result=await runPdfWorker({type:'commercial-grid',context:c,options:{version:1,headerStyle:'reference',preprinted:true,billNumber:'BIL-SYNTHETIC',margins:{top:15,bottom:15,left:15,right:15}}});
  assert.equal(result.pages,1);const columns=kind==='bills'?5:7,summaryRows=kind==='bills'?3:1;
  assert.equal(rectangles(result.bytes),2+columns*(1+Math.max(15,count)+summaryRows),kind+' count '+count);
  const text=pdfText(result.bytes);if(kind==='bills')for(let i=0;i<count;i++)assert.ok(text.includes(`ACTUAL-ROW-${i}`));else assert.equal(text.split('Bill No: BIL-SYNTHETIC').length-1,count);
  assert.equal(JSON.stringify(c),before);
 }
});
