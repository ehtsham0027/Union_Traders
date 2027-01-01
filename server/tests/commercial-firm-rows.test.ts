import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inflateSync} from 'node:zlib';
import {syntheticPrintContext} from '../src/shared/document-studio/fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {commercialTableRowsSchema} from '../src/shared/commercial-grid.js';
import {pdfText} from './pdf-text.js';
const profiles=[{minimumRows:15,rowHeightMm:6},{minimumRows:12,rowHeightMm:7},{minimumRows:10,rowHeightMm:8}];
function boxes(buffer:Buffer){const rows:number[][]=[];for(const m of buffer.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)){let b;try{b=inflateSync(Buffer.from(m[1],'latin1'))}catch{continue}for(const r of b.toString('latin1').matchAll(/([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) re\b/g))rows.push(r.slice(1).map(Number));}return rows;}

test('firm profiles: exact shared count/height across Bill, Invoice, DC and both paper modes',async()=>{
 for(const tableRows of profiles)for(const kind of ['bills','invoices','delivery-challans'] as const)for(const preprinted of [true,false]){
  const c=syntheticPrintContext(kind,true);c.document.remarks='';const before=JSON.stringify(c),cols=kind==='bills'?5:kind==='invoices'?7:3;
  const result=await runPdfWorker({type:'commercial-grid',context:c,options:{version:1,preprinted,headerStyle:kind==='delivery-challans'?'bordered':'reference',billNumber:'BIL-PROFILE',tableRows,margins:{top:preprinted?40:15,bottom:25,left:15,right:15}}});
  const heights=boxes(result.bytes).filter(r=>Math.abs(r[3]-tableRows.rowHeightMm*72/25.4)<.01);
  // Includes actual/blank data rows and the separately counted summary rows; headings are taller.
  assert.equal(heights.length,cols*(tableRows.minimumRows+(kind==='bills'?3:kind==='invoices'?1:0)),`${kind} / ${preprinted} / ${JSON.stringify(tableRows)}`);assert.equal(result.pages,1);assert.equal(JSON.stringify(c),before);
  const text=pdfText(result.bytes);if(kind!=='delivery-challans'){assert.ok(text.includes('20.00')&&text.includes('2.00')&&text.includes('22.00'));}
 }
});
test('firm row settings reject invalid counts/heights without changing legacy defaults',()=>{
 for(const value of [{minimumRows:0,rowHeightMm:6},{minimumRows:31,rowHeightMm:6},{minimumRows:12.5,rowHeightMm:7},{minimumRows:12,rowHeightMm:5},{minimumRows:12,rowHeightMm:13},{minimumRows:12,rowHeightMm:Infinity}])assert.equal(commercialTableRowsSchema.safeParse(value).success,false);
 for(const p of profiles)assert.equal(commercialTableRowsSchema.safeParse(p).success,true);
});

test('firm rows are a minimum: tall content and more items paginate without truncation',async()=>{
 const c=syntheticPrintContext('bills',true);c.document.remarks='';c.items=Array.from({length:45},(_,i)=>({...c.items[0],description:`ROWPROFILE-${i} `+'Long specification '.repeat(i===4?70:2)}));c.totals={subtotal:'900.00',tax:'90.00',grandTotal:'990.00'};
 const result=await runPdfWorker({type:'commercial-grid',context:c,options:{version:1,preprinted:true,headerStyle:'reference',billNumber:'BIL-PROFILE',tableRows:{minimumRows:10,rowHeightMm:8},margins:{top:40,bottom:25,left:15,right:15}}});
 assert.ok(result.pages>1);const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');const task=getDocument({data:new Uint8Array(result.bytes),useSystemFonts:true});let text='';
 try{const pdf=await task.promise;for(let n=1;n<=pdf.numPages;n++){const content=await (await pdf.getPage(n)).getTextContent();text+=content.items.map(item=>'str'in item?item.str:'').join('');}}finally{await task.destroy();}
 for(let i=0;i<45;i++)assert.ok(text.includes(`ROWPROFILE-${i}`),`Item ${i} retained`);assert.equal(text.split('Grand total').length-1,1);assert.ok(text.includes('900.00')&&text.includes('90.00')&&text.includes('990.00'));
});
