import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mergeOcr,markManual,acceptConflict,emptyLine,withCalculatedTax,extractedTaxRate,editorPayload,type EditorData} from '../../src/editor-model.ts';
import {prepareOcrLine,lineSection,sectionTaxInclusive,setSectionTaxInclusive} from '../../src/editor-model.ts';
import {normalizeOcr} from '../src/shared/ocr.js';
const blank=():EditorData=>({firm:'',firmId:'',customer:'',customerId:null,date:'',po:'',poDate:'',remarks:'',internalNotes:'',items:[],documentNotes:{},ocrReview:{}});

test('GST and PST modes are independent and persist for empty sections and OCR additions',()=>{
 const data={...blank(),items:[{...emptyLine('18'),price:'100',tax:'18'},{...emptyLine('16'),price:'100',tax:'16',lineSection:'works' as const,taxOverrideReason:'Reviewed PST'}]};
 const checked=setSectionTaxInclusive(data,'items',true);
 assert.equal(sectionTaxInclusive(checked,'items'),true);assert.equal(sectionTaxInclusive(checked,'works'),false);
 assert.deepEqual(checked.items.map(row=>row.tax),['15.25','16']);assert.equal(checked.items[1],data.items[1]);assert.equal(checked.items[1].taxOverrideReason,'Reviewed PST');
 assert.deepEqual(editorPayload(checked).taxInclusiveSections,{items:true,works:false});
 const both=setSectionTaxInclusive(checked,'works',true);assert.deepEqual(both.items.map(row=>row.tax),['15.25','13.79']);
 const pstOnly=setSectionTaxInclusive(both,'items',false);assert.deepEqual(pstOnly.items.map(row=>row.tax),['18.00','13.79']);assert.equal(sectionTaxInclusive({...pstOnly,items:[]},'works'),true);
 const ocr=mergeOcr({...checked,items:[]},'OCR-SECTIONS',{},[
  prepareOcrLine({description:'Goods',quantity:'1',price:'100',tax:'18',taxRate:'18'}),
  prepareOcrLine({description:'Work',quantity:'1',price:'100',tax:'16',taxRate:'16'}),
 ]);
 assert.deepEqual(ocr.data.items.map(row=>row.taxInclusive),[true,false]);assert.deepEqual(ocr.data.items.map(row=>row.tax),['15.25','16.00']);
 const legacy={...data,pricesIncludeTax:true,items:both.items};assert.equal(sectionTaxInclusive(legacy,'items'),true);assert.equal(sectionTaxInclusive(legacy,'works'),true);
 const separated=setSectionTaxInclusive(legacy,'works',false);assert.deepEqual(separated.taxInclusiveSections,{items:true,works:false});assert.equal(sectionTaxInclusive(separated,'works'),false);
 assert.equal(sectionTaxInclusive({...blank(),items:both.items},'works'),true);
});

test('OCR routes supplied and inferred 18% GST / 16% PST rates into separate sections',()=>{
 const normalized=normalizeOcr({document:{type:'purchase_order',rows:[
  {description:'Goods',quantity:'1',price:'100',tax:'18',tax_percent:'18%'},
  {description:'Labor',quantity:'2',price:'100',tax:'32',tax_rate:'16'},
  {description:'Rounded labor',quantity:'1',price:'100.03',tax:'16.00'},
  {description:'Zero work',quantity:'0',price:'100',tax:'0',tax_percent:16},
  {description:'Other tax',quantity:'1',price:'100',tax:'5',tax_percent:5},
 ]}});
 const rows=normalized.items.map(row=>prepareOcrLine(row));
 assert.deepEqual(rows.map(row=>row.lineSection),['items','works','works','works','items']);
 assert.deepEqual(rows.map(row=>row.taxRate),['18','16','16','16','5']);
 const merged=mergeOcr(blank(),'OCR-SPLIT',{},rows);
 assert.equal(merged.data.items.length,5);assert.equal(lineSection(merged.data.items[1]),'works');
 assert.equal(merged.data.items[2].tax,'16.00');assert.equal(merged.data.items[2].taxOverrideReason,'');
 const payload=editorPayload(merged.data);assert.equal(payload.items[1].lineSection,'works');
 const moved=markManual(merged.data,`items.${merged.rowIds[1]}.lineSection`,'items');
 const rerun=mergeOcr(moved,'OCR-SPLIT',{},rows,merged.rowIds);
 assert.equal(rerun.data.items[1].lineSection,'items');assert.ok(rerun.conflicts.some(c=>c.path.endsWith('.lineSection')));
 assert.equal(prepareOcrLine({quantity:'1',price:'100',tax:'',taxRate:'16'}).tax,'16.00');
 assert.equal(prepareOcrLine({quantity:'1',price:'100',tax:'',taxRate:''}).taxRate,'18');
 assert.equal(prepareOcrLine({quantity:'1',price:'100',tax:'17',taxRate:'16'}).taxOverrideReason,'Tax amount from purchase order');
 assert.equal(lineSection({taxRate:'16.000000'}),'works');assert.equal(lineSection({lineSection:'items',taxRate:'16'}),'items');
});

test('inclusive GST recalculates after edits and persists through editor payloads',()=>{
 const inclusive=withCalculatedTax({...emptyLine('18'),description:'Work',price:'100',taxInclusive:true});
 assert.equal(inclusive.tax,'15.25');
 assert.equal(withCalculatedTax({...inclusive,quantity:'3'}).tax,'45.76');
 assert.equal(withCalculatedTax({...inclusive,price:'200'}).tax,'30.51');
 assert.equal(withCalculatedTax({...inclusive,taxRate:'5'}).tax,'4.76');
 assert.equal(withCalculatedTax({...inclusive,taxRate:'0'}).tax,'0.00');
 assert.equal(withCalculatedTax({...inclusive,taxInclusive:false}).tax,'18.00');
 assert.equal(withCalculatedTax({...inclusive,price:'0.03',taxRate:'100'}).tax,'0.01');
 const payload=editorPayload({...blank(),items:[inclusive]});
 assert.equal(payload.items[0].taxInclusive,true);assert.equal(payload.items[0].tax,'15.25');
 assert.equal(withCalculatedTax({...emptyLine(),...payload.items[0],taxRate:payload.items[0].taxRate||''}).tax,'15.25');
});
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
