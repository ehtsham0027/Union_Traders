import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {totals} from '../src/services/workflow-policy.service.js';
import {renderCommercialGrid} from '../src/services/commercial-grid-pdf.service.js';
import {pdfText} from './pdf-text.js';
import {PDFDocument} from '@cantoo/pdf-lib';
const line={description:'Changeover switch 50 amp',quantity:'1',price:'3200',taxRate:'18',lineSection:'items'};
function context(kind:'bills'|'invoices'='bills',count=1){const c=syntheticPrintContext(kind,true),t=totals(Array.from({length:count},(_,i)=>({...line,description:line.description+' '+(i+1)})));c.firm={name:'Sample A.K. Associates',address:'Shop No 1 Labour Office, Sample District Courts, Example Town',taxNumber:'SAMPLE-NTN',phone:'00000000000',email:'sample@example.test',logo:null};c.customer.name='Sample Government Graduate College';c.purchaseOrder={number:'PO-SAMPLE-15565',date:'2027-01-01'};c.document={...c.document,number:kind==='bills'?'BIL-000005':'INV-000005',date:'2027-01-01',remarks:''};c.items=t.items.map(r=>({description:r.description,quantity:r.quantity,unitPrice:r.price,taxRate:r.taxRate,taxAmount:r.tax,lineTotal:r.lineTotal}));c.totals={subtotal:t.subtotal,tax:t.taxTotal,grandTotal:t.amount};return c;}
const options={version:1,headerStyle:'reference',sectionedTaxes:true,preprinted:true,billNumber:'BIL-000005',margins:{top:65,bottom:25,left:20,right:10},tableRows:{minimumRows:10,rowHeightMm:6}};
test('AK sample reserves signature and stamp, retains writing rows and fits a normal Bill on A4',async()=>{
 await mkdir('artifacts/ak-print-position',{recursive:true});const c=context(),before=JSON.stringify(c),bytes=await renderCommercialGrid(c,options),text=pdfText(bytes),pdf=await PDFDocument.load(bytes);
 for(const value of ['Signature','Stamp','BIL-000005','01-01-2027','3,200.00','576.00','3,776.00'])assert.ok(text.includes(value),value);assert.equal(pdf.getPageCount(),1);assert.equal(JSON.stringify(c),before);assert.ok(!text.includes('Received by')&&!text.includes('Authorized by'));
 await writeFile('artifacts/ak-print-position/ak-bill.pdf',bytes);
 const invoice=await renderCommercialGrid(context('invoices'),options),invoiceText=pdfText(invoice);assert.ok(invoiceText.includes('Signature')&&invoiceText.includes('Stamp'));await writeFile('artifacts/ak-print-position/ak-invoice.pdf',invoice);
});
test('AK long Bills keep exactly one signature/stamp area after the grand total',async()=>{
 const bytes=await renderCommercialGrid(context('bills',38),options),text=pdfText(bytes);assert.equal(text.split('Signature').length-1,1);assert.equal(text.split('Stamp').length-1,1);assert.ok(text.indexOf('Signature')>text.indexOf('GRAND TOTAL PAYABLE'));await writeFile('artifacts/ak-print-position/ak-long-bill.pdf',bytes);
});
