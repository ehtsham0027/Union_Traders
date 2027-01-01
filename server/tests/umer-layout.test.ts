import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PDFDocument,PDFRawStream,decodePDFRawStream} from '@cantoo/pdf-lib';
import {mkdir,writeFile} from 'node:fs/promises';
import {getDocument,OPS} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';

const sample=(kind:'bills'|'invoices'|'delivery-challans')=>{
 const c=syntheticPrintContext(kind,true);c.firm.name='Umer Traders - SYNTHETIC';c.firm.logo=null;c.document.number=kind==='bills'?'BIL-000003':kind==='invoices'?'INV-000003':'DC-000003';c.document.date='2026-12-30';c.document.remarks='';c.customer.name='SYNTHETIC CUSTOMER';c.purchaseOrder={number:'PO-SYNTHETIC',date:'2026-12-28'};
 c.items=[{description:'LIQUID SOAP DISPENSER',quantity:'50',unitPrice:'1440.00',taxRate:'18',taxAmount:'12960.00',lineTotal:'84960.00'},{description:'LIQUID SOAP FOR DISPENSER',quantity:'50',unitPrice:'1600.00',taxRate:'18',taxAmount:'14400.00',lineTotal:'94400.00'}];c.totals={subtotal:'152000.00',tax:'27360.00',grandTotal:'179360.00'};return c;
};
const render=(c=sample('bills'),preprinted=true)=>runPdfWorker({type:'commercial-grid',context:c,options:{version:1,headerStyle:'umer',preprinted,billNumber:'BIL-000003',tableRows:{minimumRows:12,rowHeightMm:7},margins:{top:preprinted?40:15,bottom:25,left:15,right:15}}});
test('Umer monochrome layout: boxed metadata, correct columns, horizontal totals, both papers, no filled paths',async()=>{
 await mkdir('artifacts/umer-layout',{recursive:true});
 for(const kind of ['bills','invoices','delivery-challans'] as const)for(const preprinted of [true,false]){
  const c=sample(kind),before=JSON.stringify(c),result=await render(c,preprinted),task=getDocument({data:new Uint8Array(result.bytes),useSystemFonts:true});
  let count=0;const decoded=await PDFDocument.load(result.bytes);for(const [,object]of decoded.context.enumerateIndirectObjects()){if(!(object instanceof PDFRawStream))continue;const data=Buffer.from(decodePDFRawStream(object).decode()).toString('latin1');for(const r of data.matchAll(/([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) re\b/g))if(Math.abs(Number(r[4])-7*72/25.4)<.01)count++;}assert.equal(count,12*(kind==='bills'?5:kind==='invoices'?7:3),'Twelve data rows, all with seven mm height');
  try{
   const pdf=await task.promise;assert.equal(pdf.numPages,1);const page=await pdf.getPage(1),items=(await page.getTextContent()).items.filter((i:any)=>i.str?.trim()) as any[],all=items.map(i=>i.str).join(' ');const find=(s:string)=>{const item=items.find(i=>i.str===s);assert.ok(item,s);return item;};
   for(const s of [c.document.number,'Customer Name','30-12-2026',c.customer.name])assert.ok(all.includes(s),s);assert.equal(all.includes(c.firm.name),!preprinted);assert.ok(find(kind==='bills'?'BILL':kind==='invoices'?'SALE INVOICE':'DELIVERY CHALLAN').transform[5]>find(kind==='delivery-challans'?'Date':'Date: 30-12-2026').transform[5]);
   if(kind==='bills'){
    const headings=['Sr.#','Detail of Items','Rate','Qty','Amount (PKR)'].map(find);assert.ok(headings.every((v,i)=>i===0||v.transform[4]>headings[i-1].transform[4]));
    for(const s of ['LIQUID SOAP DISPENSER','LIQUID SOAP FOR DISPENSER','1,440.00','1,600.00','72,000.00','80,000.00'])assert.ok(all.includes(s),s);
   }else if(kind==='invoices'){assert.ok(all.includes('Bill No: BIL-000003')&&all.includes('Value excl. S.T')&&all.includes('18%'));assert.ok(!all.includes('LIQUID SOAP'));}
   if(kind!=='delivery-challans'){
    const labels=['Subtotal (PKR)','GST 18% (PKR)','Grand Total (PKR)'].map(find);assert.ok(labels.every(v=>Math.abs(v.transform[5]-labels[0].transform[5])<.1));assert.ok(labels[0].transform[4]<labels[1].transform[4]&&labels[1].transform[4]<labels[2].transform[4]);
    for(const s of ['152,000.00','27,360.00','179,360.00']){const total=items.filter(i=>i.str===s).at(-1);assert.ok(total&&total.transform[5]<labels[0].transform[5],s+' summary value below its label');}
   }else{for(const s of ['Subtotal','GST','Grand Total','152,000.00','27,360.00','179,360.00','Rate'])assert.ok(!all.includes(s),s);assert.ok(all.includes('PO-SYNTHETIC')&&all.includes('28-12-2026'));}
   const ops=await page.getOperatorList();for(const op of [OPS.fill,OPS.eoFill,OPS.fillStroke,OPS.eoFillStroke])assert.ok(!ops.fnArray.includes(op),'No filled background or colored cells');
   for(const item of items)assert.ok(item.transform[4]>=42&&item.transform[4]+item.width<=554,item.str);
  }finally{await task.destroy();}
  assert.equal(JSON.stringify(c),before);await writeFile(`artifacts/umer-layout/${kind}-${preprinted?'preprinted':'plain'}.pdf`,result.bytes);
 }
});
test('Umer tall/many items retain exact totals, mixed rates and repeat headers without clipping',async()=>{
 const c=sample('bills');c.customer.name='Long customer name '.repeat(10);c.items=Array.from({length:40},(_,i)=>({...c.items[0],description:`UMERITEM-${i} `+'Long specification '.repeat(i===5?70:2)}));c.totals={subtotal:'2880000.00',tax:'518400.00',grandTotal:'3398400.00'};
 const result=await render(c),task=getDocument({data:new Uint8Array(result.bytes),useSystemFonts:true});let text='';
 try{const pdf=await task.promise;assert.ok(pdf.numPages>1);for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),items=(await page.getTextContent()).items as any[];text+=items.map(i=>i.str||'').join(' ');assert.ok(items.some(i=>i.str==='BILL'));}}finally{await task.destroy();}
 for(let i=0;i<40;i++)assert.ok(text.includes(`UMERITEM-${i}`));for(const s of ['2,880,000.00','518,400.00','3,398,400.00'])assert.ok(text.includes(s),s);assert.equal(text.split('Grand Total (PKR)').length-1,1);
 const mixed=sample('invoices');mixed.items[0].taxRate=null;const m=await render(mixed);assert.ok(m.bytes.length>0);await writeFile('artifacts/umer-layout/multipage.pdf',result.bytes);
});
