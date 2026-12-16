import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {PNG} from 'pngjs';
import {PDFDocument} from '@cantoo/pdf-lib';
import {syntheticLayout,syntheticPrintContext,syntheticLongContext,kinds,type Block} from '../src/shared/document-studio/index.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {byteHash} from '../src/services/document-studio-storage.service.js';
import {pdfText} from './pdf-text.js';

test('P1/P2 measured flow renderer: all kinds, blocks, fonts, pagination and bounded failure',async t=>{
  const image=new PNG({width:12,height:8});image.data.fill(230);const png=PNG.sync.write(image),images={'fixture-logo':png};
  for(const kind of kinds)await t.test(`${kind}: short, long, measured bounds and page-count bands`,async()=>{
    const layout=syntheticLayout(kind);layout.bands.footer.blocks=[{id:'page-label',type:'row',columns:[{width:1,blocks:[{id:'current-page',type:'field',binding:'page.number',format:'integer',label:'Page'}]},{width:1,blocks:[{id:'total-pages',type:'field',binding:'page.count',format:'integer',label:'Count',style:{align:'right'}}]}]}];
    const context=syntheticPrintContext(kind);context.firm.logo!.sha256=byteHash(png);context.dependencies[0].sha256=byteHash(png);
    layout.body.splice(0,0,{id:'intro-row',type:'row',columns:[{width:1,blocks:[{id:'intro',type:'text',text:'Synthetic sample only',style:{bold:true,color:'#103050'}}]},{width:1,blocks:[{id:'sample-image',type:'image',source:{type:'binding',binding:'firm.logo'},width:60,height:25,fit:'contain'}]}]},{id:'spacer',type:'spacer',height:5},{id:'rule',type:'rule',width:507,thickness:1,color:'#c58b24'});
    layout.body.push({id:'signature',type:'signature',label:'Authorized signature'});
    const short=await runPdfWorker({type:'custom',layout,context,images});assert.equal(short.pages,1);const shortText=pdfText(short.bytes);assert.ok(shortText.includes('Synthetic sample only'));assert.ok(shortText.includes('Page: 1'));assert.ok(shortText.includes('Count: 1'));
    assert.equal(shortText.includes('PKR'),kind!=='delivery-challans');
    const long=syntheticLongContext(kind);long.firm.logo!.sha256=byteHash(png);long.dependencies[0].sha256=byteHash(png);
    const rendered=await runPdfWorker({type:'custom',layout,context:long,images});assert.ok(rendered.pages>2);assert.ok(rendered.pages<=100);
    const text=pdfText(rendered.bytes);for(let i=0;i<100;i++)assert.ok(text.includes(`Synthetic row ${i}:`),`missing row ${i}`);
    assert.equal((text.match(/Grand|grandTotal/g)||[]).length,kind==='delivery-challans'?0:1,'totals occur once');
    assert.ok((text.match(/Description/g)||[]).length>=rendered.pages-1,'table header repeats on continuation pages');assert.ok(text.includes(`Count: ${rendered.pages}`));assert.ok(text.includes(`Page: ${rendered.pages}`));
    for(const page of rendered.bounds??[])for(const op of page){assert.ok(op.y>=0&&op.y+op.height<=841.9);assert.ok(op.x>=0&&op.x+op.width<=595.3);}
    for(const page of rendered.bounds??[]){const textOps=page.filter(o=>o.type==='text');for(let i=0;i<textOps.length;i++)for(let j=i+1;j<textOps.length;j++){const a=textOps[i],b=textOps[j],horizontal=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x),vertical=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);assert.ok(horizontal<.1||vertical<.1,`overlap ${a.blockId}/${b.blockId}`);}}
    const parsed=await PDFDocument.load(rendered.bytes,{throwOnInvalidObject:true});assert.equal(parsed.getPageCount(),rendered.pages);
    if(process.env.STUDIO_SAMPLE_OUTPUT){await mkdir(process.env.STUDIO_SAMPLE_OUTPUT,{recursive:true});await writeFile(join(process.env.STUDIO_SAMPLE_OUTPUT,`${kind}-custom-short.pdf`),short.bytes);await writeFile(join(process.env.STUDIO_SAMPLE_OUTPUT,`${kind}-custom-multipage.pdf`),rendered.bytes);await writeFile(join(process.env.STUDIO_SAMPLE_OUTPUT,`${kind}-layout-bounds.json`),JSON.stringify(rendered.bounds));}
  });
  await t.test('three built-in fonts, alignment, formats and safe null bindings',async()=>{
    for(const font of ['Helvetica','Times-Roman','Courier'] as const){const layout=syntheticLayout();layout.theme.fontFamily=font;layout.body.push({id:'nullable-po',type:'field',binding:'purchaseOrder.date',format:'date',empty:'dash'},{id:'tax-rate',type:'text',text:'Left/center/right',style:{align:'center'}});const result=await runPdfWorker({type:'custom',layout,context:syntheticPrintContext(),images});assert.ok(pdfText(result.bytes).includes('Left/center/right'));}
    const large=new PNG({width:2000,height:2000});large.data.fill(200);const bytes=PNG.sync.write(large),layout=syntheticLayout(),context=syntheticPrintContext();context.firm.logo=null;context.dependencies=context.dependencies.filter(d=>d.role==='builtin-font');const dependencies:Record<string,Uint8Array>={};
    for(const id of ['pixel-a','pixel-b','pixel-c']){dependencies[id]=bytes;context.dependencies.push({identity:id,sha256:byteHash(bytes),role:'image',mediaType:'image/png',compatibilityVersion:'1'});layout.body.push({id,type:'image',source:{type:'asset',assetId:id},width:20,height:20,fit:'contain'});}
    await assert.rejects(()=>runPdfWorker({type:'custom',layout,context,images:dependencies}),(error:any)=>error.status===422&&typeof error.fields['pixel-c']==='string');
  });
  await t.test('impossible column/band/atomic geometry and unsupported glyphs fail with block IDs',async()=>{
    const cases:Block[]=[{id:'too-tall-row',type:'row',columns:[{width:1,blocks:[{id:'large-text',type:'text',text:'x\n'.repeat(700)}]}]},{id:'bad-glyph',type:'text',text:'اردو'}];
    for(const block of cases){const layout=syntheticLayout();layout.body.push(block);await assert.rejects(()=>runPdfWorker({type:'custom',layout,context:syntheticPrintContext(),images}),(error:any)=>error.status===422&&Object.keys(error.fields).length>0);}
    const band=syntheticLayout();band.bands.footer.blocks.push({id:'footer-overflow',type:'text',text:'overflow\n'.repeat(15)});await assert.rejects(()=>runPdfWorker({type:'custom',layout:band,context:syntheticPrintContext(),images}),{status:422});
    const narrow=syntheticLayout();const table=narrow.body.find(b=>b.type==='itemsTable')!;if(table.type==='itemsTable')table.columns[0].width=.000001;await assert.rejects(()=>runPdfWorker({type:'custom',layout:narrow,context:syntheticPrintContext(),images}),{status:422});
  });
  await t.test('combined PDFs preserve source page content and order without drawing anew',async()=>{
    const a=await runPdfWorker({type:'custom',layout:syntheticLayout(),context:syntheticPrintContext(),images});const other=syntheticPrintContext('quotations');other.document.number='SECOND-COMPOSITION';const b=await runPdfWorker({type:'custom',layout:syntheticLayout('quotations'),context:other,images});
    const combined=await runPdfWorker({type:'compose',members:[a.bytes,b.bytes]});assert.equal(combined.pages,a.pages+b.pages);const source=await PDFDocument.load(a.bytes),result=await PDFDocument.load(combined.bytes);
    const contents=(p:any)=>{const content=p.node.Contents(),refs=typeof content.asArray==='function'?content.asArray():[content];return refs.map((ref:any)=>{const stream=p.doc.context.lookup(ref);return Buffer.from(stream.getContents()).toString('hex');});};
    assert.deepEqual(contents(result.getPages()[0]),contents(source.getPages()[0]));assert.ok(pdfText(combined.bytes).includes('SECOND-COMPOSITION'));
  });
  await t.test('1,000 rows remain complete and the 100-page budget fails safely',async()=>{
    const context=syntheticPrintContext('delivery-challans');context.items=Array.from({length:1000},(_,i)=>({...context.items[0],description:`Bounded row ${i}`}));
    const rendered=await runPdfWorker({type:'custom',layout:syntheticLayout('delivery-challans'),context,images});assert.ok(rendered.pages>10&&rendered.pages<=100);const text=pdfText(rendered.bytes);for(let i=0;i<1000;i++)assert.ok(text.includes(`Bounded row ${i}`));
    const oversized=syntheticLayout();oversized.body.push({id:'page-budget',type:'text',text:'x\n'.repeat(2000),style:{fontSize:36}});
    await assert.rejects(()=>runPdfWorker({type:'custom',layout:oversized,context:syntheticPrintContext(),images}),(error:any)=>error.status===422&&error.fields.page==='Document exceeds 100 pages.');
  });
  await t.test('two active render slots and a bounded four-request queue handle bursts',async()=>{
    const results=await Promise.allSettled(Array.from({length:7},()=>runPdfWorker({type:'custom',layout:syntheticLayout(),context:syntheticPrintContext(),images})));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,6);const rejected=results.filter(r=>r.status==='rejected');assert.equal(rejected.length,1);if(rejected[0].status==='rejected')assert.equal(rejected[0].reason.status,503);
    assert.equal((await runPdfWorker({type:'custom',layout:syntheticLayout(),context:syntheticPrintContext(),images})).pages,1,'admission slots recover after the burst');
  });
});
