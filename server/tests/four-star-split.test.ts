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
test('Four Star split Bill matches goods/works reference totals on both papers, signature and stamp',async()=>{
 await mkdir('artifacts/four-star-split',{recursive:true});
 const lines=[{description:'LIQUID SOAP DISPENSER',quantity:'50',price:'1440',taxRate:'18',lineSection:'items'},{description:'LIQUID SOAP FOR DISPENSER',quantity:'50',price:'1600',taxRate:'18',lineSection:'items'},{description:'INSTALLATION AND FITTING',quantity:'1',price:'5000',taxRate:'16',lineSection:'works'}];
 for(const paper of [false,true]){
 const c=sample('bills',lines);c.firm.name='Four Star and Company';const before=JSON.stringify(c);
 const opts={...options(paper),headerStyle:'bordered',sectionedTaxes:false,fourStarSections:true,lineMeta:lines.map(r=>({section:r.lineSection,taxInclusive:false})),margins:{top:paper?65:15,bottom:25,left:15,right:15},tableRows:{minimumRows:12,rowHeightMm:7}};
 const bytes=await renderCommercialGrid(c,opts),text=pdfText(bytes);
 for(const v of ['SUPPLY OF GOODS','EXECUTION OF WORKS','Total Goods Value','Total Works Value','152,000.00','GST on Goods (18%)','PST on Works (16%)','27,360.00','800.00','185,160.00'])assert.ok(text.includes(v),v);
 const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true});try{const doc=await task.promise,page=await doc.getPage(1),items=(await page.getTextContent()).items as any[];const desc=items.find(v=>v.str==='Description of Works');assert.ok(desc);const qty=items.find(v=>v.str==='Qty'&&Math.abs(v.transform[5]-desc.transform[5])<1);assert.ok(qty&&qty.transform[4]<desc.transform[4],'Works quantity precedes description');}finally{await task.destroy();}
 assert.ok(!text.includes('Received by')&&!text.includes('Authorized by'));assert.equal(JSON.stringify(c),before);
 await writeFile('artifacts/four-star-split/bill-'+(paper?'letterpad':'plain')+'.pdf',bytes);
 }
});
test('Four Star explicit sections and inclusive prices retain authoritative totals; long rows paginate',async()=>{
 const lines=Array.from({length:36},(_,i)=>({description:'UMER-LONG-'+i+' specification '.repeat(i===3?80:4),quantity:'1',price:'118',taxRate:'18',taxInclusive:true,lineSection:i%2?'works':'items'}));
 const c=sample('bills',lines),opts={...options(true),headerStyle:'bordered',sectionedTaxes:false,fourStarSections:true,lineMeta:lines.map(r=>({section:r.lineSection,taxInclusive:true}))};
 const bytes=await renderCommercialGrid(c,opts),text=pdfText(bytes);for(let i=0;i<36;i++)assert.ok(text.includes('UMER-LONG-'+i));assert.ok(text.includes('100.00'));assert.ok(text.includes('4,248.00'));assert.ok(text.includes('PST on Works (18%)'));assert.ok(text.includes('(continued)'));
 await assert.rejects(renderCommercialGrid({...c,totals:{...c.totals,grandTotal:'1.00'}},opts),/disagree/);
});
