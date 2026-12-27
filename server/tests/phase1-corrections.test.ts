import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

test('Phase 1 corrections: adversarial authorization, openings and audit', async(t) => {
  const directory = await mkdtemp(join(tmpdir(), 'uts-temporary-po-'));
  const databaseName = `uts_temporary_po_${randomBytes(6).toString('hex')}`;
  const mock = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ document: { type: 'purchase_order', metadata: { po_number: 'PO-TEST', po_date: '2026-12-25' }, rows: [{ item: 'Steel Bolt', quantity: '2', price: '100', tax: '0' }] } }));
  });
  await new Promise<void>(done => mock.listen(0, '127.0.0.1', done));
  const address = mock.address(); assert.ok(address && typeof address !== 'string');
  Object.assign(process.env, { NODE_ENV: 'test', PRIVATE_DATA_DIR: directory, PUBLIC_WEB_ROOT: '', APP_ENCRYPTION_KEY: randomBytes(32).toString('hex'), INSTALLATION_SECRET: randomBytes(32).toString('hex'), OCR_MODE: 'external', OCR_URL: `http://127.0.0.1:${address.port}`, OCR_API_TOKEN: randomBytes(32).toString('hex') });
  const credentials = { host: process.env.AUTH_TEST_MYSQL_HOST || 'localhost', port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306), user: process.env.AUTH_TEST_MYSQL_USER || 'root', password: process.env.AUTH_TEST_MYSQL_PASSWORD || '', database: databaseName };
  const admin = await mysql.createConnection({ ...credentials, database: undefined });
  let server: import('node:http').Server | undefined;
  let closeDatabase: (() => Promise<void>) | undefined;
  try {
    await admin.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
    const database = await import('../src/database/knex.js'); closeDatabase = database.closeDatabase;
    await (await import('../src/services/installation.service.js')).installApplication(credentials);
    const { app } = await import('../src/app.js');
    server = app.listen(0, '127.0.0.1'); await new Promise<void>(done => server!.once('listening', done));
    const httpAddress = server.address(); assert.ok(httpAddress && typeof httpAddress !== 'string');
    const base = `http://127.0.0.1:${httpAddress.port}/api/v1/`;
    const setup = await fetch(base + 'auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Installation-Key': process.env.INSTALLATION_SECRET! }, body: JSON.stringify({ name: 'Test Admin', email: 'admin@example.test', password: 'Test-password-123' }) });
    assert.equal(setup.status, 201); const cookie = setup.headers.get('set-cookie')!.split(';')[0];
    const request = async (path: string, body?: unknown, method = 'POST') => {
      const response = await fetch(base + 'business/' + path, { method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    };
    const db = await database.getDatabase();

    const firm=(await request('records/firms',{name:'Closure Firm A'})).body.record;
    const second=(await request('records/firms',{name:'Closure Firm B'})).body.record;
    const customer=(await request('records/customers',{name:'Closure Customer',openingBalance:'50000',openingBalanceDate:'2020-01-01'})).body.record;
    const payload={firmId:firm.id,firm:firm.name,customerId:customer.id,customer:customer.name,date:'2020-01-01',po:'',items:[{description:'Closure work',quantity:'1',price:'80000',tax:'0'}]};
    const saved=await request('records/bills',{...payload,clientRequestId:randomUUID()});assert.equal(saved.status,201,JSON.stringify(saved.body));const bill=saved.body.record;
    const employee=async(name:string,modules:Record<string,string[]>,firmId=firm.id,permissions=['read','print','export'])=>{
      const email=name+'@example.test';const r=await request('users',{name,email,password:'Closure-password-123',role:'employee',active:true,modules,firms:[{firmId,permissions}]});assert.equal(r.status,201,JSON.stringify(r.body));
      const login=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'Closure-password-123'})});assert.equal(login.status,200);return login.headers.get('set-cookie')!.split(';')[0];
    };
    const invoke=async(session:string,path:string,body?:unknown,method='GET')=>{
      const response=await fetch(base+'business/'+path,{method,headers:{Cookie:session,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const type=response.headers.get('content-type')||'';return {status:response.status,body:type.includes('json')?await response.json():null,type,bytes:type.includes('pdf')?(await response.arrayBuffer()).byteLength:0};
    };
    const finance=async()=> (await request(`customers/${customer.id}/finance`,undefined,'GET')).body.finance;
    await t.test('FIXED: Studio PDF honors denied Transactions View',async()=>{
      const session=await employee('studio-only',{'document-studio':['view']});
      assert.equal((await invoke(session,`documents/pdf?ids=${bill.id}&inline=true`)).status,403);
      const alternate=await invoke(session,`document-studio/documents/${bill.id}/pdf?inline=true`);assert.equal(alternate.status,403);
      assert.equal((await invoke(session,`document-studio/documents/${bill.id}/print-history`)).status,403);
    });
    await t.test('FIXED: quotation-only list excludes canonical bill details',async()=>{
      const quote=await request('records/quotations',{...payload,items:[{description:'Quoted work',quantity:'1',price:'1200',tax:'0'}],clientRequestId:randomUUID()});assert.equal(quote.status,201);
      const converted=await request(`quotations/${quote.body.record.id}/convert`,{clientRequestId:randomUUID()});assert.equal(converted.status,201,JSON.stringify(converted.body));
      const updated=await request(`records/${converted.body.record.id}`,{...converted.body.record,items:[{description:'Changed after quote',quantity:'1',price:'777',tax:'0'}]},'PATCH');assert.equal(updated.status,200);
      const session=await employee('quote-only',{quotations:['view']});
      assert.equal((await invoke(session,`records/${converted.body.record.id}`)).status,403);
      const result=await invoke(session,'records?kind=quotations');assert.equal(result.status,200);const row=result.body.records.find((r:any)=>r.id===quote.body.record.id);
      assert.ok(row.documents.every((d:any)=>d.kind==='quotations'));assert.ok(!JSON.stringify(row.documents).includes('Changed after quote'));
    });
    await t.test('FIXED: workspace and transaction detail honor denied Recycle Bin View',async()=>{
      assert.equal((await request(`records/${bill.id}`,undefined,'DELETE')).status,200);
      const session=await employee('transaction-only',{transactions:['view']});
      assert.equal((await invoke(session,'records?kind=bills&deleted=true')).status,403);
      const result=await invoke(session,'workspace');assert.equal(result.status,200);assert.ok(!result.body.records.some((r:any)=>r.id===bill.id));
      const detail=await invoke(session,`transactions/${bill.transactionId}`);assert.equal(detail.status,403);
      assert.equal((await invoke(session,`records/${bill.id}/versions`)).status,403);
      await request(`records/${bill.id}/restore`);
    });
    await t.test('FIXED: editor source endpoint honors denied Purchase Orders View',async()=>{
      const upload=await fetch(base+'business/editor/upload',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/pdf','X-File-Name':'closure.pdf','X-Firm-Id':firm.id},body:'%PDF-1.7\nClosure source'});assert.equal(upload.status,200);const source=await upload.json();
      assert.equal((await request(`purchase-orders/${source.id}/retry`)).status,200);
      const retained=await request('records/quotations',{...payload,po:'PO-TEST',sourceExtractionId:source.id,clientRequestId:randomUUID()});assert.equal(retained.status,201,JSON.stringify(retained.body));
      const session=await employee('source-reader',{transactions:['view']});
      assert.equal((await invoke(session,`purchase-orders/${source.id}/file?inline=true`)).status,403);
      const result=await invoke(session,`editor/sources/${source.id}`);assert.equal(result.status,403);
    });
    await t.test('FIXED: directory mutations enforce per-firm edit/delete/restore denial',async()=>{
      const empty=(await request('records/firms',{name:'Read only assigned firm'})).body.record;
      const session=await employee('firm-editor',{firms:['view','edit','delete'],'recycle-bin':['view','delete']},empty.id,['read']);
      assert.equal((await invoke(session,`records/${empty.id}`,{name:'Changed with read-only firm grant'},'PATCH')).status,403);
      assert.equal((await invoke(session,`records/${empty.id}`,undefined,'DELETE')).status,403);
      assert.equal((await invoke(session,`records/${empty.id}/restore`,{},'POST')).status,403);
    });
    await t.test('FIXED: date-only opening PATCH preserves a positive balance',async()=>{
      const before=await finance();assert.equal(before.openingBalance,'50000.00');
      const result=await request(`records/${customer.id}`,{openingBalanceDate:'2021-01-01',openingVersion:before.openingVersion},'PATCH');assert.equal(result.status,200);assert.equal((await finance()).openingBalance,'50000.00');
      await request(`records/${customer.id}`,{openingBalance:'50000',openingBalanceDate:'2020-01-01',openingVersion:(await finance()).openingVersion},'PATCH');
    });
    await t.test('FIXED: create-only customer endpoint cannot edit an existing opening',async()=>{
      const session=await employee('create-only',{customers:['view','create'],'customer-finance':['view','edit']},firm.id,['read']);
      const input={name:customer.name,openingBalance:'123',openingBalanceDate:'2020-01-01',openingVersion:(await finance()).openingVersion};
      assert.equal((await invoke(session,`records/${customer.id}`,input,'PATCH')).status,403);
      const result=await invoke(session,'records/customers',input,'POST');assert.equal(result.status,403);assert.equal((await finance()).openingBalance,'50000.00');
    });
    await t.test('FIXED: automatic master association/price has before/after audit',async()=>{
      const item=bill.items[0].itemId;const count=(await db('uts_audit_events').max({id:'id'}).first())!.id;
      const result=await request('records/bills',{...payload,firmId:second.id,firm:second.name,items:[{description:'Closure work',itemId:item,quantity:'1',price:'100',tax:'0'}],clientRequestId:randomUUID()});assert.equal(result.status,201,JSON.stringify(result.body));
      const data=JSON.parse((await db('uts_business_records').where({id:item}).first()).data);assert.equal(data.prices[second.id],100);
      const events=await db('uts_audit_events').where('id','>',count).where({entity_id:item});assert.ok(events.length>0);assert.ok(events.every(e=>e.before_values!=null&&e.after_values!=null));
    });
    await t.test('FIXED: numbering audit retains prior sequence settings',async()=>{
      const initial=(await request(`settings/${firm.id}`,undefined,'GET')).body.settings;await request(`settings/${firm.id}`,initial,'PUT');
      const changed={...initial,numbering:initial.numbering.map((n:any)=>({...n,prefix:'CLOSURE-'+n.prefix}))};assert.equal((await request(`settings/${firm.id}`,changed,'PUT')).status,200);
      const event=await db('uts_audit_events').where({event_type:'settings.updated',entity_id:firm.id}).orderBy('id','desc').first();assert.ok(JSON.parse(event.before_values).numbering.length>0);assert.ok(JSON.parse(event.after_values).numbering.length>0);
    });
    await t.test('FIXED: summary and preferences honor denied Dashboard/Settings views',async()=>{
      const session=await employee('context-reader',{transactions:['view']},firm.id,['read']);
      assert.equal((await invoke(session,`settings/${firm.id}`)).status,403);
      const summary=await invoke(session,'workspace?summary=true');assert.equal(summary.status,403);const context=await invoke(session,'workspace?context=true');assert.equal(context.status,200);assert.equal(context.body.preferences[firm.id].templates,undefined);
    });

    await t.test('FIXED: Audit View excludes unauthorized firm snapshots',async()=>{
      const session=await employee('firm-a-auditor',{audit:['view'],transactions:['view']},firm.id,['read']);
      const foreign=await db('uts_transactions').where({firm_id:second.id}).first();assert.ok(foreign);
      assert.equal((await invoke(session,`records/${JSON.parse(foreign.data).billId}`)).status,403);
      const result=await invoke(session,'audit');assert.equal(result.status,200);
      assert.ok(!result.body.events.some((e:any)=>JSON.parse(e.after_values||'null')?.firmId===second.id));assert.ok(result.body.events.some((e:any)=>e.event_type==='transaction.created'));
    });

    await t.test('D2: every Studio PDF/revision/history/materialize alias denies the source module',async()=>{
      const session=await employee('studio-alias-denied',{'document-studio':['view','create']});
      for(const path of [`document-studio/documents/${bill.id}/pdf`,`document-studio/documents/${bill.id}/print-revisions/1/pdf`,`document-studio/documents/${bill.id}/print-history`,`document-studio/documents/${bill.id}/print-revisions`])assert.equal((await invoke(session,path)).status,403,path);
      assert.equal((await invoke(session,`document-studio/documents/${bill.id}/materialize`,{selection:'latest',purpose:'print',retry:false},'POST')).status,403);
      const authorized=await employee('studio-authorized',{'document-studio':['view'],transactions:['view']});
      assert.equal((await invoke(authorized,`document-studio/documents/${bill.id}/print-history`)).status,200);
    });
    await t.test('D4: firm actions permit intended mutation and restoration when explicitly granted',async()=>{
      const target=(await request('records/firms',{name:'Action boundary firm'})).body.record;
      const session=await employee('firm-action-authorized',{firms:['view','edit','delete'],'recycle-bin':['view','delete']},target.id,['read','edit','delete','restore']);
      assert.equal((await invoke(session,`records/${target.id}`,{name:'Authorized rename'},'PATCH')).status,200);
      assert.equal((await invoke(session,`records/${target.id}`,undefined,'DELETE')).status,200);
      assert.equal((await invoke(session,`records/${target.id}/restore`,{},'POST')).status,200);
    });

    await t.test('D4: product prices and association changes cannot escape firm edit scope',async()=>{
      const item=(await request('records/products',{name:'Scoped price product',firmIds:[firm.id],prices:{[firm.id]:10}})).body.record;
      const session=await employee('scoped-product-editor',{products:['view','create','edit','delete'],'recycle-bin':['view','delete']},firm.id,['read','create','edit','delete','restore']);
      assert.equal((await invoke(session,`records/${item.id}`,{prices:{[firm.id]:11}},'PATCH')).status,200);
      assert.equal((await invoke(session,`records/${item.id}`,{prices:{[firm.id]:11,[second.id]:99}},'PATCH')).status,403);
      assert.equal((await invoke(session,`records/${item.id}`,{firmIds:[firm.id,second.id]},'PATCH')).status,403);
      const stored=JSON.parse((await db('uts_business_records').where({id:item.id}).first()).data);assert.deepEqual(stored.firmIds,[firm.id]);assert.equal(stored.prices[second.id],undefined);
    });
    await t.test('D5: amount-only patch preserves date and stale versions cannot overwrite it',async()=>{
      const before=await finance();
      assert.equal((await request(`records/${customer.id}`,{openingBalance:'-123.45',openingVersion:before.openingVersion},'PATCH')).status,200);
      const after=await finance();assert.equal(after.openingBalance,'-123.45');assert.equal(after.openingBalanceDate,before.openingBalanceDate);
      assert.equal((await request(`records/${customer.id}`,{openingBalanceDate:'2022-01-01',openingVersion:before.openingVersion},'PATCH')).status,409);
    });
    await t.test('D11: safe editor defaults and custom fields work without Settings/Studio permissions',async()=>{
      const session=await employee('least-privilege-biller',{transactions:['view','create'],customers:['view'],products:['view']},firm.id,['read','create','print']);
      assert.equal((await invoke(session,`settings/${firm.id}`)).status,403);
      const result=await invoke(session,`editor/defaults/${firm.id}?kind=bills`);assert.equal(result.status,200);
      assert.deepEqual(Object.keys(result.body.settings).sort(),['currency','decimalPlaces','defaultTaxRate','numbering','timezone']);
      assert.ok(result.body.settings.numbering.every((r:any)=>Object.keys(r).sort().join(',')==='kind,nextNumber'));
      assert.equal((await invoke(session,`editor/defaults/${second.id}?kind=bills`)).status,403);
      assert.equal((await invoke(session,`editor/defaults/${firm.id}?kind=quotations`)).status,403);
      assert.equal((await invoke(session,`editor/custom-fields?firmId=${firm.id}&documentKind=bills`)).status,200);
      assert.equal((await invoke(session,'records/bills',{...payload,clientRequestId:randomUUID()},'POST')).status,201);
    });
    await t.test('canonical requests require IDs; replays and concurrent versions have exactly one effect',async()=>{
      assert.equal((await request('records/bills',payload)).status,400);
      const input={...payload,clientRequestId:randomUUID()};
      const count=Number((await db('uts_transactions').count({n:'*'}).first())!.n);
      const retries=await Promise.all([request('records/bills',input),request('records/bills',input)]);
      assert.deepEqual(retries.map(r=>r.status),[201,201]);assert.equal(retries[0].body.record.id,retries[1].body.record.id);
      assert.equal(Number((await db('uts_transactions').count({n:'*'}).first())!.n),count+1);
      assert.equal((await request('records/bills',{...input,remarks:'conflicting replay'})).status,409);
      const saved=retries[0].body.record;
      assert.equal((await request(`records/${saved.id}`,{remarks:'missing version'},'PATCH')).status,409);
      const edits=await Promise.all(['first','second'].map(remarks=>request(`records/${saved.id}`,{version:saved.version,remarks},'PATCH')));
      assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
      const canonical=await db('uts_transactions').where({id:saved.transactionId}).first();assert.equal(canonical.version,2);
      const docs=await db('uts_business_records').whereIn('id',[saved.id,saved.invoiceId,saved.deliveryChallanId]);assert.ok(docs.every(r=>JSON.parse(r.data).version===2));
      const quote=(await request('records/quotations',{...payload,clientRequestId:randomUUID()})).body.record;
      assert.equal((await request(`quotations/${quote.id}/convert`,{})).status,400);
      const conversion={clientRequestId:randomUUID()};const converted=await request(`quotations/${quote.id}/convert`,conversion);assert.equal(converted.status,201);
      assert.equal((await request(`quotations/${quote.id}/convert`,conversion)).body.record.id,converted.body.record.id);
      assert.equal((await request(`quotations/${quote.id}/convert`,{...conversion,remarks:'changed'})).status,409);
    });
    await t.test('audit records persisted permission defaults and effective Super Admin demotion',async()=>{
      await request('users',{name:'Default employee',email:'defaults@example.test',password:'Correction-password-123',role:'employee',active:true,firms:[{firmId:firm.id,permissions:['read']}]});
      const user=await db('uts_users').where({email:'defaults@example.test'}).first();
      let event=await db('uts_audit_events').where({event_type:'user.created',entity_id:String(user.id)}).first();
      const after=JSON.parse(event.after_values);assert.ok(after.modules.transactions.includes('view'));assert.equal(after.modules.audit,undefined);
      const adminBody={name:'Second administrator',email:'second-admin@example.test',role:'super_admin',active:true,firms:[]};
      assert.equal((await request('users',{...adminBody,password:'Correction-password-123'})).status,201);
      const promoted=await db('uts_users').where({email:adminBody.email}).first();
      assert.equal((await request(`users/${promoted.id}`,{...adminBody,role:'employee'},'PUT')).status,200);
      event=await db('uts_audit_events').where({event_type:'user.updated',entity_id:String(promoted.id)}).orderBy('id','desc').first();
      assert.ok(JSON.parse(event.before_values).modules.audit.includes('view'));assert.deepEqual(JSON.parse(event.after_values).modules,{});
    });
    await t.test('advance deletion audit matches the actual tombstone and survives operational deletion',async()=>{
      const entry=(await request('advances',{customerId:customer.id,date:'2000-01-01',amount:'10.25',clientRequestId:randomUUID()})).body.record;
      assert.equal((await request(`advances/${entry.id}`,{version:entry.version},'DELETE')).status,200);
      const stored=await db('uts_advances').where({id:entry.id}).first();const event=await db('uts_audit_events').where({event_type:'advance.deleted',entity_id:entry.id}).first();
      const after=JSON.parse(event.after_values);assert.ok(after.deleted_at);assert.equal(after.version,stored.version);assert.equal(after.amount,stored.amount);
    });
    await t.test('Studio mutations retain complete business state and roll back on audit failure',async()=>{
      const {DocumentStudioLibrary}=await import('../src/services/document-studio-library.service.js');
      const {syntheticLayout}=await import('../src/shared/document-studio/index.js');
      const library=new DocumentStudioLibrary(db),actor=await db('uts_users').where({email:'admin@example.test'}).first();
      const layout=syntheticLayout('bills');const draft=await library.create(actor,firm.id,layout);
      const staged=await library.stageVersion(actor,draft.id,1,'Audit test');
      const changed={...layout,name:'Changed draft'};await library.save(actor,draft.id,1,changed);
      await library.fromVersion(actor,draft.id,staged.id,2);await library.upgrade(actor,draft.id,3,undefined,2);
      const copy=await library.copy(actor,draft.id,second.id,'Audit copy');await library.archive(actor,copy.id,1,'Audit archive');
      const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
      const asset=await library.upload(actor,firm.id,'image',png,'image/png');await library.removeAsset(actor,asset.id);
      for(const type of ['studio.version_staged','studio.draft_from_version','studio.v2_draft_upgraded','studio.template_copied','studio.asset_created']){
        const event=await db('uts_audit_events').where({event_type:type}).orderBy('id','desc').first();assert.ok(event?.after_values,type);
        if(type==='studio.draft_from_version')assert.ok(event.before_values);
      }
      const before=await db('uts_document_templates').where({id:draft.id}).first();
      await db.raw("CREATE TRIGGER uts_correction_audit_failure BEFORE INSERT ON uts_audit_events FOR EACH ROW BEGIN IF NEW.event_type = 'studio.draft_updated' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic audit failure'; END IF; END");
      try{await assert.rejects(library.save(actor,draft.id,3,{...layout,name:'Must roll back'}));}finally{await db.raw('DROP TRIGGER uts_correction_audit_failure');}
      assert.equal((await db('uts_document_templates').where({id:draft.id}).first()).draft_json,before.draft_json);
    });

    await t.test('audit visibility denies other modules, mixed firms and unknown-scope history',async()=>{
      const {audit}=await import('../src/services/workflow-policy.service.js');
      const actor=await db('uts_users').where({email:'admin@example.test'}).first();
      await audit(db,actor,'transaction.scope_probe','scope-allowed',{module:'transactions',firmId:firm.id,before:null,after:{amount:'1.00'}});
      await audit(db,actor,'transaction.scope_probe','scope-denied',{module:'transactions',firmId:second.id,before:null,after:{amount:'2.00'}});
      await audit(db,actor,'master.scope_probe','scope-mixed',{module:'products',firmId:firm.id,before:{firmIds:[firm.id,second.id]},after:{prices:{[firm.id]:1,[second.id]:2}}});
      await audit(db,actor,'legacy.scope_probe','scope-unknown',{module:'transactions',before:null,after:{amount:'3.00'}});
      const session=await employee('audit-module-denied',{audit:['view'],products:['view']},firm.id,['read']);
      const result=await invoke(session,'audit');assert.equal(result.status,200);
      assert.ok(!result.body.events.some((e:any)=>e.entity_id.startsWith('scope-')));
      const authorized=await employee('audit-scope-positive',{audit:['view'],transactions:['view']},firm.id,['read']);
      const events=(await invoke(authorized,'audit')).body.events;assert.ok(events.some((e:any)=>e.entity_id==='scope-allowed'));
      assert.ok(!events.some((e:any)=>['scope-denied','scope-mixed','scope-unknown'].includes(e.entity_id)));
    });
    await t.test('retained PO review and permanent purge preserve audited state',async()=>{
      const id=randomUUID(),po='PO-'+randomUUID().slice(0,8),pdf='%PDF-1.7\nRetained authorization fixture';
      const sourceData={firmId:firm.id,firm:firm.name,sourceExtractionId:id,number:po,status:'Needs review'};
      await db('uts_business_records').insert({id:po,kind:'purchase-orders',data:JSON.stringify(sourceData)});
      const owner=await db('uts_users').where({email:'admin@example.test'}).first();
      await db('uts_ocr_extractions').insert({id,po_record_id:po,firm_id:firm.id,file_name:'review.pdf',checksum:createHash('sha256').update(pdf).digest('hex'),state:'Review Required',result:'{}',created_by:owner.id});
      const review={firm:firm.name,customer:customer.name,po,date:'2020-01-01',items:[]};
      assert.equal((await request(`purchase-orders/${id}/review`,review,'PATCH')).status,200);
      const secondReview={...review,customer:'Corrected review customer'};assert.equal((await request(`purchase-orders/${id}/review`,secondReview,'PATCH')).status,200);
      const event=await db('uts_audit_events').where({event_type:'ocr.review_saved',entity_id:id}).orderBy('id','desc').first();assert.deepEqual(JSON.parse(event.before_values),review);assert.deepEqual(JSON.parse(event.after_values),secondReview);

      await db('uts_upload_identities').insert({checksum:createHash('sha256').update(pdf).digest('hex'),extraction_id:id});
      const denied=await employee('duplicate-source-denied',{transactions:['view','create']},firm.id,['read','create','ocr']);
      const duplicate=await fetch(base+'business/editor/upload',{method:'POST',headers:{Cookie:denied,'Content-Type':'application/pdf','X-File-Name':'review.pdf','X-Firm-Id':firm.id},body:pdf});assert.equal(duplicate.status,403,'Duplicate upload cannot disclose retained OCR through the editor');
      const viewer=await employee('retained-source-viewer',{transactions:['view'],'purchase-orders':['view']},firm.id,['read']);
      assert.equal((await invoke(viewer,`editor/sources/${id}`)).status,200);
      assert.equal((await request(`records/${po}`,undefined,'DELETE')).status,200);
      assert.equal((await invoke(viewer,`editor/sources/${id}`)).status,403,'Deleted source needs Recycle View');
      const sources=await invoke(viewer,'purchase-orders/extractions');assert.equal(sources.status,200);assert.ok(!sources.body.extractions.some((r:any)=>r.id===id));
      const disposable=(await request('records/products',{name:'Disposable audit product',firmIds:[firm.id],prices:{[firm.id]:7}})).body.record;
      assert.equal((await request(`records/${disposable.id}`,undefined,'DELETE')).status,200);
      assert.equal((await request(`records/${disposable.id}/permanent`,undefined,'DELETE')).status,200);
      assert.equal(await db('uts_business_records').where({id:disposable.id}).first(),undefined);
      const purged=await db('uts_audit_events').where({event_type:'record.permanently_deleted',entity_id:disposable.id}).first();
      assert.equal(JSON.parse(purged.before_values).records[0].data.name,'Disposable audit product');assert.deepEqual(JSON.parse(purged.after_values).purgedIds,[disposable.id]);
    });
  } finally {
    if(server)await new Promise<void>((done,reject)=>server!.close(e=>e?reject(e):done()));
    await closeDatabase?.();await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await admin.end();
    await new Promise<void>(done=>mock.close(()=>done()));await rm(directory,{recursive:true,force:true});
  }
});
