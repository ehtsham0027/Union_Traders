import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes, createCipheriv } from 'node:crypto';
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, deflateSync } from 'node:zlib';
import mysql from 'mysql2/promise';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { syntheticLayout, kinds } from '../src/shared/document-studio/index.js';

test('Studio L1/L2/L3 isolated persistence, permissions, concurrency and recovery',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'uts-studio-'));
  const databaseName=`uts_studio_test_${randomBytes(6).toString('hex')}`,restoreName=databaseName+'_restore';
  const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
  process.env.NODE_ENV='test';process.env.PRIVATE_DATA_DIR=directory;process.env.PUBLIC_WEB_ROOT='';process.env.APP_ENCRYPTION_KEY=randomBytes(32).toString('hex');process.env.INSTALLATION_SECRET=randomBytes(32).toString('hex');
  const connection=await mysql.createConnection({...credentials,database:undefined});
  let server:import('node:http').Server|undefined;
  const database=await import('../src/database/knex.js');
  try{
    await connection.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
    const initial=database.createDatabaseClient(credentials),migrationDirectory=fileURLToPath(new URL('../migrations/',import.meta.url));
    const migrationOptions={directory:migrationDirectory,extension:'cjs',loadExtensions:['.cjs'],tableName:'uts_knex_migrations'};
    for(const name of (await readdir(migrationDirectory)).filter(n=>n.endsWith('.cjs')&&n<'202612130001').sort())await initial.migrate.up({...migrationOptions,name});
    const password_hash=await (await import('../src/services/password.service.js')).hashPassword('Studio-password-123');
    const [adminId]=await initial('uts_users').insert({name:'Studio Admin',email:'studio@example.test',password_hash,role:'super_admin',active:true});
    const actor={id:adminId,name:'Studio Admin',email:'studio@example.test',role:'super_admin',active:true};
    await initial('uts_business_records').insert({id:'synthetic-firm-a',kind:'firms',data:JSON.stringify({name:'Synthetic A'})});
    await initial('uts_firms').insert({id:'synthetic-firm-a',name:'Synthetic A'});
    // Fixed prior-release fixture, inserted without calling the new capture hook.
    // These exact synthetic saved values are not an alternate calculation path.
    const priorData={transactionId:'prior-transaction',firmId:'synthetic-firm-a',firm:'Synthetic A',customer:'Synthetic buyer',date:'2026-12-13',status:'Draft',items:[{description:'Synthetic work',quantity:'2',price:'3.50',tax:'1.00',lineTotal:'8.00'}],subtotal:'7.00',taxTotal:'1.00',amount:'8.00'};
    await initial('uts_transactions').insert({id:priorData.transactionId,firm_id:priorData.firmId,data:JSON.stringify(priorData),subtotal:'7.00',tax_total:'1.00',grand_total:'8.00'});
    await initial('uts_transaction_lines').insert({transaction_id:priorData.transactionId,position:0,description:'Synthetic work',quantity:'2',unit_price:'3.50',tax_amount:'1.00',line_total:'8.00'});
    for(const kind of ['bills','invoices','delivery-challans']){const id='prior-'+kind,data={...priorData,number:'PRIOR-001'};await initial('uts_business_records').insert({id,kind,data:JSON.stringify(data)});await initial('uts_transaction_documents').insert({transaction_id:priorData.transactionId,document_id:id,kind});await initial('uts_document_numbers').insert({firm_id:priorData.firmId,kind,number:data.number,document_id:id});await initial('uts_record_versions').insert({record_id:id,transaction_id:priorData.transactionId,version:1,snapshot:JSON.stringify(data),actor_id:actor.id,action:'created'});}
    const legacy={record:{transactionId:priorData.transactionId}};
    // Also rehearse Phase 3 over a populated Phase 2 library, not just business rows.
    await initial.migrate.up({...migrationOptions,name:'202612130001_document_studio_library.cjs'});
    // The current audit helper requires its additive columns even for this older Studio fixture.
    await initial.migrate.up({...migrationOptions,name:'202612250001_customer_finance.cjs'});
    const {DocumentStudioLibrary:PriorLibrary}=await import('../src/services/document-studio-library.service.js');
    const priorLibrary=new PriorLibrary(initial),priorTemplate=await priorLibrary.create(actor,'synthetic-firm-a',syntheticLayout('quotations'));
    await priorLibrary.stageVersion(actor,priorTemplate.id,1,'Prior Phase 2 candidate');
    const priorStudioTables=['uts_document_templates','uts_document_template_versions','uts_document_template_requests'];
    const priorStudioRows=await Promise.all(priorStudioTables.map(table=>initial(table).select('*')));
    const preservationTables=['uts_business_records','uts_transactions','uts_transaction_lines','uts_transaction_documents','uts_document_numbers','uts_record_versions'];
    const before=await Promise.all(preservationTables.map(name=>initial(name).select('*')));
    await (await import('../src/services/installation.service.js')).installApplication(credentials);
    const db=await database.getDatabase();await initial.destroy();
    await t.test('populated synthetic migration preserves business values, numbers and exactly three relationships',async()=>{
      assert.deepEqual(await Promise.all(preservationTables.map(name=>db(name).select('*'))),before);
      assert.deepEqual(await Promise.all(priorStudioTables.map(table=>db(table).select('*'))),priorStudioRows);
      assert.equal((await db('uts_transaction_documents').where({transaction_id:legacy.record.transactionId})).length,3);
      assert.equal(await db.schema.hasTable('uts_document_print_snapshots'),true);assert.equal((await db('uts_document_print_snapshots')).length,0,'no automatic capture of pre-Studio testing rows');
    });
    const {app}=await import('../src/app.js');server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server!.once('listening',r));
    const address=server.address();assert.ok(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}/api/v1/`;
    async function request(path:string,cookie='',method='GET',body?:unknown,headers:Record<string,string>={}){
      const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body===undefined?{}:{body:Buffer.isBuffer(body)?new Uint8Array(body):JSON.stringify(body)})});
      const text=await response.text();let data:any;try{data=JSON.parse(text);}catch{data=text;}return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]||'',headers:response.headers};
    }
    const login=await request('auth/login','','POST',{email:actor.email,password:'Studio-password-123'});assert.equal(login.status,200);const cookie=login.cookie;
    const business=(path:string,method='GET',body?:unknown,c=cookie,headers:Record<string,string>={})=>request('business/'+path,c,method,body,headers);
    const api=(path:string,method='GET',body?:unknown,c=cookie,headers:Record<string,string>={})=>business('document-studio/'+path,method,body,c,headers);
    const firmA='synthetic-firm-a',firmB=(await business('records/firms','POST',{name:'Synthetic B'})).data.record.id;
    assert.equal((await business('users','POST',{name:'Reader',email:'reader-studio@example.test',password:'Reader-password-123',role:'employee',active:true,firms:[{firmId:firmA,permissions:['read']}]})).status,201);
    const employee=(await request('auth/login','','POST',{email:'reader-studio@example.test',password:'Reader-password-123'})).cookie;
    const employeeActor=await db('uts_users').where({email:'reader-studio@example.test'}).first();
    const {DocumentStudioLibrary}=await import('../src/services/document-studio-library.service.js');const service=new DocumentStudioLibrary(db);
    const {decodeAsset,assetPath,byteHash}=await import('../src/services/document-studio-storage.service.js');
    const pngImage=new PNG({width:2,height:2});pngImage.data.fill(255);
    const png=PNG.sync.write(pngImage),jpg=jpeg.encode({width:2,height:2,data:Buffer.alloc(16,255)},80).data;
    const upload=async(bytes=png,mediaType='image/png',firmId=firmA,c=cookie)=>api('assets','POST',bytes,c,{'Content-Type':mediaType,'X-Firm-Id':firmId,'X-Asset-Role':'image'});
    const image=(assetId:string,kind:typeof kinds[number]='bills')=>{const layout=syntheticLayout(kind);layout.body.push({id:'asset-image',type:'image',source:{type:'asset',assetId},width:40,height:40,fit:'contain'});return layout;};
    let templateId='',assetId='',versionId='';
    await t.test('four kinds, independent firms, bounded pagination and empty explicit legacy defaults',async()=>{
      for(const kind of kinds){const r=await api('templates','POST',{firmId:firmA,layout:syntheticLayout(kind)});assert.equal(r.status,201,JSON.stringify(r.data));if(kind==='bills')templateId=r.data.id;}
      assert.equal((await api(`templates?firmId=${firmB}`)).data.total,0);
      assert.equal((await api(`templates?firmId=${firmA}&pageSize=2`)).data.templates.length,2);
      assert.equal((await api(`assignments?firmId=${firmB}`)).data.assignments.length,4);
      assert.equal((await api(`templates?firmId=${firmA}&pageSize=1000`)).status,422);
    });
    await t.test('session and employee boundaries: no drafts, foreign firm metadata or authoring',async()=>{
      assert.equal((await api('capabilities','GET',undefined,'')).status,401);
      assert.equal((await api(`templates?firmId=${firmA}`,'GET',undefined,employee)).data.total,0);
      assert.equal((await api(`templates/${templateId}`,'GET',undefined,employee)).status,404);
      assert.equal((await api(`templates?firmId=${firmB}`,'GET',undefined,employee)).status,403);
      for(const [path,method,body] of [['templates','POST',{firmId:firmA,layout:syntheticLayout()}],['imports','POST',{firmId:firmA,layout:syntheticLayout()}],[`templates/${templateId}/publish`,'POST',{expectedRevision:1,reason:'Test'}],[`templates/${templateId}/copy`,'POST',{destinationFirmId:firmB,name:'Copy'}],[`templates/${templateId}/archive`,'POST',{expectedMetadataRevision:1,reason:'Test'}],[`templates/${templateId}/draft`,'PUT',{expectedRevision:1,layout:syntheticLayout()}],[`assignments/${firmA}/bills`,'PUT',{mode:'legacy',expectedRevision:0,reason:'Test'}],[`templates/${templateId}/export`,'GET',undefined]] as const)assert.equal((await api(path,method,body,employee)).status,403,path);
      assert.equal((await upload(png,'image/png',firmA,employee)).status,403);
    });
    await t.test('optimistic concurrent draft updates and idempotent request payload conflicts',async()=>{
      const layout=syntheticLayout();layout.name='Changed draft';
      const results=await Promise.all([1,2].map(()=>api(`templates/${templateId}/draft`,'PUT',{expectedRevision:1,layout})));
      assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
      const headers={'Idempotency-Key':'create-studio-key-0001'};
      const body={firmId:firmA,layout:syntheticLayout('quotations')};
      const concurrent=await Promise.all([1,2].map(()=>api('imports','POST',body,cookie,headers)));
      assert.equal(concurrent[0].status,201);assert.equal(concurrent[1].status,201);assert.equal(concurrent[0].data.id,concurrent[1].data.id);
      assert.equal((await api('imports','POST',{...body,layout:{...body.layout,name:'Different'}},cookie,headers)).status,409);
      const failure=await api(`templates/${templateId}/draft`,'PUT',{expectedRevision:1,layout});assert.ok(failure.data.error.request_id);assert.equal(failure.data.error.code,'CONFLICT');
    });
    await t.test('real PNG/JPEG decoding, private identities, immutable bytes and hostile media',async()=>{
      const uploaded=await upload();assert.equal(uploaded.status,201,JSON.stringify(uploaded.data));assetId=uploaded.data.id;
      assert.ok(!JSON.stringify(uploaded.data).includes('storage_key'));assert.equal(uploaded.data.sha256,byteHash(png));
      assert.equal((await upload(jpg,'image/jpeg')).status,201);
      for(const [bytes,type,status] of [[Buffer.from('<svg><script/></svg>'),'image/svg+xml',415],[Buffer.from('not an image'),'image/png',422],[png.subarray(0,25),'image/png',422],[Buffer.alloc(2097153),'image/png',413],[png,'image/jpeg',422]] as const)assert.equal((await upload(bytes,type)).status,status);
      const huge=Buffer.from(png);huge.writeUInt32BE(100000,16);assert.throws(()=>decodeAsset(huge,'image/png'));
      const corrupt=Buffer.from(png);corrupt[corrupt.length-5]^=255;assert.throws(()=>decodeAsset(corrupt,'image/png'));
      // Correctly checksummed PNG claiming a tiny interlaced image but inflating
      // to 1 MiB. This exercises the decoder's otherwise unbounded Adam7 path.
      const chunk=(type:string,data:Buffer)=>{
        const body=Buffer.concat([Buffer.from(type),data]);let crc=0xffffffff;
        for(const byte of body){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
        const result=Buffer.alloc(data.length+12);result.writeUInt32BE(data.length);body.copy(result,4);result.writeUInt32BE((crc^0xffffffff)>>>0,result.length-4);return result;
      };
      const ihdr=Buffer.from(png.subarray(16,29));ihdr[12]=1;
      const bomb=Buffer.concat([png.subarray(0,8),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.alloc(1024*1024))),chunk('IEND',Buffer.alloc(0))]);assert.throws(()=>decodeAsset(bomb,'image/png'));
      assert.throws(()=>assetPath('../private-secrets'));assert.throws(()=>assetPath('studio-assets/../../file.png'));
      const row=await db('uts_document_template_assets').where({id:assetId}).first();assert.deepEqual(await readFile(assetPath(row.storage_key)),png);
      assert.equal((await api(`assets/${assetId}`,'GET',undefined,employee)).status,404);
      const beforeFiles=await readdir(join(directory,'studio-assets'));assert.equal((await upload(Buffer.from('broken'),'image/png')).status,422);assert.deepEqual(await readdir(join(directory,'studio-assets')),beforeFiles);
    });
    await t.test('imports enforce registry, policy, plain JSON, ownership and manifest remapping',async()=>{
      for(const layout of [{...syntheticLayout(),schemaVersion:99},{...syntheticLayout(),unknown:true},{...syntheticLayout(),name:'<script>bad</script>'},image('missing-asset')])assert.equal((await api('imports','POST',{firmId:firmA,layout})).status,422);
      assert.equal((await api('imports','POST',{firmId:firmB,layout:image(assetId)})).status,422);
      const dc=syntheticLayout('delivery-challans');dc.body.push({id:'forbidden-finance',type:'field',binding:'totals.grandTotal',format:'money'});
      assert.equal((await api('imports','POST',{firmId:firmA,layout:dc})).status,422);
      assert.equal((await api('imports','POST',{firmId:firmA,ownerFirmId:firmB,layout:syntheticLayout()})).status,422);
      const deep:any={};let cursor=deep;for(let i=0;i<40;i++)cursor=cursor.next={};assert.equal((await api('imports','POST',deep)).status,422);
      assert.equal((await api('imports','POST',{firmId:firmA,layout:{...syntheticLayout(),name:'x'.repeat(300000)}})).status,422);
      const foreign=await upload(png,'image/png',firmB);assert.equal(foreign.status,201);
      const imported=await api('imports','POST',{firmId:firmB,layout:image(assetId),assetMap:{[assetId]:foreign.data.id}});assert.equal(imported.status,201);
      assert.deepEqual((await api(`templates/${imported.data.id}`)).data.layout,image(foreign.data.id));
      const proto=await fetch(base+'business/document-studio/imports',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:'{"__proto__":{"admin":true}}'});assert.equal(proto.status,422);
    });
    await t.test('draft refs, immutable staged versions, concurrent ordinals and publication gate',async()=>{
      assert.equal((await api(`templates/${templateId}/draft`,'PUT',{expectedRevision:2,layout:image(assetId)})).status,200);
      assert.equal((await api(`assets/${assetId}`,'DELETE')).status,409);
      const versions=await Promise.all([1,2].map(()=>service.stageVersion(actor,templateId,3,'Synthetic staging')));
      assert.deepEqual(versions.map(v=>v.ordinal).sort(),[1,2]);versionId=versions[0].id;
      const key='stage-studio-key-0001';const retries=await Promise.all([1,2].map(()=>service.stageVersion(actor,templateId,3,'Idempotent staging',key)));assert.deepEqual(retries[0],retries[1]);
      await assert.rejects(()=>service.stageVersion(actor,templateId,3,'Changed staging',key),{status:409});
      const beforeVersion=await db('uts_document_template_versions').where({id:versionId}).first();
      assert.equal(beforeVersion.validation_state,'pending');assert.equal(byteHash(beforeVersion.canonical_json),beforeVersion.sha256);
      assert.equal((await api(`templates/${templateId}/publish`,'POST',{expectedRevision:3,reason:'Publish'})).status,201);
      assert.equal((await api(`assignments/${firmA}/bills`,'PUT',{mode:'custom',expectedRevision:0,publishedVersionId:versionId,reason:'Activate pending candidate'})).status,422);
      assert.equal((await api(`templates/${templateId}/draft`,'PUT',{expectedRevision:3,layout:syntheticLayout()})).status,200);
      assert.deepEqual(await db('uts_document_template_versions').where({id:versionId}).first(),beforeVersion);
      assert.equal((await api(`assets/${assetId}`,'DELETE')).status,409,'published dependency retained after draft replacement');
      assert.equal((await api(`templates/${templateId}/draft-from-version`,'POST',{expectedRevision:4,publishedVersionId:versionId})).status,200);
      assert.deepEqual((await api(`templates/${templateId}`)).data.layout,image(assetId));
      assert.equal((await api(`templates?firmId=${firmA}`,'GET',undefined,employee)).data.total,1,'only the separately validated operational version becomes visible');
      const visible=(await api(`templates/${templateId}`,'GET',undefined,employee)).data;assert.equal(visible.layout,undefined);assert.equal(visible.draftRevision,undefined);assert.ok(visible.versions.every((v:any)=>v.validationState==='render-validated'));
    });
    await t.test('canonical export roundtrip and independent same/cross firm copies with remapped bytes',async()=>{
      const exported=await api(`templates/${templateId}/versions/${versionId}/export`);assert.equal(exported.status,200);
      const imported=await api('imports','POST',{firmId:firmA,...exported.data});assert.equal(imported.status,201);assert.notEqual(imported.data.id,templateId);
      assert.deepEqual((await api(`templates/${imported.data.id}`)).data.layout,exported.data.layout);
      const bad=structuredClone(exported.data);bad.assets[0].sha256='a'.repeat(64);assert.equal((await api('imports','POST',{firmId:firmA,...bad})).status,422);
      for(const destinationFirmId of [firmA,firmB]){
        const copied=await api(`templates/${templateId}/copy`,'POST',{destinationFirmId,name:'Copied layout'});assert.equal(copied.status,201);
        const detail=(await api(`templates/${copied.data.id}`)).data;const block=detail.layout.body.find((b:any)=>b.id==='asset-image');assert.notEqual(block.source.assetId,assetId);
        const copiedAsset=await db('uts_document_template_assets').where({id:block.source.assetId}).first();assert.equal(copiedAsset.owner_firm_id,destinationFirmId);assert.deepEqual(await readFile(assetPath(copiedAsset.storage_key)),png);assert.notEqual(copiedAsset.storage_key,(await db('uts_document_template_assets').where({id:assetId}).first()).storage_key);
      }
      await db('uts_firm_settings').insert({firm_id:firmA,data:JSON.stringify({templates:{'delivery-challans':{showPrice:true}}})});
      try{
        const dc=image(assetId,'delivery-challans');dc.body.push({id:'enabled-price',type:'field',binding:'totals.grandTotal',format:'money'});
        // Price policy does not authorize totals.
        assert.equal((await api('imports','POST',{firmId:firmA,layout:dc})).status,422);
        dc.body.pop();dc.body.push({id:'enabled-price',type:'field',binding:'items[].unitPrice',format:'money'});
        // Item fields still cannot appear in document context even when visible.
        assert.equal((await api('imports','POST',{firmId:firmA,layout:dc})).status,422);
        dc.body.pop();const table=dc.body.find(b=>b.type==='itemsTable');assert.ok(table&&table.type==='itemsTable');table.columns.push({binding:'items[].unitPrice',label:'Price',width:1,format:'money'});
        const allowed=await api('imports','POST',{firmId:firmA,layout:dc});assert.equal(allowed.status,201);
        const files=await readdir(join(directory,'studio-assets')),count=await db('uts_document_template_assets').count({n:'*'}).first();
        assert.equal((await api(`templates/${allowed.data.id}/copy`,'POST',{destinationFirmId:firmB,name:'Hidden finance destination'})).status,422);
        assert.deepEqual(await readdir(join(directory,'studio-assets')),files);assert.deepEqual(await db('uts_document_template_assets').count({n:'*'}).first(),count);
      }finally{await db('uts_firm_settings').where({firm_id:firmA}).delete();}
    });
    await t.test('assignment concurrency, owner/kind checks, archive restrictions and set locks',async()=>{
      const writes=await Promise.all([1,2].map(()=>api(`assignments/${firmA}/bills`,'PUT',{mode:'legacy',expectedRevision:0,reason:'Explicit legacy'})));
      assert.deepEqual(writes.map(w=>w.status).sort(),[200,409]);
      assert.equal((await api(`assignments/${firmB}/bills`,'PUT',{mode:'custom',expectedRevision:0,publishedVersionId:versionId,reason:'Foreign version'})).status,422);
      assert.equal((await api(`assignments/${firmA}/invoices`,'PUT',{mode:'custom',expectedRevision:0,publishedVersionId:versionId,reason:'Wrong kind'})).status,422);
      const raced=await Promise.all([api(`templates/${templateId}/archive`,'POST',{expectedMetadataRevision:1,reason:'Archive'}),api(`assignments/${firmA}/bills`,'PUT',{mode:'custom',expectedRevision:1,publishedVersionId:versionId,reason:'Concurrent activation'})]);
      assert.equal(raced[0].status,200);assert.equal(raced[1].status,422);
      assert.equal((await api(`templates/${templateId}/draft`,'PUT',{expectedRevision:5,layout:syntheticLayout()})).status,409);
      await assert.rejects(()=>service.stageVersion(actor,templateId,5,'Archived'),{status:409});
      // Simulate a future active assignment row to verify archive conflict without
      // bypassing the HTTP renderer gate or claiming a pending version is validated.
      const other=await service.create(actor,firmA,syntheticLayout('invoices'));const candidate=await service.stageVersion(actor,other.id,1,'Constraint fixture');
      await db('uts_document_template_assignments').insert({owner_firm_id:firmA,document_kind:'invoices',mode:'custom',version_id:candidate.id,revision:1,updated_by:actor.id,reason:'Synthetic integrity fixture'});
      await assert.rejects(()=>service.archive(actor,other.id,1,'Referenced'),{status:409});
      await db('uts_document_template_assignments').where({owner_firm_id:firmA,document_kind:'invoices'}).delete();
      await assert.rejects(()=>db('uts_document_template_assignments').insert({owner_firm_id:firmB,document_kind:'bills',mode:'custom',version_id:versionId,revision:1,updated_by:actor.id,reason:'Invalid owner FK'}));
    });
    await t.test('asset delete/reference race never leaves broken references or partial drafts',async()=>{
      for(let i=0;i<3;i++){
        const asset=(await upload()).data;const results=await Promise.all([api(`assets/${asset.id}`,'DELETE'),api('templates','POST',{firmId:firmA,layout:image(asset.id)})]);
        assert.ok((results[0].status===200&&results[1].status===422)||(results[0].status===409&&results[1].status===201),JSON.stringify(results.map(r=>r.status)));
        const refs=await db('uts_document_template_draft_asset_refs').where({asset_id:asset.id});const row=await db('uts_document_template_assets').where({id:asset.id}).first();if(refs.length){assert.ok(row);assert.deepEqual(await readFile(assetPath(row.storage_key)),png);}
      }
    });
    await t.test('retries reauthorize revoked users and firms',async()=>{
      const headers={'Idempotency-Key':'revoke-studio-key-0001'},body={firmId:firmA,layout:syntheticLayout()};assert.equal((await api('imports','POST',body,cookie,headers)).status,201);
      await db('uts_users').where({id:actor.id}).update({role:'employee'});
      assert.equal((await api('imports','POST',body,cookie,headers)).status,403);
      await assert.rejects(()=>service.create(actor,firmA,body.layout,'revoke-studio-key-0001'),{status:403});
      await db('uts_users').where({id:actor.id}).update({role:'super_admin'});
      assert.equal((await service.get(employeeActor,templateId)).layout,undefined,'validated metadata is readable without draft disclosure');
      await db('uts_user_firms').where({user_id:employeeActor.id}).delete();await assert.rejects(()=>service.get(employeeActor,templateId),{status:403});
    });
    await t.test('firm recycle/restore retains Studio ownership and permanent deletion fails clearly',async()=>{
      const created=await business('records/firms','POST',{name:'Disposable Studio owner'}),id=created.data.record.id;
      await service.create(actor,id,syntheticLayout());
      assert.equal((await business(`records/${id}`,'DELETE')).status,200);
      const deleted=await business(`records/${id}/permanent`,'DELETE');assert.equal(deleted.status,409);assert.match(deleted.data.error.message,/Studio/);
      assert.equal((await business(`records/${id}/restore`,'POST')).status,200);
      assert.equal((await api(`templates?firmId=${id}`)).data.total,1);
    });
    await t.test('encrypted v3 full backup/empty restore, immutable bytes and v2 compatibility',async()=>{
      const {createBackup,readBackup,restoreBackup}=await import('../src/services/backup.service.js');
      const backup=await createBackup(db),saved=await readBackup(backup.file);assert.equal(saved.format,'uts-full-backup-v4');assert.ok(saved.files.length>0);assert.ok(!(await readFile(backup.file,'utf8')).includes('Synthetic'));
      await connection.query(`CREATE DATABASE \`${restoreName}\` CHARACTER SET utf8mb4`);const restored=database.createDatabaseClient({...credentials,database:restoreName});
      try{
        const root=join(directory,'restored');await restoreBackup(restored,backup.file,root);
        for(const name of ['uts_document_templates','uts_document_template_versions','uts_document_template_assets','uts_document_template_assignments','uts_document_template_asset_refs','uts_document_template_draft_asset_refs','uts_document_template_requests'])assert.deepEqual(await restored(name).orderByRaw('1'),await db(name).orderByRaw('1'),name);
        for(const asset of await restored('uts_document_template_assets'))assert.equal(byteHash(await readFile(assetPath(asset.storage_key,root))),asset.sha256);
        await assert.rejects(()=>restoreBackup(restored,backup.file,root),/empty database/);
      }finally{await restored.destroy();await connection.query(`DROP DATABASE \`${restoreName}\``);}
      // A genuine encrypted v2 fixture, not a renamed v3 envelope.
      const old={format:'uts-full-backup-v2',createdAt:new Date().toISOString(),tables:[{name:'uts_old_fixture',schema:'CREATE TABLE uts_old_fixture (id INT PRIMARY KEY, value VARCHAR(80))',columns:{id:{type:'int'},value:{type:'varchar'}},rows:[{id:1,value:'Synthetic v2 fixture'}]}],files:[{name:`uploads/${'a'.repeat(48)}.pdf`,data:Buffer.from('%PDF-1.7 synthetic v2 file').toString('base64')}]};const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(process.env.APP_ENCRYPTION_KEY!,'hex'),iv);const bytes=Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(old)))),cipher.final()]);
      const oldFile=join(directory,'old-v2.enc');await writeFile(oldFile,JSON.stringify({format:'uts-encrypted-backup-v2',algorithm:'aes-256-gcm',iv:iv.toString('base64'),authTag:cipher.getAuthTag().toString('base64'),ciphertext:bytes.toString('base64')}));assert.equal((await readBackup(oldFile)).format,'uts-full-backup-v2');
      await connection.query(`CREATE DATABASE \`${restoreName}\` CHARACTER SET utf8mb4`);const oldTarget=database.createDatabaseClient({...credentials,database:restoreName});try{assert.equal((await restoreBackup(oldTarget,oldFile,join(directory,'old-restored'))).files,1);assert.deepEqual(await oldTarget('uts_old_fixture'),old.tables[0].rows);assert.equal((await readFile(join(directory,'old-restored',old.files[0].name))).toString(),'%PDF-1.7 synthetic v2 file');}finally{await oldTarget.destroy();await connection.query(`DROP DATABASE \`${restoreName}\``);}
    });
    await t.test('Studio operations do not modify existing commercial records, numbering or values',async()=>{
      assert.deepEqual(await Promise.all(preservationTables.filter(n=>n!=='uts_business_records'&&n!=='uts_record_versions').map(name=>db(name).select('*'))),before.filter((_,i)=>preservationTables[i]!=='uts_business_records'&&preservationTables[i]!=='uts_record_versions'));
      const records=await db('uts_business_records').whereIn('id',before[0].map(r=>r.id));assert.deepEqual(records,before[0]);
      assert.deepEqual(await db('uts_record_versions').whereIn('record_id',before[0].map(r=>r.id)),before[5]);
    });
  }finally{
    if(server)await new Promise<void>((r,j)=>server!.close(e=>e?j(e):r()));await database.closeDatabase();
    await connection.query(`DROP DATABASE IF EXISTS \`${restoreName}\``);await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await connection.end();await rm(directory,{recursive:true,force:true});
  }
});
