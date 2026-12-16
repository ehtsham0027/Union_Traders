import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PNG} from 'pngjs';
import {create} from 'fontkit';
import {PDFDocument} from '@cantoo/pdf-lib';
import {validateTemplate,syntheticLayout,upgradeV1ToV2,serializeTemplate,pageDimensions,kinds,conditionMatches,validCustomValue,resolveCustomFields,generateTemplateJsonSchema,type CustomField} from '../src/shared/document-studio/index.js';
import {inspectFont} from '../src/services/studio-font.service.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
import {shapeBidi} from '../src/services/studio-typography.service.js';
import {byteHash} from '../src/services/document-studio-storage.service.js';
import {pdfText} from './pdf-text.js';
import {fixedFixture,font,arabic,urdu,mixed} from './studio-v2-fixtures.js';
const out=resolve(process.env.STUDIO_V2_OUTPUT??'.tmp/phase5a-renderer-regression');
test('V2 deterministic explicit upgrade preserves v1 canonical bytes and rejects unsafe geometry',()=>{
  for(const kind of kinds){const source=syntheticLayout(kind),before=serializeTemplate(source),a=upgradeV1ToV2(source),b=upgradeV1ToV2(source);assert.deepEqual(a,b);assert.equal(serializeTemplate(source),before);assert.equal(source.schemaVersion,1);assert.ok(validateTemplate(a).success);assert.equal(a.schemaVersion,2);}
  const {layout}=fixedFixture();layout.design!.placements[1].first={...layout.design!.placements[0].first};assert.equal(validateTemplate(layout).success,false);layout.design!.placements[1].first.x=-1;assert.equal(validateTemplate(layout).success,false);
  for(const bad of [{...syntheticLayout(),schemaVersion:2},{...syntheticLayout(),design:{}},{...syntheticLayout(),page:{...syntheticLayout().page,size:'A5'}}])assert.equal(validateTemplate(bad).success,false);
  assert.ok(JSON.stringify(generateTemplateJsonSchema(2)).includes('continuation'));
});
test('V2 typed custom fields, passive DNF conditions and required-content policy',()=>{
  const field:CustomField={id:'dispatch',label:'Dispatch',scope:'document',type:'boolean',required:true,default:false,choices:[]};assert.equal(validCustomValue(field,false),true);assert.equal(validCustomValue(field,'false'),false);assert.equal(validCustomValue({...field,type:'date'},'2026-02-30'),false);
  const condition={any:[{all:[{fieldId:'dispatch',op:'eq' as const,value:true}]}]};assert.equal(conditionMatches(condition,{dispatch:true}),true);assert.equal(conditionMatches(condition,{dispatch:false}),false);
  const {layout}=fixedFixture();layout.design!.fields=[field];layout.design!.placements.find(p=>p.blockId==='po')!.condition=condition;assert.equal(validateTemplate(layout).success,true);layout.design!.placements.find(p=>p.blockId==='items')!.condition=condition;assert.equal(validateTemplate(layout).success,false);
  const attack=structuredClone(layout) as any;attack.design.placements[0].condition={expression:'process.exit()'};assert.equal(validateTemplate(attack).success,false);
  assert.throws(()=>resolveCustomFields({...layout.design!,fields:[{...field,default:null}]},undefined));
  const dc=fixedFixture('delivery-challans');dc.layout.body.push({id:'hidden-price',type:'field',binding:'totals.grandTotal',format:'money'});assert.equal(validateTemplate(dc.layout,dc.context.policy).success,false);
});
test('V2 secure fonts: metadata, truncation, signatures, embedding permissions and shaped joins',async()=>{
  const metadata=inspectFont(font);assert.equal(metadata.urdu,true);assert.equal(metadata.arabic,true);assert.equal(metadata.parser,'fontkit-3.0.0');
  for(const bytes of [Buffer.from('<script>'),font.subarray(0,300),Buffer.alloc(2097153)])assert.throws(()=>inspectFont(bytes));
  const restricted=Buffer.from(font),count=restricted.readUInt16BE(4);for(let i=0;i<count;i++){const p=12+i*16;if(restricted.toString('ascii',p,p+4)==='OS/2')restricted.writeUInt16BE(2,restricted.readUInt32BE(p+8)+8);}assert.throws(()=>inspectFont(restricted));
  const parsed=create(font);assert.ok(!('fonts'in parsed));if('fonts'in parsed)return;const run=shapeBidi(parsed,arabic,'rtl');assert.ok(run.glyphs.every(g=>g.id!==0));assert.notDeepEqual(run.glyphs.map(g=>g.id),parsed.glyphsForString(arabic).reverse().map(g=>g.id),'Arabic receives contextual GSUB shaping');
  const inspected=await runPdfWorker({type:'font-inspect',bytes:font});assert.equal(inspected.metadata?.urdu,true);
});
test('V2 four kinds × four paper formats × two orientations with multilingual extraction artifacts',async()=>{
  await mkdir(out,{recursive:true});const report=[];
  for(const kind of kinds)for(const size of ['A4','A5','Letter','custom'] as const)for(const orientation of ['portrait','landscape'] as const){const f=fixedFixture(kind,size,orientation,true);assert.ok(validateTemplate(f.layout).success,JSON.stringify(validateTemplate(f.layout)));const result=await runPdfWorker({type:'custom',...f}),parsed=await PDFDocument.load(result.bytes),[w,h]=pageDimensions(f.layout.page);assert.equal(parsed.getPageCount(),result.pages);for(const p of parsed.getPages()){assert.ok(Math.abs(p.getWidth()-w)<.01);assert.ok(Math.abs(p.getHeight()-h)<.01);}const name=`${kind}-${size}-${orientation}`;await writeFile(resolve(out,name+'.pdf'),result.bytes);await writeFile(resolve(out,name+'-bounds.json'),JSON.stringify(result.bounds));await writeFile(resolve(out,name+'-layout.json'),JSON.stringify(f.layout));report.push({name,pages:result.pages,width:w,height:h});}
  await writeFile(resolve(out,'format-matrix.json'),JSON.stringify(report,null,2));await writeFile(resolve(out,'rtl-corpus.json'),JSON.stringify({arabic,urdu,mixed}));
});
test('V2 pagination, long rows, conditions, image dependencies, overflow and missing glyph failures',async()=>{
  const f=fixedFixture('invoices');f.context.items=Array.from({length:100},(_,i)=>({...f.context.items[0],description:`Fixed item ${i+1}`}));const r=await runPdfWorker({type:'custom',...f});assert.ok(r.pages>1);const text=pdfText(r.bytes);for(let i=1;i<=100;i++)assert.ok(text.includes(`Fixed item ${i}`));assert.equal((text.match(/grandTotal/g)??[]).length,1);await writeFile(resolve(out,'multipage.pdf'),r.bytes);
  const long=fixedFixture('bills','A5');long.context.items[0].description='Long word '.repeat(180);const lr=await runPdfWorker({type:'custom',...long});assert.ok(lr.pages>1);assert.equal((pdfText(lr.bytes).match(/Long/g)??[]).length,180);assert.equal((pdfText(lr.bytes).match(/word/g)??[]).length,180);await writeFile(resolve(out,'tall-row.pdf'),lr.bytes);
  const fields=fixedFixture();fields.layout.design!.fields=[{id:'visible',label:'Show',scope:'static',type:'boolean',required:true,default:false,choices:[]},{id:'batch',label:'Batch',scope:'item',type:'text',required:false,default:'BATCH-42',choices:[]}];fields.layout.design!.itemColumns=[{fieldId:'batch',label:'Batch',width:2}];fields.layout.body.find(b=>b.id==='po'&&b.type==='field')!.id='po';fields.context.purchaseOrder.number='VISIBLE-CONDITION';fields.layout.design!.placements.find(p=>p.blockId==='po')!.condition={any:[{all:[{fieldId:'visible',op:'eq',value:true}]}]};assert.ok(!pdfText((await runPdfWorker({type:'custom',...fields})).bytes).includes('VISIBLE-CONDITION'));fields.layout.design!.fields[0].default=true;const shown=pdfText((await runPdfWorker({type:'custom',...fields})).bytes);assert.ok(shown.includes('VISIBLE-CONDITION'));assert.ok(shown.includes('BATCH-42'));
  const png=new PNG({width:30,height:20});png.data.fill(100);const bytes=PNG.sync.write(png),image=fixedFixture();image.layout.body.push({id:'stamp',type:'image',source:{type:'asset',assetId:'stamp-asset'},width:45,height:20,fit:'contain'});image.layout.design!.placements.push({blockId:'stamp',first:{x:300,y:122,width:45,height:24},on:'first',direction:'auto'});image.layout.design!.placements.find(p=>p.blockId==='po')!.first.width=260;image.context.dependencies.push({identity:'stamp-asset',sha256:byteHash(bytes),role:'stamp',mediaType:'image/png',compatibilityVersion:'1'});image.images['stamp-asset']=bytes;image.layout.body.push({id:'signature-image',type:'image',source:{type:'asset',assetId:'signature-asset'},width:45,height:20,fit:'contain'});image.layout.design!.placements.push({blockId:'signature-image',first:{x:360,y:122,width:45,height:24},on:'first',direction:'auto'});image.context.dependencies.push({identity:'signature-asset',sha256:byteHash(bytes),role:'signature',mediaType:'image/png',compatibilityVersion:'1'});image.images['signature-asset']=bytes;const imageResult=await runPdfWorker({type:'custom',...image});await writeFile(resolve(out,'stamp-signature.pdf'),imageResult.bytes);delete image.images['stamp-asset'];await assert.rejects(()=>runPdfWorker({type:'custom',...image}));
  const overflow=fixedFixture();overflow.context.document.remarks='overflow '.repeat(400);await assert.rejects(()=>runPdfWorker({type:'custom',...overflow}),(e:any)=>e.status===422&&!!e.fields.remarks);
  const glyph=fixedFixture('bills','A4','portrait',true);glyph.context.customer.name='Missing 漢字';await assert.rejects(()=>runPdfWorker({type:'custom',...glyph}),(e:any)=>e.status===422&&!!e.fields.customer);
  glyph.context.customer.name=arabic;glyph.context.dependencies.find(d=>d.role==='font')!.sha256='0'.repeat(64);await assert.rejects(()=>runPdfWorker({type:'custom',...glyph}));
});
