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
test('Umer split Bill matches goods/works reference totals on both papers, signature and stamp',async()=>{
 await mkdir('artifacts/umer-split-tax',{recursive:true});
 const lines=[{description:'LIQUID SOAP DISPENSER',quantity:'50',price:'1440',taxRate:'18',lineSection:'items'},{description:'LIQUID SOAP FOR DISPENSER',quantity:'50',price:'1600',taxRate:'18',lineSection:'items'},{description:'INSTALLATION AND FITTING',quantity:'1',price:'5000',taxRate:'16',lineSection:'works'}];
 for(const paper of [false,true]){
 const c=sample('bills',lines);c.firm.name='Umer Traders & General Order Suppliers';const before=JSON.stringify(c);
 const opts={...options(paper),headerStyle:'umer',sectionedTaxes:false,umerSections:true,lineMeta:lines.map(r=>({section:r.lineSection,taxInclusive:false})),margins:{top:paper?65:15,bottom:25,left:15,right:15},tableRows:{minimumRows:12,rowHeightMm:7}};
 const bytes=await renderCommercialGrid(c,opts),text=pdfText(bytes);
 for(const v of ['Detail of Items / Works','A. MATERIALS / GOODS','B. SERVICES / WORKS','Materials Total','Works Total','157,000.00','GST 18% (PKR)','PST 16% (PKR)','27,360.00','800.00','185,160.00'])assert.ok(text.includes(v),v);
 assert.ok(!text.includes('Received by')&&!text.includes('Authorized by'));assert.equal(JSON.stringify(c),before);
 await writeFile('artifacts/umer-split-tax/bill-'+(paper?'letterpad':'plain')+'.pdf',bytes);
 }
});
test('Umer explicit sections and inclusive prices retain authoritative totals; long rows paginate',async()=>{
 const lines=Array.from({length:36},(_,i)=>({description:'UMER-LONG-'+i+' specification '.repeat(i===3?80:4),quantity:'1',price:'118',taxRate:'18',taxInclusive:true,lineSection:i%2?'works':'items'}));
 const c=sample('bills',lines),opts={...options(true),headerStyle:'umer',sectionedTaxes:false,umerSections:true,lineMeta:lines.map(r=>({section:r.lineSection,taxInclusive:true}))};
 const bytes=await renderCommercialGrid(c,opts),text=pdfText(bytes);for(let i=0;i<36;i++)assert.ok(text.includes('UMER-LONG-'+i));assert.ok(text.includes('100.00'));assert.ok(text.includes('4,248.00'));assert.ok(text.includes('PST 18%'));assert.ok(text.includes('(continued)'));
 await assert.rejects(renderCommercialGrid({...c,totals:{...c.totals,grandTotal:'1.00'}},opts),/disagree/);
});
