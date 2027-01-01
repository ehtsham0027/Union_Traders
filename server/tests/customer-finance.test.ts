import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

test('Phase 1 finance integration', async(t) => {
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
    const firm=(await request('records/firms',{name:'First firm'})).body.record;
    const secondFirm=(await request('records/firms',{name:'Second firm'})).body.record;
    let customer:any,advance:any,bill:any;
    const finance=async(actorCookie=cookie)=>{const r=await fetch(base+`business/customers/${customer.id}/finance?firmId=${firm.id}`,{headers:{Cookie:actorCookie}});assert.equal(r.status,200);return (await r.json()).finance;};
    const createBill=async(amount:string,owner=firm)=>{const r=await request('records/bills',{firm:owner.name,firmId:owner.id,customer:customer.name,customerId:customer.id,date:'2020-01-01',po:'',clientRequestId:randomUUID(),items:[{description:'Office work',quantity:'1',price:amount,tax:'0'}]});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.record;};
    const changeOpening=async(amount:string)=>{const f=await finance();const r=await request(`records/${customer.id}`,{openingBalance:amount,openingBalanceDate:'2019-01-01',openingVersion:f.openingVersion},'PATCH');assert.equal(r.status,200,JSON.stringify(r.body));};
    await t.test('1. positive opening +50,000',async()=>{const r=await request('records/customers',{name:'Finance Customer',openingBalance:'50000',openingBalanceDate:'2019-01-01'});assert.equal(r.status,201,JSON.stringify(r.body));customer=r.body.record;assert.equal((await finance()).accountBalance,'50000.00');});
    await t.test('2. negative opening -10,000',async()=>{await changeOpening('-10000');assert.equal((await finance()).accountBalance,'-10000.00');});
    await t.test('3. opening edit leaves advance intact',async()=>{const r=await request('advances',{customerId:customer.id,date:'2020-01-01',amount:'20000',remarks:'Cash or articles',clientRequestId:randomUUID()});assert.equal(r.status,201,JSON.stringify(r.body));advance=r.body.record;await changeOpening('50000');assert.equal((await finance()).accountBalance,'70000.00');assert.equal((await db('uts_advances').where({id:advance.id}).first()).amount,'20000.00');});
    await t.test('4. opening does not affect outstanding',async()=>{assert.equal((await finance()).outstandingBills,'0.00');});
    await t.test('5. advance effect +20,000',async()=>{assert.equal((await finance()).advances,'20000.00');assert.equal((await finance()).accountBalance,'70000.00');});
    await t.test('6. advance edit leaves effect 15,000',async()=>{const r=await request(`advances/${advance.id}`,{...advance,amount:'15000'},'PATCH');assert.equal(r.status,200,JSON.stringify(r.body));advance=r.body.record;assert.equal((await finance()).accountBalance,'65000.00');});
    await t.test('7. soft deletion reverses advance',async()=>{assert.equal((await request(`advances/${advance.id}`,{version:advance.version},'DELETE')).status,200);assert.equal((await finance()).accountBalance,'50000.00');assert.ok((await db('uts_advances').where({id:advance.id}).first()).deleted_at);});
    await t.test('8. bill 80,000 immediately outstanding',async()=>{bill=await createBill('80000');assert.equal(bill.status,'Issued');assert.equal((await finance()).outstandingBills,'80000.00');});
    await t.test('9. bill never changes account balance',async()=>{assert.equal((await finance()).accountBalance,'50000.00');});
    await t.test('10. three linked documents count once',async()=>{assert.equal((await db('uts_transaction_documents').where({transaction_id:bill.transactionId})).length,3);assert.equal((await finance()).outstandingBills,'80000.00');const list=await request('records?kind=bills',undefined,'GET');assert.equal(list.body.records[0].outstandingAmount,'80000.00');assert.equal(list.body.records[0].settlementStatus,'Outstanding');});
    await t.test('11. editing, deletion and restore recalculate outstanding',async()=>{const r=await request(`records/${bill.id}`,{...bill,items:[{description:'Office work',quantity:'1',price:'60000',tax:'0'}]},'PATCH');assert.equal(r.status,200,JSON.stringify(r.body));bill=r.body.record;assert.equal((await finance()).outstandingBills,'60000.00');assert.equal((await request(`records/${bill.id}`,undefined,'DELETE')).status,200);assert.equal((await finance()).outstandingBills,'0.00');assert.equal((await request(`records/${bill.id}/restore`)).status,200);assert.equal((await finance()).outstandingBills,'60000.00');});
    await t.test('12. backdated advances and decimal validation',async()=>{const r=await request('advances',{customerId:customer.id,date:'2001-01-01',amount:'0.01',clientRequestId:randomUUID()});assert.equal(r.status,201);advance=r.body.record;for(const amount of ['0','-1','0.001','NaN','1e3'])assert.equal((await request('advances',{customerId:customer.id,date:'2020-01-01',amount,clientRequestId:randomUUID()})).status,400);assert.equal((await request('advances',{customerId:customer.id,date:'2020-02-30',amount:'1',clientRequestId:randomUUID()})).status,400);});
    const userBody={name:'Finance Viewer',email:'viewer@example.test',password:'Test-password-123',role:'employee',active:true,firms:[],modules:{'customer-finance':['view']}};
    let viewerCookie='';
    await t.test('13. unauthorized module operations rejected',async()=>{assert.equal((await request('users',userBody)).status,201);const login=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:userBody.email,password:userBody.password})});assert.equal(login.status,200);viewerCookie=login.headers.get('set-cookie')!.split(';')[0];for(const path of ['advances','users','audit','records?kind=bills','settings/'+firm.id])assert.equal((await fetch(base+'business/'+path,{headers:{Cookie:viewerCookie}})).status,403,path);});
    await t.test('14. global totals with no unrelated access',async()=>{await createBill('25000',secondFirm);const f=await finance(viewerCookie);assert.equal(f.scope,'all-firms');assert.equal(f.outstandingBills,'85000.00');assert.equal(f.accountBalance,'50000.01');assert.equal('bills' in f,false);const workspace=await fetch(base+'business/workspace',{headers:{Cookie:viewerCookie}});assert.deepEqual((await workspace.json()).records,[]);});
    await t.test('15. existing PDF and canonical links',async()=>{const r=await request('transactions/'+bill.transactionId,undefined,'GET');assert.equal(r.status,200);assert.equal(r.body.documents.length,3);assert.equal(r.body.transaction.outstandingAmount,'60000.00');const pdf=await fetch(base+`business/documents/pdf?ids=${bill.id}&inline=true`,{headers:{Cookie:cookie}});assert.equal(pdf.status,200);assert.match(pdf.headers.get('content-type')||'',/application\/pdf/);assert.ok((await pdf.arrayBuffer()).byteLength>100);});
    await t.test('16. retry idempotency and concurrent updates',async()=>{const input={customerId:customer.id,date:'2020-01-01',amount:'100',remarks:'Idempotent',clientRequestId:randomUUID()};const results=await Promise.all([request('advances',input),request('advances',input)]);assert.equal(results[0].status,201);assert.equal(results[1].status,201);assert.equal(results[0].body.record.id,results[1].body.record.id);assert.equal((await finance()).advances,'100.01');assert.equal((await request('advances',{...input,amount:'200'})).status,409);const id=results[0].body.record.id;const edits=await Promise.all([request('advances/'+id,{...input,version:1,amount:'101'},'PATCH'),request('advances/'+id,{...input,version:1,amount:'102'},'PATCH')]);assert.deepEqual(edits.map(e=>e.status).sort(),[200,409]);const f=await finance();const opens=await Promise.all(['50001','50002'].map(amount=>request('records/'+customer.id,{openingBalance:amount,openingBalanceDate:'2019-01-01',openingVersion:f.openingVersion},'PATCH')));assert.deepEqual(opens.map(e=>e.status).sort(),[200,409]);});
    await t.test('17. audit survives edits/deletes; failure rolls back financial write',async()=>{const logs=await db('uts_audit_events');for(const event of ['advance.deleted','customer.opening_changed','transaction.updated'])assert.ok(logs.some(r=>r.event_type===event&&r.before_values&&r.after_values));const f=await finance(),count=(await db('uts_advances')).length;await db.raw("CREATE TRIGGER uts_finance_test_failure BEFORE INSERT ON uts_audit_events FOR EACH ROW BEGIN IF NEW.event_type = 'advance.created' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic audit failure'; END IF; END");try{assert.equal((await request('advances',{customerId:customer.id,date:'2020-01-01',amount:'999',clientRequestId:randomUUID()})).status,500);}finally{await db.raw('DROP TRIGGER uts_finance_test_failure');}assert.equal((await db('uts_advances')).length,count);assert.equal((await finance()).accountBalance,f.accountBalance);const {audit}=await import('../src/services/workflow-policy.service.js');await audit(db,null,'test.secrets','secret-fixture',{before:{password:'password-value',smtpPassword:'smtp-value',token:'token-value'},after:{amount:'1'}});assert.doesNotMatch(JSON.stringify(await db('uts_audit_events').where({entity_id:'secret-fixture'}).first()),/password-value|smtp-value|token-value/);});
    await t.test('independent create/edit/delete grants',async()=>{const user=await db('uts_users').where({email:userBody.email}).first();await db('uts_user_modules').insert({user_id:user.id,module:'advances',permissions:JSON.stringify(['view','create'])});const invoke=async(path:string,body:any,method:string)=>fetch(base+'business/'+path,{method,headers:{Cookie:viewerCookie,'Content-Type':'application/json'},body:JSON.stringify(body)});const created=await invoke('advances',{customerId:customer.id,date:'2020-01-01',amount:'10',clientRequestId:randomUUID()},'POST');assert.equal(created.status,201);const entry=(await created.json()).record;assert.equal((await invoke('advances/'+entry.id,{...entry,amount:'11'},'PATCH')).status,403);assert.equal((await invoke('advances/'+entry.id,{version:1},'DELETE')).status,403);});
    await t.test('global finance grants do not reveal unauthorized bill details',async()=>{
      const user=await db('uts_users').where({email:userBody.email}).first();
      const get=async(path:string)=>fetch(base+'business/'+path,{headers:{Cookie:viewerCookie}});
      assert.equal((await get(`customer-finance/${customer.id}/bills`)).status,403);
      await db('uts_user_modules').insert({user_id:user.id,module:'transactions',permissions:JSON.stringify(['view'])});
      await db('uts_user_firms').insert({user_id:user.id,firm_id:firm.id,permissions:JSON.stringify(['read'])});
      const result=await get(`customer-finance/${customer.id}/bills`);assert.equal(result.status,200);
      const visible=(await result.json()).bills;assert.equal(visible.length,1);assert.equal(visible[0].outstandingAmount,'60000.00');
      assert.equal((await finance(viewerCookie)).outstandingBills,'85000.00');
    });
    await t.test('advance balance summary reuses CAB, excludes bill debt and protects finance access',async()=>{
      const summary=await request('advances/balances',undefined,'GET');assert.equal(summary.status,200);
      assert.equal(summary.body.scope,'all-firms');assert.equal(summary.body.currency,'PKR');
      const entry=summary.body.records.find((r:any)=>r.id===customer.id);
      assert.deepEqual(Object.keys(entry).sort(),['id','customer','accountBalance'].sort());
      assert.equal(entry.accountBalance,(await finance()).accountBalance);
      assert.notEqual(entry.accountBalance,(await finance()).outstandingBills);
      const user=await db('uts_users').where({email:userBody.email}).first();
      const grants=await db('uts_user_modules').where({user_id:user.id});
      try{
        await db('uts_user_modules').where({user_id:user.id,module:'advances'}).delete();
        const invoke=()=>fetch(base+'business/advances/balances',{headers:{Cookie:viewerCookie}});
        assert.equal((await invoke()).status,403,'Finance alone does not grant Advances access');
        await db('uts_user_modules').insert({user_id:user.id,module:'advances',permissions:JSON.stringify(['view'])});
        await db('uts_user_modules').where({user_id:user.id,module:'customer-finance'}).delete();
        assert.equal((await invoke()).status,403,'Advances alone must not expose opening/receipt-derived balances');
        await db('uts_user_modules').insert({user_id:user.id,module:'customer-finance',permissions:JSON.stringify(['view'])});
        const allowed=await invoke();assert.equal(allowed.status,200);
        assert.deepEqual((await allowed.json()).records,summary.body.records,'Authorized global summaries need no firm, transaction or payment detail grants');
      }finally{await db('uts_user_modules').where({user_id:user.id}).delete();await db('uts_user_modules').insert(grants);}
    });
    await t.test('directory edit grants retain firm boundaries',async()=>{
      const user=await db('uts_users').where({email:userBody.email}).first();
      await db('uts_user_modules').insert({user_id:user.id,module:'customers',permissions:JSON.stringify(['view','edit','delete'])});
      const foreign=(await request('records/customers',{name:'Foreign directory customer',firmIds:[secondFirm.id]})).body.record;
      const patch=await fetch(base+'business/records/'+foreign.id,{method:'PATCH',headers:{Cookie:viewerCookie,'Content-Type':'application/json'},body:JSON.stringify({name:'Unauthorized rename'})});assert.equal(patch.status,403);
      const remove=await fetch(base+'business/records/'+foreign.id,{method:'DELETE',headers:{Cookie:viewerCookie}});assert.equal(remove.status,403);
      assert.equal(JSON.parse((await db('uts_business_records').where({id:foreign.id}).first()).data).name,'Foreign directory customer');
    });
  } finally {
    if(server)await new Promise<void>((done,reject)=>server!.close(e=>e?reject(e):done()));
    await closeDatabase?.();await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await admin.end();
    await new Promise<void>(done=>mock.close(()=>done()));await rm(directory,{recursive:true,force:true});
  }
});
