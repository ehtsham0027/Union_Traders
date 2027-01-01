import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {PDFDocument} from '@cantoo/pdf-lib';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {renderCommercialGrid} from '../src/services/commercial-grid-pdf.service.js';
import {pdfText} from './pdf-text.js';
const modes=[{name:'ak',headerStyle:'reference',sectionedTaxes:true},{name:'umer',headerStyle:'umer'},{name:'four-star',headerStyle:'bordered'}];
function context(tax='50850.00',kind:'bills'|'invoices'='invoices'){
 const c=syntheticPrintContext(kind,true);c.document={...c.document,number:kind==='invoices'?'INV-SAMPLE-001':'BIL-SAMPLE-001',date:'2027-01-01',remarks:''};c.firm.logo=null;c.items=[{description:'Sample goods',quantity:'1',unitPrice:'282500.00',taxRate:'18',taxAmount:tax,lineTotal:String(282500+Number(tax))}];c.totals={subtotal:'282500.00',tax,grandTotal:c.items[0].lineTotal};return c;
}
const options=(mode:typeof modes[number],preprinted=true)=>({version:1,headerStyle:mode.headerStyle,sectionedTaxes:!!mode.sectionedTaxes,preprinted,billNumber:'BIL-SAMPLE-001',margins:{top:preprinted?65:15,bottom:25,left:20,right:10},tableRows:{minimumRows:10,rowHeightMm:6}});
test('all firm Invoices show the reference one-fifth allocation in the existing tax table on both papers',async()=>{
 await mkdir('artifacts/invoice-tax-allocation',{recursive:true});
 for(const mode of modes)for(const preprinted of [true,false]){
  const c=context(),before=JSON.stringify(c),bytes=await renderCommercialGrid(c,options(mode,preprinted)),text=pdfText(bytes);
  for(const value of ['Withholding Tax (1/5)','Balance Sales Tax (4/5)','10,170.00','40,680.00','50,850.00','333,350.00'])assert.ok(text.includes(value),mode.name+value);
  for(const label of ['Withholding Tax (1/5)','Balance Sales Tax (4/5)','Signature','Stamp'])assert.equal(text.split(label).length-1,1,label);
  assert.ok(text.indexOf('Withholding Tax')>text.indexOf('Bill No: BIL-SAMPLE-001'));assert.ok(text.indexOf('Balance Sales Tax')<text.indexOf('Signature'));assert.equal(JSON.stringify(c),before);assert.equal((await PDFDocument.load(bytes)).getPageCount(),1);
  await writeFile('artifacts/invoice-tax-allocation/'+mode.name+'-'+(preprinted?'invoices':'plain')+'.pdf',bytes);
 }
});
test('allocation rounds to currency cents, reconciles residual and stays absent from Bills',async()=>{
 for(const mode of modes){
  for(const [tax,w,b] of [['0.00','0.00','0.00'],['0.03','0.01','0.02'],['0.02','0.00','0.02']]){
   const text=pdfText(await renderCommercialGrid(context(tax),options(mode)));assert.ok(text.includes('Withholding Tax (1/5)'));assert.ok(text.includes(w)&&text.includes(b));
  }
  const text=pdfText(await renderCommercialGrid(context('50850.00','bills'),options(mode)));assert.ok(!text.includes('Withholding Tax')&&!text.includes('Balance Sales Tax'));
 }
});
