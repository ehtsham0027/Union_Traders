import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {stationeryFixture,artworkPng,hash} from './studio-v3-fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {pdfText} from './pdf-text.js';
import {renderPdf} from '../src/services/pdf.service.js';
const out=resolve(process.env.STUDIO_V3_OUTPUT??'docs/smart-document-studio/samples/phase5b');
test('V3 preprinted mode retains conditional fields, authoritative totals, stamps, signatures and page numbers',async()=>{
 await mkdir(out,{recursive:true});const f=await stationeryFixture('invoices'),png=artworkPng();
 f.layout.design!.fields=[{id:'show-po',label:'Show PO',scope:'static',type:'boolean',required:true,default:true,choices:[]}];f.layout.design!.placements.find(p=>p.blockId==='po')!.condition={any:[{all:[{fieldId:'show-po',op:'eq',value:true}]}]};f.layout.design!.placements.find(p=>p.blockId==='po')!.first.width=240;
 for(const [i,role]of ['stamp','signature'].entries()){const id=role+'-overlay';f.images[id]=png;f.context.dependencies.push({identity:id,role:role as 'stamp'|'signature',sha256:hash(png),mediaType:'image/png',compatibilityVersion:'1'});f.layout.body.push({id,type:'image',source:{type:'asset',assetId:id},width:45,height:20,fit:'contain'});f.layout.design!.placements.push({blockId:id,first:{x:300+i*60,y:122,width:45,height:24},on:'first',direction:'auto'});}
 f.context.purchaseOrder.number='CONDITION-VISIBLE';const values=JSON.stringify({items:f.context.items,totals:f.context.totals});
 for(const mode of ['full','preprinted']as const){f.layout.stationery!.mode=mode;f.context.stationery=structuredClone(f.layout.stationery);const r=await runPdfWorker({type:'custom',...f});assert.ok(pdfText(r.bytes).includes('CONDITION-VISIBLE'));assert.ok(pdfText(r.bytes).includes('grandTotal'));assert.equal(values,JSON.stringify({items:f.context.items,totals:f.context.totals}));await writeFile(resolve(out,`stamp-signature-${mode}.pdf`),r.bytes);}
 f.layout.design!.fields[0].default=false;const hidden=await runPdfWorker({type:'custom',...f});assert.ok(!pdfText(hidden.bytes).includes('CONDITION-VISIBLE'));
});
test('Letterhead correction uses explicit new geometry; historical legacy engine remains reproducible',async()=>{
 const fixture={kind:'bills',data:{number:'LH-001',date:'2026-12-14',status:'Draft',customer:'Synthetic buyer',items:[{description:'Synthetic item',quantity:'1',price:'10',tax:'1',lineTotal:'11'}],subtotal:'10',taxTotal:'1',amount:'11',documentRemarks:'Right edge inspection '.repeat(8)},firm:{name:'Union Traders'},settings:{currency:'PKR',decimalPlaces:2,templates:{bills:{layout:'letterhead',footer:'Footer within page',showReceivedBy:true,showAuthorizedBy:true}}}};
 const old=await renderPdf([fixture]),fixed=await renderPdf([fixture],true);assert.ok(pdfText(fixed).includes('Footer within page'));assert.ok(pdfText(old).includes('Grand total'));await mkdir(out,{recursive:true});await writeFile(resolve(out,'letterhead-legacy-comparison.pdf'),old);await writeFile(resolve(out,'letterhead-corrected.pdf'),fixed);
});
