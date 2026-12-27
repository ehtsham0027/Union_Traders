import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import {syntheticLayout,kinds,type StudioPlan} from '../src/shared/document-studio/index.js';
import {font,fixedFixture} from './studio-v2-fixtures.js';
import {createHash} from 'node:crypto';
const byteHash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
import {pdfText} from './pdf-text.js';

test('Phase 5A isolated persistence, font ownership, custom snapshots and immutable v1 history',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'uts-authoring-')),databaseName=`uts_authoring_test_${randomBytes(6).toString('hex')}`,restoreName=databaseName+'_restore';
  const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
  Object.assign(process.env,{NODE_ENV:'test',PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex')});
  const connection=await mysql.createConnection({...credentials,database:undefined}),database=await import('../src/database/knex.js');let server:import('node:http').Server|undefined;
  try{
    await connection.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);await (await import('../src/services/installation.service.js')).installApplication(credentials);const db=await database.getDatabase();
    const {app}=await import('../src/app.js');server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server!.once('listening',r));const address=server.address();assert.ok(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}/api/v1/`;let cookie='';
    const request=async(path:string,body?:unknown,method='POST',session=cookie,key?:string)=>{const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Cookie:session,...(key?{'Idempotency-Key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});const bytes=Buffer.from(await response.arrayBuffer());let data:any;try{data=JSON.parse(bytes.toString());}catch{data=null;}return {status:response.status,data,bytes,cookie:response.headers.get('set-cookie')?.split(';')[0]||''};};
    const setupResponse=await fetch(base+'auth/setup',{method:'POST',headers:{'Content-Type':'application/json','X-Installation-Key':process.env.INSTALLATION_SECRET!},body:JSON.stringify({name:'Author Admin',email:'author@example.test',password:'Author-test-password-123'})});assert.equal(setupResponse.status,201);cookie=setupResponse.headers.get('set-cookie')!.split(';')[0];
    const b=(path:string,body?:unknown,method='POST',session=cookie,key?:string)=>request('business/'+path,method==='POST'&&path==='records/bills'?{clientRequestId:randomUUID(),...(body as object)}:body,method,session,key),s=(path:string,body?:unknown,method='POST',session=cookie,key?:string)=>b('document-studio/'+path,body,method,session,key);
    const firm=(await b('records/firms',{name:'Synthetic Author Firm'})).data.record,other=(await b('records/firms',{name:'Synthetic Foreign Firm'})).data.record,actor=await db('uts_users').where({email:'author@example.test'}).first();
    const payload={firmId:firm.id,firm:firm.name,customer:'Synthetic author buyer',date:'2026-12-13',items:[{description:'Preserved financial value',quantity:'2',price:'10',tax:'2'}]};

    const expect=async(p:ReturnType<typeof s>,status=200)=>{const r=await p;assert.equal(r.status,status,JSON.stringify(r.data));return r;};
    const originalTemplate=(await expect(s('templates',{firmId:firm.id,layout:syntheticLayout()}),201)).data;
    const oldVersion=(await expect(s(`templates/${originalTemplate.id}/publish`,{expectedRevision:1,reason:'v1 preservation fixture'}),201)).data;
    await expect(s(`assignments/${firm.id}/bills`,{mode:'custom',publishedVersionId:oldVersion.id,expectedRevision:0,reason:'Explicit v1 fixture'},'PUT'));
    const oldDoc=(await expect(b('records/bills',payload),201)).data.record;
    const oldPdf=(await expect(s(`documents/${oldDoc.id}/pdf`,undefined,'GET'))).bytes;
    const originalVersionRow=await db('uts_document_template_versions').where({id:oldVersion.id}).first();
    const originalDraft=(await expect(s(`templates/${originalTemplate.id}`,undefined,'GET'))).data;
    let upgradedId='',fontId='';
    await t.test('explicit upgrade creates independent drafts, optimistic retries, no reassignment or history changes',async()=>{
      const key=randomUUID(),upgraded=(await expect(s(`templates/${originalTemplate.id}/upgrade-v2`,{expectedRevision:1},'POST',cookie,key),201)).data;upgradedId=upgraded.id;assert.notEqual(upgradedId,originalTemplate.id);
      assert.equal((await expect(s(`templates/${originalTemplate.id}/upgrade-v2`,{expectedRevision:1},'POST',cookie,key),201)).data.id,upgradedId);
      await expect(s(`templates/${originalTemplate.id}/upgrade-v2`,{expectedRevision:2}),409);
      assert.deepEqual((await expect(s(`templates/${originalTemplate.id}`,undefined,'GET'))).data,originalDraft);
      assert.deepEqual(await db('uts_document_template_versions').where({id:oldVersion.id}).first(),originalVersionRow);
      assert.equal((await db('uts_document_template_assignments').where({owner_firm_id:firm.id,document_kind:'bills'}).first()).version_id,oldVersion.id);
      assert.deepEqual((await expect(s(`documents/${oldDoc.id}/pdf`,undefined,'GET'))).bytes,oldPdf);
    });
    await t.test('font upload authorization precedes parsing, validates metadata and immutable ownership',async()=>{
      const response=await fetch(base+'business/document-studio/assets',{method:'POST',headers:{Cookie:cookie,'Content-Type':'font/ttf','X-Firm-Id':firm.id,'X-Asset-Role':'font'},body:font});const uploaded=await response.json();assert.equal(response.status,201,JSON.stringify(uploaded));fontId=uploaded.id;
      const row=await db('uts_document_template_assets').where({id:fontId}).first();assert.equal(JSON.parse(row.metadata_json).urdu,true);assert.equal(row.sha256,byteHash(font));assert.match(row.storage_key,/\.ttf$/);
      const bad=await fetch(base+'business/document-studio/assets',{method:'POST',headers:{Cookie:cookie,'Content-Type':'font/ttf','X-Firm-Id':firm.id,'X-Asset-Role':'font'},body:Buffer.from('bad font')});assert.equal(bad.status,422);
      await b('users',{name:'V2 Reader',email:'v2-reader@example.test',password:'Reader-test-password-123',role:'employee',active:true,firms:[{firmId:other.id,permissions:['read','print','export']}]});const reader=(await request('auth/login',{email:'v2-reader@example.test',password:'Reader-test-password-123'})).cookie;
      assert.equal((await s('assets/'+fontId,undefined,'GET',reader)).status,403);
      const denied=await fetch(base+'business/document-studio/assets',{method:'POST',headers:{Cookie:reader,'Content-Type':'font/ttf','X-Firm-Id':firm.id,'X-Asset-Role':'font'},body:font});assert.equal(denied.status,403);
      cookie=(await request('auth/login',{email:'author@example.test',password:'Author-test-password-123'},'POST','')).cookie;
      const foreign=fixedFixture().layout;foreign.design!.placements[0].fontAssetId=fontId;await expect(s('templates',{firmId:other.id,layout:foreign}),422);
    });
    await t.test('all four v2 kinds publish, pin fonts and fields, respect DC policy and retain original ready bytes',async()=>{
      for(const kind of kinds){const f=fixedFixture(kind),layout=f.layout;
        layout.design!.fields=[{id:'registered',label:'Registered',scope:'firm',type:'number',required:true,default:1,choices:[]},{id:'dispatch',label:'Dispatch',scope:'document',type:'choice',required:true,default:'Courier',choices:['Courier','Collect']},{id:'batch',label:'Batch',scope:'item',type:'text',required:true,default:'DEFAULT',choices:[]}];
        layout.design!.itemColumns=[{fieldId:'batch',label:'Batch',width:2}];layout.design!.placements.find(p=>p.blockId==='customer')!.fontAssetId=fontId;
        const created=(await expect(s('templates',{firmId:firm.id,layout}),201)).data;
        await expect(s(`templates/${created.id}/firm-fields`,{registered:2},'PUT'));await expect(s(`templates/${created.id}/firm-fields`,{registered:'bad'},'PUT'),422);
        const published=(await expect(s(`templates/${created.id}/publish`,{expectedRevision:1,reason:'Phase 5A synthetic publication'}),201)).data;
        const exported=(await expect(s(`templates/${created.id}/export`,undefined,'GET'))).data;assert.equal(exported.assets[0].role,'font');assert.equal(exported.assets[0].width,0);
        const version=await db('uts_document_template_versions').where({id:published.id}).first();assert.equal(version.schema_version,2);assert.equal(version.renderer_compatibility,'studio-pdfkit-v2');
        const assignment=await db('uts_document_template_assignments').where({owner_firm_id:firm.id,document_kind:kind}).first();await expect(s(`assignments/${firm.id}/${kind}`,{mode:'custom',publishedVersionId:published.id,expectedRevision:assignment?.revision??0,reason:'Explicit v2 fixture'},'PUT'));
        const data={...payload,customer:'?????? ABC-123',customFields:{dispatch:'Collect'},items:[{...payload.items[0],customFields:{batch:'BATCH-SAVED'}}]};
        const saved=(await expect(b(kind==='quotations'?'records/quotations':'records/bills',data),201)).data.record;
        const linked=kind==='quotations'?saved:JSON.parse((await db('uts_business_records').where({kind}).whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.transactionId')) = ?",[saved.transactionId]).first()).data);
        const id=kind==='quotations'?saved.id:(await db('uts_business_records').where({kind}).whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.transactionId')) = ?",[saved.transactionId]).first()).id;
        const head=await db('uts_document_print_heads').where({document_id:id}).first(),row=await db('uts_document_print_snapshots').where({id:head.latest_snapshot_id}).first(),context=JSON.parse(row.canonical_context).content;
        assert.equal(context.rendering.templateSchemaVersion,2);assert.equal(context.customFields.firm.registered,2);assert.equal(context.customFields.document.dispatch,'Collect');assert.equal(context.customFields.items[0].batch,'BATCH-SAVED');assert.equal(context.items[0].unitPrice,'10.00');assert.ok(context.dependencies.some((d:any)=>d.identity===fontId&&d.role==='font'));
        const pdf=(await expect(s(`documents/${id}/pdf`,undefined,'GET'))).bytes;assert.ok(pdfText(pdf).includes('BATCH-SAVED'));assert.equal(pdfText(pdf).includes('PKR'),kind!=='delivery-challans');
        await expect(s('assets/'+fontId,undefined,'DELETE'),409);
      }
      const newest=await db('uts_document_template_versions').where({owner_firm_id:firm.id,document_kind:'bills',schema_version:2}).orderBy('published_at','desc').first();
      const plan=(await expect(s('plans',{firmId:firm.id,operation:'reapply',reason:'Explicit v1 to v2 historical preservation test',documents:[{documentId:oldDoc.id,publishedVersionId:newest.id}]} ,'POST',cookie,randomUUID()),201)).data,item=plan.items[0];
      await expect(s(`plans/${plan.id}/items/${item.id}/preview`,undefined,'GET'));await expect(s(`plans/${plan.id}/confirm`,{itemId:item.id,confirmationToken:item.confirmationToken,confirmed:true}));
      const latest=await expect(s(`documents/${oldDoc.id}/pdf?selection=latest`,undefined,'GET'));assert.notEqual(byteHash(latest.bytes),byteHash(oldPdf));
      assert.deepEqual((await expect(s(`documents/${oldDoc.id}/pdf?selection=original`,undefined,'GET'))).bytes,oldPdf);
      assert.deepEqual(await db('uts_document_template_versions').where({id:oldVersion.id}).first(),originalVersionRow);
    });
    await t.test('owned font copy/import and encrypted backup retain exact dependencies',async()=>{
      const {DocumentStudioLibrary}=await import('../src/services/document-studio-library.service.js'),lib=new DocumentStudioLibrary(db);
      const rows=await db('uts_document_templates').where({owner_firm_id:firm.id,document_kind:'quotations'}),source=rows.find((r:any)=>JSON.parse(r.draft_json).schemaVersion===2);assert.ok(source);
      const copy=await lib.copy(actor,source.id,other.id,'Copied font layout',randomUUID()),exported=await lib.export(actor,copy.id);assert.notEqual(exported.assets[0].assetId,fontId);assert.equal(exported.assets[0].sha256,byteHash(font));
      const imported=await s('imports',{firmId:other.id,...exported},'POST',cookie,randomUUID());assert.equal(imported.status,201,JSON.stringify(imported.data));
      const {createBackup,readBackup,restoreBackup}=await import('../src/services/backup.service.js');const backup=await createBackup(db),saved=await readBackup(backup.file);assert.ok(saved.files.some(f=>f.name.endsWith('.ttf')));
      await connection.query(`CREATE DATABASE \`${restoreName}\` CHARACTER SET utf8mb4`);const target=database.createDatabaseClient({...credentials,database:restoreName});try{await restoreBackup(target,backup.file,join(directory,'restored'));assert.equal((await target('uts_document_template_assets').where({id:fontId}).first()).sha256,byteHash(font));assert.equal((await target('uts_document_template_versions').where({id:oldVersion.id}).first()).canonical_json,originalVersionRow.canonical_json);}finally{await target.destroy();}
    });
  }finally{if(server)await new Promise<void>(r=>server!.close(()=>r()));await database.closeDatabase();await connection.query(`DROP DATABASE IF EXISTS \`${restoreName}\``);await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await connection.end();await rm(directory,{recursive:true,force:true});}
});
