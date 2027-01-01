import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {PDFDocument,PDFRawStream,decodePDFRawStream} from '@cantoo/pdf-lib';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {totals} from '../src/services/workflow-policy.service.js';
import {renderCommercialGrid} from '../src/services/commercial-grid-pdf.service.js';
import {pdfText} from './pdf-text.js';
const modes=[{name:'ak',headerStyle:'reference',sectionedTaxes:true,goods:'ITEMS / GOODS',works:'LABOR / WORKS',goodsTotal:'Items total',worksTotal:'Works total'},{name:'umer',headerStyle:'umer',umerSections:true,goods:'A. MATERIALS / GOODS',works:'B. SERVICES / WORKS',goodsTotal:'Materials Total',worksTotal:'Works Total'},{name:'four-star',headerStyle:'bordered',fourStarSections:true,goods:'SUPPLY OF GOODS',works:'EXECUTION OF WORKS',goodsTotal:'Total Goods Value',worksTotal:'Total Works Value'}];
const goods={description:'Goods fixture',quantity:'1',price:'100',taxRate:'18',lineSection:'items'},works={description:'Works fixture',quantity:'1',price:'200',taxRate:'16',lineSection:'works'};
function sample(lines:typeof goods[]){const c=syntheticPrintContext('bills',true),t=totals(lines);c.firm.name='Sample firm';c.firm.logo=null;c.document.remarks='';c.items=t.items.map(r=>({description:r.description,quantity:r.quantity,unitPrice:r.price,taxRate:r.taxRate,taxAmount:r.tax,lineTotal:r.lineTotal}));c.totals={subtotal:t.subtotal,tax:t.taxTotal,grandTotal:t.amount};return c;}
function options(mode:typeof modes[number],lines:typeof goods[],minimumRows:number,preprinted=false){return {version:1,headerStyle:mode.headerStyle,sectionedTaxes:!!mode.sectionedTaxes,umerSections:!!mode.umerSections,fourStarSections:!!mode.fourStarSections,preprinted,billNumber:null,margins:{top:preprinted?65:15,bottom:25,left:15,right:15},tableRows:{minimumRows,rowHeightMm:7},lineMeta:lines.map(r=>({section:r.lineSection,taxInclusive:false}))};}
async function gridRows(bytes:Buffer){const d=await PDFDocument.load(bytes);let count=0;for(const [,o]of d.context.enumerateIndirectObjects()){if(!(o instanceof PDFRawStream))continue;const s=Buffer.from(decodePDFRawStream(o).decode()).toString('latin1');for(const r of s.matchAll(/([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) re\b/g))if(Math.abs(Number(r[4])-7*72/25.4)<.01)count++;}return count;}
test('all three Bills omit absent section tables and tax/total rows, retaining real zero-price entries',async()=>{
 await mkdir('artifacts/conditional-bill-sections',{recursive:true});
 for(const mode of modes)for(const paper of [false,true])for(const which of ['goods','works','both','zero-work']){
 const lines=which==='goods'?[goods]:which==='works'?[works]:which==='zero-work'?[goods,{...works,price:'0'}]:[goods,works],c=sample(lines),before=JSON.stringify(c),bytes=await renderCommercialGrid(c,options(mode,lines,12,paper)),text=pdfText(bytes);
 const hasGoods=which!=='works',hasWorks=which!=='goods';
 for(const [label,present] of [[mode.goods,hasGoods],[mode.goodsTotal,hasGoods],[mode.works,hasWorks],[mode.worksTotal,hasWorks]] as const)assert.equal(text.includes(label),present,mode.name+' '+which+' '+label);
 assert.equal(text.includes('PST'),hasWorks);assert.equal(text.includes('GST'),hasGoods);assert.ok(!text.includes('No works')&&!text.includes('No goods')&&!text.includes('No items'));
 assert.ok(text.includes(which==='goods'||which==='zero-work'?'118.00':which==='works'?'232.00':'350.00'));assert.equal(JSON.stringify(c),before);
 if(paper&&which!=='zero-work')await writeFile(`artifacts/conditional-bill-sections/${mode.name}-${which}.pdf`,bytes);
 }
});
test('configured writing-row counts apply once across populated sections, without phantom money or blank sections',async()=>{
 for(const mode of modes)for(const lines of [[goods],[works],[goods,works]]){
 const c=sample(lines),small=await renderCommercialGrid(c,options(mode,lines,4)),large=await renderCommercialGrid(c,options(mode,lines,12));
 assert.equal(await gridRows(large)-await gridRows(small),8*5,mode.name+' adds exactly eight five-column bordered blank rows');
 const text=pdfText(large);assert.equal(text.split('Goods fixture').length-1,lines.includes(goods)?1:0);assert.equal(text.split('Works fixture').length-1,lines.includes(works)?1:0);
 }
});
test('unbalanced goods and works consume one shared minimum, and empty documents remain invalid',async()=>{
 for(const mode of modes){const lines=[...Array.from({length:10},(_,i)=>({...goods,description:'Goods '+i})),works],c=sample(lines);
 const twelve=await renderCommercialGrid(c,options(mode,lines,12)),eleven=await renderCommercialGrid(c,options(mode,lines,11));assert.equal(await gridRows(twelve)-await gridRows(eleven),5);
 await assert.rejects(renderCommercialGrid(sample([]),options(mode,[],12)),/Invalid/);
 }
});

test('AK grand total stays on the writing-row page when measured summary fits',async()=>{
 const c=sample([goods]);c.firm={...c.firm,name:'Sample Firm',address:'Synthetic business address on Market Road, Example Town',taxNumber:'TEST-NTN',phone:'00000000000',email:'sample@example.test'};
 const opts={...options(modes[0],[goods],10,true),tableRows:{minimumRows:10,rowHeightMm:6}};
 const bytes=await renderCommercialGrid(c,opts),pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),1);assert.ok(pdfText(bytes).includes('GRAND TOTAL PAYABLE'));
});
