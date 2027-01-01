import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pdfFilename,pdfDisposition,responsePdfFilename,businessPdfFilename} from '../src/shared/pdf-filename.js';

test('document numbers become portable PDF filenames and safe inline/download headers',()=>{
 for(const number of ['INV-000040','BIL-000002','DC-000009','QT-000001','AK 2026-40','Ø§Ù†ÙˆØ§Ø¦Ø³-40']){
  assert.equal(pdfFilename(number),number+'.pdf');
  for(const inline of [true,false]){
   const header=pdfDisposition(number+'.pdf',inline);
   assert.ok(header.startsWith(inline?'inline;':'attachment;'));
   assert.equal(responsePdfFilename(header),number+'.pdf');
   assert.ok(!/[\r\n]/.test(header));
  }
 }
 assert.equal(pdfFilename('INV/2026:000040'),'INV-2026-000040.pdf');
 assert.equal(pdfFilename('CON'),'_CON.pdf');
 assert.equal(pdfFilename(''),'document.pdf');
 assert.equal(pdfFilename('INV-000040.pdf'),'INV-000040.pdf');
 assert.equal(pdfFilename('x'.repeat(300)).length,184);
 const unsafe='../../INV\\0040"\r\nX: test';
 assert.ok(!/[\\/:*?"<>|\r\n]/.test(pdfFilename(unsafe)));
 assert.equal(responsePdfFilename("attachment; filename*=UTF-8''%xx; filename=INV-0040.pdf"),'INV-0040.pdf');
 assert.equal(responsePdfFilename(null),'document.pdf');
 assert.doesNotThrow(()=>pdfDisposition('x'.repeat(179)+'??'));
 assert.doesNotThrow(()=>pdfDisposition('INV-\ud800'));
});

test('Bill and Invoice names include a safe firm prefix and retain their complete number',()=>{
 assert.equal(businessPdfFilename('bills','BIL-000004','Four Star and Company'),'Four Star and Company - BIL-000004.pdf');
 assert.equal(businessPdfFilename('invoices','INV-000004','Umer Traders'),'Umer Traders - INV-000004.pdf');
 assert.equal(businessPdfFilename('bills','BIL/000004','A/K:Firm'),'A-K-Firm - BIL-000004.pdf');
 assert.equal(businessPdfFilename('delivery-challans','DC-000004','Four Star'),'DC-000004.pdf');
 assert.equal(businessPdfFilename('bills','BIL-000004',''),'BIL-000004.pdf');
 const long=businessPdfFilename('bills','BIL-000004','A'.repeat(300));assert.ok(long.endsWith(' - BIL-000004.pdf'));assert.ok(long.length<=184);
 for(const inline of [true,false]){const name=businessPdfFilename('bills','BIL-000004','Sample Firm');assert.equal(responsePdfFilename(pdfDisposition(name,inline)),name);}
});
