import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {totals} from '../src/services/workflow-policy.service.js';
import {renderCommercialGrid} from '../src/services/commercial-grid-pdf.service.js';
import {pdfText} from './pdf-text.js';
const modes=[{name:'ak',headerStyle:'reference',sectionedTaxes:true},{name:'umer',headerStyle:'umer',umerSections:true},{name:'four-star',headerStyle:'bordered',fourStarSections:true}];
test('alignment samples preserve exact numbers and wrapped descriptions across firm Bill and Invoice formats',async()=>{
 await mkdir('artifacts/document-alignment',{recursive:true});
 const lines=[{description:'Alignment goods detailed specification with a long description that wraps across multiple lines in its printed table cell',quantity:'13',price:'1234.50',taxRate:'18',lineSection:'items'},{description:'Alignment works',quantity:'2',price:'2000',taxRate:'16',lineSection:'works'}],t=totals(lines);
 for(const mode of modes)for(const kind of ['bills','invoices'] as const){
 const c=syntheticPrintContext(kind,true);c.firm.name='Sample '+mode.name;c.firm.logo=null;c.document.number=kind==='bills'?'BIL-000004':'INV-000004';c.document.date='2027-01-01';c.document.remarks='';c.customer.name='Alignment customer';c.items=t.items.map(r=>({description:r.description,quantity:r.quantity,unitPrice:r.price,taxRate:r.taxRate,taxAmount:r.tax,lineTotal:r.lineTotal}));c.totals={subtotal:t.subtotal,tax:t.taxTotal,grandTotal:t.amount};const before=JSON.stringify(c);
 const bytes=await renderCommercialGrid(c,{version:1,headerStyle:mode.headerStyle,sectionedTaxes:!!mode.sectionedTaxes,umerSections:kind==='bills'&&!!mode.umerSections,fourStarSections:kind==='bills'&&!!mode.fourStarSections,preprinted:true,billNumber:'BIL-000004',tableRows:{minimumRows:4,rowHeightMm:10},margins:{top:40,bottom:25,left:20,right:10},lineMeta:lines.map(r=>({section:r.lineSection,taxInclusive:false}))});
 assert.equal(JSON.stringify(c),before);const text=pdfText(bytes);assert.ok(text.includes(c.document.number));assert.ok(text.includes('01-01-2027'));assert.equal(text.split('Signature').length-1,1);assert.equal(text.split('Stamp').length-1,1);assert.ok(text.includes(kind==='invoices'&&mode.name==='ak'?'18,937.23':'23,577.23'));
 await writeFile('artifacts/document-alignment/'+mode.name+'-'+kind+'.pdf',bytes);
 }
});

test('each firm keeps signature/stamp once on the final page of long Bills and Invoices',async()=>{
 for(const mode of modes)for(const kind of ['bills','invoices'] as const){
 const c=syntheticPrintContext(kind,true),t=totals(Array.from({length:38},(_,i)=>({description:'Long sample goods '+i,quantity:'1',price:'100',taxRate:String(i+1),lineSection:'items'})));
 c.document.remarks='Final sample remarks';c.firm.logo=null;c.items=t.items.map(r=>({description:r.description,quantity:r.quantity,unitPrice:r.price,taxRate:r.taxRate,taxAmount:r.tax,lineTotal:r.lineTotal}));c.totals={subtotal:t.subtotal,tax:t.taxTotal,grandTotal:t.amount};
 const bytes=await renderCommercialGrid(c,{version:1,headerStyle:mode.headerStyle,sectionedTaxes:!!mode.sectionedTaxes,umerSections:kind==='bills'&&!!mode.umerSections,fourStarSections:kind==='bills'&&!!mode.fourStarSections,preprinted:true,billNumber:null,margins:{top:40,bottom:25,left:20,right:10},tableRows:{minimumRows:10,rowHeightMm:6}}),text=pdfText(bytes);
 assert.equal(text.split('Signature').length-1,1);assert.equal(text.split('Stamp').length-1,1);assert.equal(text.split('Withholding Tax (1/5)').length-1,kind==='invoices'?1:0);assert.equal(text.split('Balance Sales Tax (4/5)').length-1,kind==='invoices'?1:0);assert.ok(text.indexOf('Signature')>text.indexOf('Final sample remarks'));
 await writeFile('artifacts/document-alignment/'+mode.name+'-'+kind+'-long.pdf',bytes);
 }
});
