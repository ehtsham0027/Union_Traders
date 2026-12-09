import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mergeOcr,markManual,acceptConflict,emptyLine,withCalculatedTax,extractedTaxRate,editorPayload,type EditorData} from '../../src/editor-model.ts';
const blank=():EditorData=>({firm:'',firmId:'',customer:'',customerId:null,date:'',po:'',poDate:'',remarks:'',internalNotes:'',items:[],documentNotes:{},ocrReview:{}});
test('OCR populates shared editor, tracks evidence and preserves manual corrections on rerun',()=>{
 const first=mergeOcr(blank(),'OCR-1',{customer:'OCR Buyer',po:'PO-1'},[{description:'OCR work',quantity:'2',price:'10',tax:'0',}]);
 assert.equal(first.conflicts.length,0);assert.equal(first.data.customer,'OCR Buyer');assert.equal(first.data.ocrReview.customer.manual,false);
 const id=first.rowIds[0];let corrected=markManual(first.data,`items.${id}.quantity`,'3');corrected=markManual(corrected,'customer','Corrected Buyer');
 corrected.items.push({...emptyLine(),description:'Manual extra'});
 const again=mergeOcr(corrected,'OCR-1',{customer:'New OCR Buyer',po:'PO-1'},[{description:'OCR work',quantity:'2',price:'12',tax:'0',}],first.rowIds);
 assert.equal(again.data.customer,'Corrected Buyer');assert.equal(again.data.items[0].quantity,'3');assert.equal(again.data.items.length,2);assert.equal(again.data.items[1].description,'Manual extra');
 assert.equal(again.data.items[0].price,'12');assert.equal(again.conflicts.length,2);assert.equal(again.data.ocrReview[`items.${id}.quantity`].originalValue,'2');
 const accepted=acceptConflict(again.data,again.conflicts.find(c=>c.path==='customer')!,'OCR-1');assert.equal(accepted.customer,'New OCR Buyer');
});
test('starting manually before OCR produces explicit field conflicts and keeps existing rows',()=>{
 let manual=markManual(blank(),'customer','Manual Buyer');manual.items=[{...emptyLine(),description:'Manual item'}];
 const result=mergeOcr(manual,'OCR-2',{customer:'Extracted Buyer'},[{description:'PO product',quantity:'1',price:'5',tax:'0',}]);
 assert.equal(result.conflicts.length,1);assert.equal(result.data.customer,'Manual Buyer');assert.equal(result.data.items.length,2);assert.equal(result.data.items[0].description,'Manual item');
});

test('matching manual values retain their source and removed OCR rows stay removed on rerun',()=>{
 const manual=markManual(blank(),'customer','Same Buyer');
 const first=mergeOcr(manual,'OCR-3',{customer:'Same Buyer'},[{description:'Part',quantity:'1',price:'5',tax:'0',}]);
 assert.equal(first.data.ocrReview.customer.manual,true);
 const id=first.rowIds[0];assert.equal(first.data.ocrReview[`items.${id}.price`].manual,false);
 first.data.items=[];first.data.ocrReview[`items.${id}.removed`]={manual:true,extractionId:'OCR-3'};
 const again=mergeOcr(first.data,'OCR-3',{},[{description:'Part',quantity:'1',price:'5',tax:'0',}],first.rowIds);
 assert.equal(again.data.items.length,0);
});

test('editor payload excludes transient OCR review and removed line attributes',()=>{
 const merged=mergeOcr(blank(),'OCR-4',{customer:'Buyer'},[{description:'Work',quantity:'1',price:'10',tax:'0'}]);
 const payload=editorPayload(merged.data);
 assert.ok(!('ocrReview' in payload));assert.ok(!('fieldSources' in payload));
 assert.ok(!('unit' in payload.items[0]));assert.ok(!('itemType' in payload.items[0]));
});

test('per-item default tax uses decimal rounding and preserves explicit OCR tax',()=>{
 const manual=withCalculatedTax({...emptyLine('16'),quantity:'2',price:'12.50'});
 assert.equal(manual.taxRate,'16');assert.equal(manual.tax,'4.00');
 assert.equal(withCalculatedTax({...manual,taxRate:'5'}).tax,'1.25');
 const ocr={...emptyLine(),quantity:'2',price:'5',tax:'1.00'};
 assert.equal(extractedTaxRate(ocr),'10');
 assert.equal(withCalculatedTax({...emptyLine('10'),quantity:'3',price:'0.335'}).tax,'0.10');
});
