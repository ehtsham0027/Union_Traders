// Operator template installation only; never bootstraps the app or runs migrations.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
process.umask(0o077);
const root=path.dirname(new URL(import.meta.url).pathname),mode=process.argv[2];
assert.ok(/^\/home\/u963318110\/uts-live-bill-templates-[A-Za-z0-9]+$/.test(root));
assert.ok(['prepare','apply','verify','rollback'].includes(mode));
const base='/home/u963318110/domains/firms.mzpospro.com';
const build='01a2bd18-60cd-7147-94e4-6b59dd321c8c',release=base+'/hbuilds/versions/'+build+'/nodejs';
assert.equal(fs.realpathSync(base+'/hbuilds/current'),path.dirname(release),'Production build changed');
const require=createRequire(release+'/server/hostinger.cjs');
const dotenv=require('dotenv');
const envRaw=fs.readFileSync(base+'/app-private/production.env');
Object.assign(process.env,dotenv.parse(envRaw));
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(process.env.PRIVATE_DATA_DIR,base+'/app-private/data');
const privateHashes={environment:hash(envRaw),databaseConfig:hash(fs.readFileSync(base+'/app-private/data/database-config.enc'))};
const load=name=>import(pathToFileURL(release+'/server/dist/'+name+'.js').href);
const {getDatabase,closeDatabase}=await load('database/knex');
const {DocumentStudioLibrary}=await load('services/document-studio-library.service');
const {hashTemplate}=await load('services/document-studio-hash.service');
const db=await getDatabase(),library=new DocumentStudioLibrary(db);
const bundle=JSON.parse(fs.readFileSync(root+'/local-template-bundle.json'));
const mappings=[
 {local:'UMER TRADERS & GENERAL ORDER SUPPLIERS',live:'Umer Traders & General Order Suppliers',id:'FIR-000002',template:'Heritage Green Bill'},
 {local:'Four Star And Company',live:'M/S Four Star and Company',id:'FIR-000003',template:'Four Star Sidebar Bill'},
 {local:'M/S A.K Associates',live:'M/S A.K. Associates',id:'FIR-000001',template:'A.K Corporate Ledger Bill'},
];
const allowed=new Set(['uts_document_templates','uts_document_template_versions','uts_document_template_assets','uts_document_template_asset_refs','uts_document_template_draft_asset_refs','uts_document_template_assignments','uts_document_template_requests','uts_audit_events']);
const canonical=value=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)&&!Buffer.isBuffer(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
async function fingerprint(){
 return db.transaction(async trx=>{
  const rows=await trx.raw("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
  const result={};
  for(const {name} of rows[0]){const data=await trx(name).select('*');result[name]={rows:data.length,sha256:hash(data.map(r=>hash(canonical(r))).sort().join('\n'))};}
  return result;
 });
}
function inventory(directory,relative=''){
 if(!fs.existsSync(directory))return [];
 const result=[];
 for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
  const filename=path.join(directory,entry.name),name=relative+'/'+entry.name;
  assert.ok(!entry.isSymbolicLink(),'Unexpected durable symlink');
  if(entry.isDirectory())result.push(...inventory(filename,name));
  else if(entry.isFile())result.push({name,bytes:fs.statSync(filename).size,sha256:hash(fs.readFileSync(filename))});
 }
 return result.sort((a,b)=>a.name.localeCompare(b.name));
}
const statePath=root+'/state.json';let state=fs.existsSync(statePath)?JSON.parse(fs.readFileSync(statePath)):null;
const save=()=>{fs.writeFileSync(root+'/state.next',JSON.stringify(state,null,2)+'\n',{mode:0o600});fs.renameSync(root+'/state.next',statePath);};
try{
 const actor=await db('uts_users').where({active:true,role:'super_admin'}).first();assert.ok(actor,'Active Super Admin required');
 const firms=await db('uts_business_records').where({kind:'firms'}).whereNull('deleted_at');assert.equal(firms.length,3);
 for(const mapping of mappings)assert.equal(JSON.parse(firms.find(f=>f.id===mapping.id)?.data||'{}').name,mapping.live,'Firm identity mismatch');
 assert.equal((await db('uts_knex_migrations')).length,15);
 assert.ok((await db('uts_knex_migrations_lock')).every(r=>Number(r.is_locked)===0));
 if(mode==='prepare'){
  if(!state){
   const before=await db('uts_document_template_assignments').where({document_kind:'bills'});
   assert.equal(before.length,0,'Unexpected existing bill assignment; inspect before replacing');
   assert.equal((await db('uts_document_templates').where({document_kind:'bills'})).length,0,'Unexpected existing bill templates');
   state={build,createdAt:new Date().toISOString(),privateHashes,beforeAssignments:before,beforeTables:await fingerprint(),beforeDurable:inventory(base+'/app-private/data'),templates:[]};save();
  }
  for(const mapping of mappings){
   const source=bundle.firms.find(f=>f.name===mapping.local);assert.ok(source);assert.equal(source.layout.name,mapping.template);
   let item=state.templates.find(t=>t.firmId===mapping.id);
   if(!item){item={firmId:mapping.id,firm:mapping.live,templateName:mapping.template,assetMap:{},requestKey:randomUUID()};state.templates.push(item);save();}
   for(const sourceAsset of source.assets){
    const bytes=fs.readFileSync(root+'/'+sourceAsset.file);assert.equal(hash(bytes),sourceAsset.sha256);assert.equal(bytes.length,sourceAsset.bytes);
    if(!item.assetMap[sourceAsset.id]){const asset=await library.upload(actor,mapping.id,sourceAsset.role,bytes,sourceAsset.mediaType);item.assetMap[sourceAsset.id]=asset.id;save();}
   }
   const remap=value=>Array.isArray(value)?value.map(remap):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==='assetId'&&typeof v==='string'?(item.assetMap[v]||v):remap(v)])):value;
   const desired=remap(source.layout);item.expectedHash=hashTemplate(desired).sha256;
   if(!item.templateId){const created=await library.create(actor,mapping.id,desired,item.requestKey);item.templateId=created.id;save();}
   const detail=await library.get(actor,item.templateId);assert.equal(hashTemplate(detail.layout).sha256,item.expectedHash);
   if(!item.versionId){const version=await library.publish(actor,item.templateId,detail.draftRevision,'Install the existing local portrait A4 bill design on the matching live firm',item.requestKey);item.versionId=version.id;item.versionSha256=version.sha256;save();}
   const preview=await library.previewLayout(actor,mapping.id,detail.layout,'short');
   assert.ok(preview.bytes.subarray(0,5).equals(Buffer.from('%PDF-')));
   const {PDFDocument}=require('@cantoo/pdf-lib');const pdf=await PDFDocument.load(preview.bytes);
   for(const page of pdf.getPages()){assert.ok(Math.abs(page.getWidth()-595.28)<1);assert.ok(Math.abs(page.getHeight()-841.89)<1);}
   fs.writeFileSync(root+'/'+mapping.id+'-preview.pdf',preview.bytes,{mode:0o600});
   item.previewPages=preview.pages;item.validated=true;save();
   console.log(JSON.stringify({phase:'prepared',firm:mapping.live,template:item.templateName,versionId:item.versionId,portraitA4:true,publicationValidation:['short','multipage','tall']}));
  }
  assert.equal(state.templates.filter(t=>t.validated).length,3);state.preparedAt=new Date().toISOString();save();
 }else{
  assert.ok(state?.preparedAt,'All templates must be prepared first');
  if(mode==='apply'){
   assert.ok(!state.appliedAt,'Assignments already applied');
   await db.transaction(async trx=>{
    const service=new DocumentStudioLibrary(trx);
    for(const item of state.templates){const current=await trx('uts_document_template_assignments').where({owner_firm_id:item.firmId,document_kind:'bills'}).first();assert.equal(current,undefined,'Bill assignment changed after preparation');await service.assign(actor,item.firmId,'bills',{mode:'custom',expectedRevision:0,publishedVersionId:item.versionId,reason:'Use the matching local portrait A4 bill design for future bills; preserve saved documents'},randomUUID());}
   });
   state.appliedAt=new Date().toISOString();save();
  }
  if(mode==='rollback'){
   await db.transaction(async trx=>{const service=new DocumentStudioLibrary(trx);for(const item of state.templates){const current=await trx('uts_document_template_assignments').where({owner_firm_id:item.firmId,document_kind:'bills'}).first();assert.equal(current.version_id,item.versionId);await service.assign(actor,item.firmId,'bills',{mode:'legacy',expectedRevision:current.revision,reason:'Roll back the local bill design installation; retain published history and assets'},randomUUID());}});
   state.rolledBackAt=new Date().toISOString();save();
  }
  if(mode==='verify'){
   assert.ok(state.appliedAt&&!state.rolledBackAt);
   const {currentPrintContext}=await load('services/print-context.service');
   const {renderPrintContext}=await load('services/print-dispatcher.service');
   const {syntheticPrintContext}=await load('shared/document-studio/index');
   const sample=syntheticPrintContext('bills'),row=sample.items[0];
   for(const item of state.templates){
    const images={};
    const data={number:'SYNTHETIC-VERIFY',date:sample.document.date,status:'Draft',customer:'Synthetic assignment customer',po:'SYNTHETIC-PO',items:[{description:row.description,quantity:row.quantity,price:row.unitPrice,tax:row.taxAmount,taxRate:row.taxRate,lineTotal:row.lineTotal}],subtotal:sample.totals.subtotal,taxTotal:sample.totals.tax,amount:sample.totals.grandTotal};
    const context=await db.transaction(trx=>currentPrintContext(trx,actor,item.firmId,'bills',data,images,true));
    assert.equal(context.rendering.mode,'custom');assert.equal(context.rendering.publishedVersionId,item.versionId);assert.equal(context.rendering.templateHash,item.expectedHash);
    const result=await renderPrintContext(db,context,images);assert.ok(result.bytes.subarray(0,5).equals(Buffer.from('%PDF-')));
    fs.writeFileSync(root+'/'+item.firmId+'-assigned.pdf',result.bytes,{mode:0o600});
    item.normalAssignmentVerified=true;
   }
   state.normalPreviewVerifiedAt=new Date().toISOString();save();
  }
 }
 const after=await fingerprint();
 const unexpected=Object.keys(state.beforeTables).filter(name=>!allowed.has(name)&&state.beforeTables[name].sha256!==after[name].sha256);
 assert.deepEqual(unexpected,[],'Non-template production records changed');
 for(const file of state.beforeDurable){const filename=base+'/app-private/data'+file.name;assert.ok(fs.existsSync(filename));assert.equal(hash(fs.readFileSync(filename)),file.sha256,'Existing durable file changed');}
 assert.equal(hash(fs.readFileSync(base+'/app-private/production.env')),state.privateHashes.environment);
 assert.equal(hash(fs.readFileSync(base+'/app-private/data/database-config.enc')),state.privateHashes.databaseConfig);
 const assignments=await db('uts_document_template_assignments').where({document_kind:'bills'});
 if(state.appliedAt&&!state.rolledBackAt)for(const item of state.templates){const assignment=assignments.find(a=>a.owner_firm_id===item.firmId);assert.equal(assignment?.version_id,item.versionId);assert.equal(assignment.mode,'custom');}
 state.lastVerification={at:new Date().toISOString(),mode,nonTemplateTablesUnchanged:true,originalDurableFilesPreserved:true,privateConfigPreserved:true,afterTables:after};save();
 console.log(JSON.stringify({status:'PASS',mode,build,prepared:state.templates.length,assigned:assignments.length,non_template_tables_unchanged:true,existing_files_preserved:true,private_configuration_preserved:true,templates:state.templates.map(t=>({firm:t.firm,template:t.templateName,firmId:t.firmId,versionId:t.versionId})),applied:!!state.appliedAt&&!state.rolledBackAt}));
}catch(error){console.error(JSON.stringify({status:'FAIL',mode,name:error.name,message:error.message,fields:error.fields}));process.exitCode=1;}
finally{await closeDatabase();}
