import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import * as studio from '../src/shared/document-studio/index.js';
import * as browser from '../../src/document-studio.js';
import { hashTemplate,hashPrintContext } from '../src/services/document-studio-hash.service.js';
import { totals } from '../src/services/workflow-policy.service.js';

const clone=<T>(value:T):T=>structuredClone(value);
const rejected=(result:studio.ValidationResult<unknown>,code?:studio.ValidationCode)=>{
  assert.equal(result.success,false);
  if(!result.success){assert.ok(result.errors.length);assert.ok(result.errors.every(e=>e.path.startsWith('$')&&e.message===studio.errorMessages[e.code]));if(code)assert.ok(result.errors.some(e=>e.code===code),JSON.stringify(result.errors));}
};
const revise=(previous:studio.PrintContext,kind:'edit'|'reapply'='edit'):studio.PrintContext=>{
  const next=clone(previous);next.provenance={...next.provenance,captureKind:kind,parentPrintSnapshotId:previous.provenance.printSnapshotId,printSnapshotId:'fixture-print-2',printRevision:2,reason:kind==='reapply'?'Explicit synthetic reapplication':null};return next;
};

// Independent, fail-closed evaluator for the JSON Schema keywords emitted here.
// Test-only structural export check; it is not the production semantic validator.
function matchesSchema(schema:any,value:unknown,root=schema):boolean{
  if(schema.$ref){assert.match(schema.$ref,/^#\/\$defs\/[A-Za-z0-9_]+$/);return matchesSchema(root.$defs[schema.$ref.split('/').at(-1)],value,root);}
  const supported=new Set(['$schema','$defs','$ref','type','properties','required','additionalProperties','items','oneOf','const','enum','minLength','maxLength','pattern','minimum','maximum','exclusiveMinimum','minItems','maxItems']);
  for(const key of Object.keys(schema))assert.ok(supported.has(key),`Unverified schema keyword: ${key}`);
  if(schema.oneOf)return schema.oneOf.filter((s:any)=>matchesSchema(s,value,root)).length===1;
  if('const'in schema&&schema.const!==value)return false;
  if(schema.enum&&!schema.enum.includes(value))return false;
  if(schema.type==='object'){
    if(!value||typeof value!=='object'||Array.isArray(value))return false;
    const object=value as Record<string,unknown>;
    if(schema.required?.some((k:string)=>!Object.hasOwn(object,k)))return false;
    for(const [key,v]of Object.entries(object)){if(!schema.properties?.[key]){if(schema.additionalProperties===false)return false;}else if(!matchesSchema(schema.properties[key],v,root))return false;}
  }else if(schema.type==='array'){
    if(!Array.isArray(value)||value.length<(schema.minItems??0)||value.length>(schema.maxItems??Infinity))return false;
    if(!value.every(v=>matchesSchema(schema.items,v,root)))return false;
  }else if(schema.type==='string'){
    if(typeof value!=='string'||value.length<(schema.minLength??0)||value.length>(schema.maxLength??Infinity)||(schema.pattern&&!new RegExp(schema.pattern).test(value)))return false;
  }else if(schema.type==='number'||schema.type==='integer'){
    if(typeof value!=='number'||!Number.isFinite(value)||(schema.type==='integer'&&!Number.isInteger(value))||value<(schema.minimum??-Infinity)||value>(schema.maximum??Infinity)||(schema.exclusiveMinimum!==undefined&&value<=schema.exclusiveMinimum))return false;
  }else if(schema.type==='boolean'&&typeof value!=='boolean')return false;
  return true;
}

test('S1: all four synthetic layouts, optional blocks and all v1 vocabulary validate',()=>{
  for(const kind of studio.kinds){
    const layout=studio.syntheticLayout(kind);
    layout.body.push({id:'row',type:'row',columns:[{width:1,blocks:[{id:'caption',type:'text',text:'Synthetic terms',style:{bold:true,align:'right',fontSize:9,color:'#abcdef'}}]}]},
      {id:'space',type:'spacer',height:10},{id:'rule',type:'rule',width:200,thickness:1,color:'#aabbcc'},
      {id:'image',type:'image',source:{type:'binding',binding:'firm.logo'},fit:'contain',width:100,height:40},
      {id:'asset',type:'image',source:{type:'asset',assetId:'synthetic-image'},fit:'contain',width:50,height:20},{id:'signature',type:'signature',label:'Received by'});
    assert.equal(studio.validateTemplate(layout).success,true,kind);
    assert.equal(studio.templateSchema.safeParse(layout).success,true);
    assert.equal(matchesSchema(studio.generateTemplateJsonSchema(),layout),true,'All block variants must also match the generated external schema');
  }
});
test('S1: strict rejection at root, block, style, row, column, page, image and theme',()=>{
  const mutations:((x:any)=>void)[]=[x=>x.firmId='foreign',x=>x.body[0].script='alert(1)',x=>x.body[0].style={fontSize:10,eval:'1'},x=>x.page.url='https://example.test',x=>x.theme.formula='1+1',x=>x.body[5].columns[0].sql='select 1'];
  for(const mutate of mutations){const x=clone(studio.syntheticLayout());mutate(x);rejected(studio.validateTemplate(x));}
  const x=studio.syntheticLayout();x.body.push({id:'remote',type:'image',source:{type:'asset',assetId:'https://example.test/a.png'},width:1,height:1,fit:'contain'});rejected(studio.validateTemplate(x));
});
test('S1: schema/registry/kind/format/font/color/page-version compatibility is closed',()=>{
  for(const [key,value]of [['schemaVersion',2],['fieldRegistryVersion',2],['documentKind','purchase-orders'],['schema','other']] as const){rejected(studio.validateTemplate({...studio.syntheticLayout(),[key]:value}));}
  for(const mutate of [(x:any)=>x.theme.fontFamily='UploadedFont',(x:any)=>x.theme.color='red',(x:any)=>x.page.orientation='landscape',(x:any)=>x.page.size='A5',(x:any)=>x.body[0].format='money']){const x=clone(studio.syntheticLayout());mutate(x);rejected(studio.validateTemplate(x));}
});
test('S1: duplicate IDs across regions and nested rows have stable paths and block IDs',()=>{
  const x=studio.syntheticLayout();x.body.push({id:'row',type:'row',columns:[{width:1,blocks:[{id:'firm-name',type:'text',text:'Duplicate'}]}]});
  const result=studio.validateTemplate(x);rejected(result,'DUPLICATE_ID');
  if(!result.success)assert.ok(result.errors.some(e=>e.blockId==='firm-name'&&e.path==='$.body[8].columns[0].blocks[0].id'));
});
test('S1: invalid scopes, mandatory content, duplicate/malformed table columns rejected',()=>{
  for(const binding of ['items[].unitPrice','page.count','firm.logo','constructor.password']){
    const x:any=studio.syntheticLayout();x.body[0].binding=binding;rejected(studio.validateTemplate(x));
  }
  const missing=studio.syntheticLayout();missing.bands.header.blocks=[];rejected(studio.validateTemplate(missing),'MISSING_CONTENT');
  const x:any=studio.syntheticLayout();x.body[5].columns.push(clone(x.body[5].columns[0]));rejected(studio.validateTemplate(x),'DUPLICATE_ID');
  x.body[5].columns[0].width=0;rejected(studio.validateTemplate(x));
  const malformed:any=studio.syntheticLayout();malformed.body[0].binding='private.secret';const invalid=studio.validateTemplate(malformed);
  if(!invalid.success)assert.ok(invalid.errors.some(e=>e.blockId==='title'&&e.path==='$.body[0].binding'));else assert.fail('Invalid binding accepted');
});
test('S1: finite geometry, region bounds, string and global/depth resource budgets',()=>{
  for(const n of [NaN,Infinity,-1,1000]){const x=studio.syntheticLayout();x.page.margins.left=n;rejected(studio.validateTemplate(x));}
  const x=studio.syntheticLayout();x.page.headerHeight=0;rejected(studio.validateTemplate(x),'INVALID_GEOMETRY');
  const long=studio.syntheticLayout();long.name='x'.repeat(121);rejected(studio.validateTemplate(long));
  const many=studio.syntheticLayout();many.body.push(...Array.from({length:195},(_,i)=>({id:`s${i}`,type:'spacer' as const,height:1})));rejected(studio.validateTemplate(many),'RESOURCE_LIMIT');
  const deep=studio.syntheticLayout();let nested:studio.Block={id:'leaf',type:'text',text:'deep'};for(let i=0;i<5;i++)nested={id:`r${i}`,type:'row',columns:[{width:1,blocks:[nested]}]};deep.body.push(nested);rejected(studio.validateTemplate(deep),'RESOURCE_LIMIT');
  rejected(studio.parseJsonInput(' '.repeat(262145)),'RESOURCE_LIMIT');
});
test('S1: prototype keys, accessors, cycles, functions, dates, arrays and executable interpolation rejected',()=>{
  for(const key of ['__proto__','constructor','prototype'])rejected(studio.parseJsonInput(`{"${key}":{}}`),'UNSAFE_INPUT');
  let called=false;const getter=Object.defineProperty({},'schema',{enumerable:true,get(){called=true;return 'x';}});rejected(studio.validateTemplate(getter),'UNSAFE_INPUT');assert.equal(called,false);
  const cycle:any={};cycle.self=cycle;
  for(const item of [cycle,()=>1,new Date(),{x:undefined},{x:Symbol('bad')},new Array(2)])rejected(studio.validateTemplate(item),'UNSAFE_INPUT');
  for(const text of ['<script>alert(1)</script>','javascript:bad','${totals.grandTotal}','{{items[].price}}','$(command)']){const x=studio.syntheticLayout();x.body.push({id:'unsafe',type:'text',text});rejected(studio.validateTemplate(x),'UNSAFE_INPUT');}
  assert.equal(({} as any).polluted,undefined);
});
test('S1: financial restrictions apply to field blocks, columns, bands, labels and metadata',()=>{
  const x=studio.syntheticLayout('bills');x.documentKind='delivery-challans';
  rejected(studio.validateTemplate(x),'FINANCIAL_POLICY');
  assert.equal(studio.validateTemplate(x,{showPrices:true,showTax:true,showTotals:true}).success,true);
  x.bands.header.blocks.push({id:'band-tax',type:'field',binding:'totals.tax',format:'money'});rejected(studio.validateTemplate(x,{showPrices:true,showTax:true,showTotals:true}),'FINANCIAL_POLICY');
  const dc:any=studio.syntheticLayout('delivery-challans');dc.body[0].label='${totals.grandTotal}';rejected(studio.validateTemplate(dc),'UNSAFE_INPUT');
  dc.body[0].label='Total';dc.policy={showTotals:true};rejected(studio.validateTemplate(dc));
  assert.equal(studio.visibleField('items[].taxAmount',studio.defaultPolicy('delivery-challans')),false);
  assert.ok(studio.fieldRegistry.every(e=>e.readOnly&&e.documentKinds.length===4&&e.contexts.length>0&&e.formats.length>0));
});
test('S2: legacy/custom and multipage-oriented synthetic contexts validate for every kind',()=>{
  for(const kind of studio.kinds)for(const legacy of [true,false])assert.equal(studio.validatePrintContext(studio.syntheticPrintContext(kind,legacy)).success,true);
  assert.equal(studio.validatePrintContext(studio.syntheticLongContext()).success,true);
  for(const kind of studio.kinds)for(const fixture of Object.values(studio.syntheticInvalidLayouts(kind)))if(typeof fixture==='string')rejected(studio.parseJsonInput(fixture));else rejected(studio.validateTemplate(fixture));
});
test('S2: decimal strings are exact, bounded, not coerced or recalculated',()=>{
  const x=studio.syntheticPrintContext();x.items[0].quantity='0.000001';x.items[0].unitPrice='1000000000000.00';x.items[0].taxRate='100.000000';
  const result=studio.validatePrintContext(x);assert.equal(result.success,true);if(result.success)assert.deepEqual(result.data.items,x.items);
  for(const value of [1,'0.0000001','1e3','-1','01','1000000001']){const bad:any=studio.syntheticPrintContext();bad.items[0].quantity=value;rejected(studio.validatePrintContext(bad));}
  for(const value of ['1.001','1000000000000.01']){const bad=studio.syntheticPrintContext();bad.totals.grandTotal=value;rejected(studio.validatePrintContext(bad));}
  const inconsistent=studio.syntheticPrintContext();inconsistent.totals.grandTotal='999.00';assert.equal(studio.validatePrintContext(inconsistent).success,true,'Shape validation cannot prove commercial truth');
  rejected(studio.validateAuthoritativeValues(inconsistent,{items:x.items,totals:x.totals}),'AUTHORITATIVE_MISMATCH');
});
test('S2: authoritative comparison uses existing commercial calculation outputs without altering them',()=>{
  const calculated=totals([{description:'Synthetic work',quantity:'2',price:'10.00',tax:'2.00'}]);
  const x=studio.syntheticPrintContext();x.items=[{description:'Synthetic work',quantity:calculated.items[0].quantity,unitPrice:calculated.items[0].price,taxRate:null,taxAmount:calculated.items[0].tax,lineTotal:calculated.items[0].lineTotal}];
  x.totals={subtotal:calculated.subtotal,tax:calculated.taxTotal,grandTotal:calculated.amount};
  assert.equal(studio.validateAuthoritativeValues(x,{items:x.items,totals:x.totals}).success,true);
  assert.equal(x.totals.grandTotal,'22.00');
});
test('S2: draft, first-save, baseline, edit and reapply provenance distinguish origins',()=>{
  const first=studio.syntheticPrintContext();assert.equal(studio.validatePrintContext(first).success,true);
  const edit=revise(first);assert.equal(studio.validateRevisionInheritance(first,edit).success,true);
  const reapply=revise(first,'reapply');if(reapply.rendering.mode==='custom')reapply.rendering.publishedVersionId='fixture-new-version';assert.equal(studio.validateRevisionInheritance(first,reapply).success,true);
  const baseline=studio.syntheticPrintContext('bills',true);baseline.provenance={...baseline.provenance,captureKind:'legacy-baseline',originalPrintSnapshotId:null,historicalAppearanceUnknown:true,reason:'Explicit synthetic baseline'};assert.equal(studio.validatePrintContext(baseline).success,true);
  const draft=studio.syntheticPrintContext();draft.mode='draft';draft.provenance={...draft.provenance,captureKind:'draft',documentId:null,recordSnapshotId:null,printSnapshotId:null,originalPrintSnapshotId:null,printRevision:null,parentPrintSnapshotId:null};assert.equal(studio.validatePrintContext(draft).success,true);
  const wrong=clone(baseline);wrong.provenance.originalPrintSnapshotId='invented-original';rejected(studio.validatePrintContext(wrong),'INVALID_PROVENANCE');
  const wrongFirst=clone(first);wrongFirst.provenance.parentPrintSnapshotId='parent';rejected(studio.validatePrintContext(wrongFirst),'INVALID_PROVENANCE');
});
test('S2: ordinary revisions inherit pinned branding/config/layout and preserve original pointer',()=>{
  const p=studio.syntheticPrintContext();
  for(const mutate of [(x:studio.PrintContext)=>x.firm.name='Changed',(x:studio.PrintContext)=>x.format.currency='USD',(x:studio.PrintContext)=>x.policy.showTax=false,(x:studio.PrintContext)=>x.presentation.footer='New terms',(x:studio.PrintContext)=>{if(x.rendering.mode==='custom')x.rendering.templateHash='d'.repeat(64);}]){const n=revise(p);mutate(n);rejected(studio.validateRevisionInheritance(p,n),'INHERITANCE_MISMATCH');}
  const n=revise(p);n.document.remarks='Explicit correction';assert.equal(studio.validateRevisionInheritance(p,n).success,true);
  n.provenance.originalPrintSnapshotId='different';rejected(studio.validateRevisionInheritance(p,n),'INVALID_PROVENANCE');
  const r=revise(p,'reapply');r.document.number='CHANGED';rejected(studio.validateRevisionInheritance(p,r),'AUTHORITATIVE_MISMATCH');
});
test('S2: dependency integrity shapes, ownership separation, immutable renderer/version identities',()=>{
  const x=studio.syntheticPrintContext();x.dependencies[0].sha256='d'.repeat(64);rejected(studio.validatePrintContext(x),'DEPENDENCY_MISMATCH');
  for(const mutate of [(v:any)=>v.contractVersion=2,(v:any)=>v.rendering.rendererVersion='latest',(v:any)=>v.dependencies[0].role='background',(v:any)=>v.firm.logo.url='https://example.test']){const v=studio.syntheticPrintContext();mutate(v);rejected(studio.validatePrintContext(v));}
  const layout=studio.syntheticLayout();layout.body.push({id:'unowned',type:'image',source:{type:'asset',assetId:'foreign-asset'},width:10,height:10,fit:'contain'});assert.equal(studio.validateTemplate(layout).success,true,'Pure validation cannot prove ownership');
});
test('S3: deterministic canonical UTF-8 serialization and domain-separated SHA-256',()=>{
  const layout=studio.syntheticLayout();const reordered=Object.fromEntries(Object.entries(layout).reverse());
  assert.equal(studio.serializeTemplate(layout),studio.serializeTemplate(reordered));assert.deepEqual(hashTemplate(layout),hashTemplate(reordered));
  const serialized=studio.serializeTemplate(layout);assert.equal(hashTemplate(layout).sha256,createHash('sha256').update(serialized,'utf8').digest('hex'));
  assert.equal(studio.canonicalSerialize({z:'é',a:['1.00','1.0']}),'{"a":["1.00","1.0"],"z":"é"}');
  const changed=clone(layout);changed.body.reverse();assert.notEqual(hashTemplate(layout).sha256,hashTemplate(changed).sha256);
  changed.name='Other';assert.notEqual(hashTemplate(layout).sha256,hashTemplate(changed).sha256);
  const context=studio.syntheticPrintContext();const next=clone(context);next.items[0].quantity='2.0';assert.notEqual(hashPrintContext(context).sha256,hashPrintContext(next).sha256);
  assert.throws(()=>hashTemplate({...layout,draftRevision:7}));assert.throws(()=>studio.canonicalSerialize({bad:undefined}));
});
test('S3: JSON Schema generated directly from authoritative Zod, representative structural consistency',async()=>{
  const schema=studio.generateTemplateJsonSchema();assert.deepEqual(schema,z.toJSONSchema(studio.v1TemplateStructureSchema,{target:'draft-2020-12',cycles:'ref',reused:'ref'}));
  for(const kind of studio.kinds){const x=studio.syntheticLayout(kind);assert.equal(matchesSchema(schema,x),true);assert.equal(matchesSchema(schema,{...x,unknown:true}),false);assert.equal(matchesSchema(schema,{...x,schemaVersion:2}),false);}
  const docs=await readFile(new URL('../../docs/smart-document-studio/TEMPLATE-SCHEMA.md',import.meta.url),'utf8');
  const example=[...docs.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map(m=>JSON.parse(m[1])).find(x=>x.schemaVersion===1);assert.ok(example,'Documentation contains a complete V1 template example');assert.equal(matchesSchema(schema,example),true);assert.equal(studio.validateTemplate(example).success,true);
  assert.ok(studio.semanticRules.some(s=>s.includes('policy')),'Non-JSON-Schema semantics documented');
});
test('S3: frontend/backend contracts are the same exports and browser graph has no Node hashing',()=>{
  const layout:browser.TemplateLayout=studio.syntheticLayout();const context:browser.PrintContext=studio.syntheticPrintContext();
  assert.equal(browser.validateTemplate(layout).success,true);assert.equal(browser.validatePrintContext(context).success,true);
  assert.equal(browser.templateSchema,studio.templateSchema);assert.equal('hashTemplate'in browser,false);
});
test('prompt foundation embeds official specification/example and works without providers or network',()=>{
  for(const documentKind of studio.kinds){const prompt=studio.buildTemplatePrompt({firmId:'synthetic-firm',documentKind,schemaVersion:1,instructions:'Navy header and gold lines'});
    for(const section of ['OFFICIAL GENERATED JSON SCHEMA','APPLICABLE READ-ONLY FIELD REGISTRY','MANDATORY SEMANTIC/SECURITY RULES','SYNTHETIC VALID EXAMPLE','Navy header and gold lines','no Markdown'])assert.ok(prompt.includes(section));
    assert.ok(prompt.includes(JSON.stringify(studio.generateTemplateJsonSchema())));assert.ok(prompt.includes(JSON.stringify(studio.syntheticLayout(documentKind))));
  }
  assert.throws(()=>studio.buildTemplatePrompt({firmId:'fixture',documentKind:'bills',schemaVersion:1,instructions:'Design',apiKey:'secret'}));
});
test('repair prompts sanitize messages, unknown paths, IDs and rejected content',()=>{
  const marker='PRIVATE-CUSTOMER-SECRET';const prompt=studio.buildRepairPrompt({documentKind:'bills',schemaVersion:1,errors:[{code:'INVALID_BINDING',path:'$.body[0].binding',message:marker,blockId:marker},{code:'INVALID_STRUCTURE',path:'$.'+marker,message:'<script>bad</script>'}]});
  assert.ok(!prompt.includes(marker));assert.ok(!prompt.includes('<script>'));assert.ok(prompt.includes('$.body[0].binding'));assert.ok(prompt.includes('SANITIZED VALIDATION ERRORS'));
  assert.throws(()=>studio.buildRepairPrompt({documentKind:'bills',schemaVersion:1,errors:[],rawJson:marker}));
});
test('shared API versions, optimistic identities, artifact readiness and reapply confirmation are distinct',()=>{
  assert.equal(studio.versionIdentitySchema.safeParse({schemaVersion:1,fieldRegistryVersion:1,contractVersion:1,serializationVersion:1,draftRevision:4,publishedVersionId:'version-2',publishedVersionOrdinal:2,rendererVersion:'studio-pdfkit-v1'}).success,true);
  assert.equal(studio.artifactStateSchema.safeParse({state:'ready',snapshotId:'snapshot',attempt:1}).success,false);
  assert.equal(studio.assignmentRequestSchema.safeParse({mode:'legacy',expectedRevision:1,reason:'Synthetic reason',publishedVersionId:'version'}).success,false);
  assert.equal(studio.reapplyRequestSchema.safeParse({expectedPrintRevision:1,publishedVersionId:'version',reason:'reason',confirmationToken:'confirmation',confirmed:false}).success,false);
});
