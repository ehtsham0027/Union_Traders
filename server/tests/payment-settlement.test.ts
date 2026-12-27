import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

test('Phase 2 payment and reconciliation integration', async(t) => {
  const directory = await mkdtemp(join(tmpdir(), 'uts-phase2-'));
  const databaseName = `uts_phase2_${randomBytes(6).toString('hex')}`;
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

    const buyer=async()=>{const r=await request('records/customers',{name:'Buyer '+randomUUID(),openingBalance:'100000',openingBalanceDate:'2019-01-01'});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.record;};
    const bill=async(c:any,value='80000',owner=firm,date='2020-01-01')=>{const r=await request('records/bills',{firm:owner.name,firmId:owner.id,customer:c.name,customerId:c.id,date,po:'',clientRequestId:randomUUID(),items:[{description:'Work',quantity:'1',price:value,tax:'0'}]});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.record;};
    const finance=async(c:any)=>{const r=await request(`customers/${c.id}/finance`,undefined,'GET');assert.equal(r.status,200,JSON.stringify(r.body));return r.body.finance;};
    const pay=async(c:any,bills:any[]=[],amount='0',deductions:any[]=[],extra:any={})=>request('payments',{customerId:c.id,date:'2000-01-01',method:'Cash',amount,selectedBills:bills.map(b=>b.transactionId),deductions,clientRequestId:randomUUID(),...extra});
    const saved=async(r:any)=>{assert.ok(r.status===201||r.status===200,JSON.stringify(r.body));return r.body.record;};
    const deduct=(amount:string,category='Tax')=>({category,amount,remarks:'Withheld'});
    const detail=async(b:any)=>(await request('transactions/'+b.transactionId,undefined,'GET')).body.transaction;
    const editBill=async(b:any,amount:string)=>{const r=await request('records/'+b.id,{...b,items:[{description:'Work changed',quantity:'1',price:amount,tax:'0'}]},'PATCH');assert.equal(r.status,200,JSON.stringify(r.body));return r.body.record;};
    await t.test('1. CAB 30000 and OBB zero; canonical documents counted once',async()=>{const c=await buyer(),b=await bill(c);const p=await saved(await pay(c,[b],'70000',[deduct('10000')]));const f=await finance(c);assert.equal(f.accountBalance,'30000.00');assert.equal(f.outstandingBills,'0.00');assert.equal(p.unallocatedCash,'0.00');assert.equal((await detail(b)).settlementStatus,'Fully Settled');assert.equal((await db('uts_transaction_documents').where({transaction_id:b.transactionId})).length,3);});
    await t.test('2. unselected cash reduces CAB alone, including no Transactions grant',async()=>{const c=await buyer();await bill(c);const p=await saved(await pay(c,[],'5000'));assert.equal(p.unallocatedCash,'5000.00');const f=await finance(c);assert.equal(f.accountBalance,'95000.00');assert.equal(f.outstandingBills,'80000.00');});
    await t.test('3. zero cash, multiple categories, no CAB deduction effect',async()=>{const c=await buyer(),b=await bill(c,'100');const p=await saved(await pay(c,[b],'0',[deduct('60','Tax'),deduct('40','Discount')]));assert.equal(p.deductions.length,2);assert.equal((await finance(c)).accountBalance,'100000.00');assert.equal((await finance(c)).outstandingBills,'0.00');});
    await t.test('4. excess/empty/negative/precision/date/duplicate selections rejected atomically',async()=>{const c=await buyer(),b=await bill(c,'100');for(const r of [await pay(c,[b],'0',[deduct('101')]),await pay(c,[],'0',[deduct('1')]),await pay(c),await pay(c,[],'-1'),await pay(c,[],'0.001'),await pay(c,[],'1',[],{date:'2020-02-30'}),await pay(c,[b,b],'1')])assert.equal(r.status,400,JSON.stringify(r.body));assert.equal((await finance(c)).actualMoneyReceived,'0.00');});
    await t.test('5. excess cash preserved; deductions-first uses capacity',async()=>{const c=await buyer(),b=await bill(c,'100');const p=await saved(await pay(c,[b],'200',[deduct('20')]));assert.equal(p.unallocatedCash,'120.00');assert.equal((await finance(c)).unallocatedCash,'120.00');assert.equal((await finance(c)).accountBalance,'99800.00');});
    await t.test('6-9. oldest date / canonical ID, selected-only, partial, backdated, global firms',async()=>{const c=await buyer(),later=await bill(c,'100',firm,'2021-01-01'),early=await bill(c,'100',secondFirm,'2020-01-01'),other=await bill(c,'100');await saved(await pay(c,[later,early],'150'));assert.equal((await detail(early)).outstandingAmount,'0.00');assert.equal((await detail(later)).outstandingAmount,'50.00');assert.equal((await detail(later)).settlementStatus,'Partially Settled');assert.equal((await detail(other)).outstandingAmount,'100.00');assert.equal((await finance(c)).outstandingBills,'150.00');const a=await bill(c,'10'),b=await bill(c,'10');await saved(await pay(c,[b,a],'10'));const first=[a,b].sort((x,y)=>x.transactionId.localeCompare(y.transactionId))[0];assert.equal((await detail(first)).outstandingAmount,'0.00');});
    await t.test('10-12. immediate cheque and full dishonour, repeat cannot double reverse',async()=>{const c=await buyer(),b=await bill(c,'100');const p=await saved(await pay(c,[b],'90',[deduct('10')],{method:'Cheque',chequeDetails:'ABC 001'}));assert.equal((await finance(c)).accountBalance,'99910.00');assert.equal((await finance(c)).outstandingBills,'0.00');const r=await saved(await request(`payments/${p.id}/dishonour`,{version:p.version}));assert.equal(r.state,'Dishonoured');assert.ok(r.allocations.every((a:any)=>a.cancelled_at&&a.reversal_id));assert.equal((await finance(c)).accountBalance,'100000.00');assert.equal((await finance(c)).outstandingBills,'100.00');assert.equal((await request(`payments/${p.id}/dishonour`,{version:p.version})).status,200);assert.equal((await db('uts_receipt_reversals').where({receipt_id:p.id,reason:'dishonour'})).length,1);});
    await t.test('13,15. settled bill deletion releases cash; restore never resurrects deductions',async()=>{const c=await buyer(),b=await bill(c,'100'),unselected=await bill(c,'100');const p=await saved(await pay(c,[b],'90',[deduct('10')]));assert.equal((await request(`records/${b.id}`,undefined,'DELETE')).status,200);const f=await finance(c);assert.equal(f.accountBalance,'99910.00');assert.equal(f.unallocatedCash,'90.00');assert.equal(f.outstandingBills,'100.00');assert.equal((await detail(unselected)).outstandingAmount,'100.00');assert.equal((await request(`records/${b.id}/restore`)).status,200);assert.equal((await finance(c)).outstandingBills,'200.00');assert.ok((await request(`payments/${p.id}`,undefined,'GET')).body.record.allocations.every((a:any)=>a.cancelled_at));});
    await t.test('14. reductions retain capacity, cancel deductions that do not fit, history preserved',async()=>{const c=await buyer();let b=await bill(c,'100');const p=await saved(await pay(c,[b],'80',[deduct('20')]));b=await editBill(b,'10');const f=await finance(c);assert.equal(f.outstandingBills,'0.00');assert.equal(f.accountBalance,'99920.00');const active=await db('uts_receipt_allocations').where({transaction_id:b.transactionId}).whereNull('cancelled_at');assert.equal(active.reduce((s,a)=>s+Number(a.amount),0),10);assert.ok(Number(f.unallocatedCash)>=70);const fresh=(await request(`payments/${p.id}`,undefined,'GET')).body.record;assert.equal(fresh.deductions.length,1);assert.ok(fresh.reversals.length>=1);assert.equal((await request('payments/'+p.id,{...p,amount:'1'},'PATCH')).status,409);});
    await t.test('16. receipt edit reverses prior allocation; delete reverses all cash once',async()=>{const c=await buyer(),b=await bill(c,'100');let p=await saved(await pay(c,[b],'60',[deduct('10')]));p=await saved(await request('payments/'+p.id,{...p,amount:'40',deductions:[]},'PATCH'));assert.equal((await finance(c)).outstandingBills,'60.00');assert.equal((await finance(c)).accountBalance,'99960.00');assert.equal(p.deductions.length,0);assert.ok(p.allocations.some((a:any)=>a.cancelled_at));assert.equal((await request('payments/'+p.id,{version:p.version},'DELETE')).status,200);assert.equal((await finance(c)).accountBalance,'100000.00');assert.equal((await finance(c)).outstandingBills,'100.00');assert.equal((await request('payments/'+p.id,{version:p.version},'DELETE')).status,200);assert.equal((await request('payments/'+p.id,{...p,amount:'1'},'PATCH')).status,409);});
    await t.test('17-18. concurrent retries, competing receipts, stale updates and request conflict',async()=>{const c=await buyer(),b=await bill(c,'100'),key=randomUUID();const results=await Promise.all([pay(c,[b],'60',[],{clientRequestId:key}),pay(c,[b],'60',[],{clientRequestId:key})]);results.forEach(r=>assert.equal(r.status,201,JSON.stringify(r.body)));assert.equal(results[0].body.record.id,results[1].body.record.id);assert.equal((await pay(c,[b],'61',[],{clientRequestId:key})).status,409);const edits=await Promise.all(['61','62'].map(amount=>request('payments/'+results[0].body.record.id,{...results[0].body.record,amount},'PATCH')));assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);const more=await Promise.all([pay(c,[b],'100'),pay(c,[b],'100')]);more.forEach(r=>assert.equal(r.status,201));assert.equal((await finance(c)).outstandingBills,'0.00');assert.equal((await detail(b)).cashAllocated,'100.00');});
    await t.test('19-20. global receipt module actions and firm-specific identities',async()=>{
      const c=await buyer(),b=await bill(c,'100',secondFirm),p=await saved(await pay(c,[b],'50'));
      const user={name:'Payment employee',email:'payment@example.test',password:'Test-password-123',role:'employee',active:true,firms:[{firmId:firm.id,permissions:['read']}],modules:{'customer-finance':['view'],payments:['view','create'],transactions:['view'],audit:['view']}};
      assert.equal((await request('users',user)).status,201);
      const login=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password:user.password})});const uc=login.headers.get('set-cookie')!.split(';')[0];
      const invoke=async(path:string,body?:any,method='GET')=>{const r=await fetch(base+'business/'+path,{method,headers:{Cookie:uc,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
      const visible=await invoke('payments/'+p.id);assert.equal(visible.status,200);assert.equal(visible.body.record.restrictedBills,true);assert.deepEqual(visible.body.record.selectedBills,[]);assert.deepEqual(visible.body.record.allocations,[]);assert.deepEqual(visible.body.record.reversals,[]);
      assert.equal((await invoke('payments',{customerId:c.id,date:'2000-01-01',method:'Cash',amount:'1',selectedBills:[b.transactionId],clientRequestId:randomUUID()},'POST')).status,403);
      assert.equal((await invoke('payments',{customerId:c.id,date:'2000-01-01',method:'Cash',amount:'1',clientRequestId:randomUUID()},'POST')).status,201);
      for(const [method,path] of [['PATCH','payments/'+p.id],['DELETE','payments/'+p.id],['POST','payments/'+p.id+'/dishonour']])assert.equal((await invoke(path,{...p,version:1},method)).status,403);
      const history=await invoke('audit');assert.equal(history.status,200);assert.ok(!JSON.stringify(history.body).includes(b.transactionId));
      const uid=(await db('uts_users').where({email:user.email}).first()).id;await db('uts_user_modules').where({user_id:uid,module:'payments'}).update({permissions:'[]'});assert.equal((await invoke('payments/'+p.id)).status,403);
    });
    await t.test('22. audit failures roll back receipt, reversal and bill reconciliation',async()=>{const c=await buyer(),b=await bill(c,'100');await db.raw("CREATE TRIGGER uts_payment_failure BEFORE INSERT ON uts_audit_events FOR EACH ROW BEGIN IF NEW.event_type LIKE 'payment.%' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic audit failure'; END IF; END");try{assert.equal((await pay(c,[b],'60')).status,500);}finally{await db.raw('DROP TRIGGER uts_payment_failure');}assert.equal((await finance(c)).actualMoneyReceived,'0.00');const p=await saved(await pay(c,[b],'60'));await db.raw("CREATE TRIGGER uts_payment_failure BEFORE INSERT ON uts_audit_events FOR EACH ROW BEGIN IF NEW.event_type LIKE 'payment.%' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic audit failure'; END IF; END");try{assert.equal((await request('payments/'+p.id,{version:p.version},'DELETE')).status,500);const r=await request('records/'+b.id,{...b,items:[{description:'Reduced',quantity:'1',price:'10',tax:'0'}]},'PATCH');assert.equal(r.status,500);}finally{await db.raw('DROP TRIGGER uts_payment_failure');}assert.equal((await finance(c)).accountBalance,'99940.00');assert.equal((await detail(b)).billTotal,'100.00');assert.equal((await detail(b)).outstandingAmount,'40.00');assert.equal((await db('uts_receipt_reversals').where({receipt_id:p.id})).length,0);});
    await t.test('customer change cancels all original-customer allocations; no cross-customer debt',async()=>{const c=await buyer(),newCustomer=await buyer(),b=await bill(c,'100');await saved(await pay(c,[b],'50'));const r=await request('records/'+b.id,{...b,customerId:newCustomer.id,customer:newCustomer.name},'PATCH');assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await finance(c)).unallocatedCash,'50.00');assert.equal((await finance(newCustomer)).outstandingBills,'100.00');});
    await t.test('deduction races serialize; missing receipt versions and nonce rejected',async()=>{const c=await buyer(),b=await bill(c,'100');const pair=await Promise.all([pay(c,[b],'0',[deduct('60')]),pay(c,[b],'0',[deduct('60')])]);assert.deepEqual(pair.map(r=>r.status).sort(),[201,400]);const p=pair.find(r=>r.status===201)!.body.record;assert.equal((await request('payments/'+p.id,{...p,version:undefined},'PATCH')).status,409);assert.equal((await pay(c,[],'1',[],{clientRequestId:undefined})).status,400);const stranger=await buyer();assert.equal((await pay(stranger,[b],'1')).status,400);});

    await t.test('history scope survives empty allocations, receipt edits and deleted bills',async()=>{
      const c=await buyer(),b=await bill(c,'10',secondFirm);await saved(await pay(c,[b],'10'));
      let p=await saved(await pay(c,[b],'1'));assert.equal(p.allocations.length,0);
      p=await saved(await request('payments/'+p.id,{...p,selectedBills:[],amount:'2'},'PATCH'));
      const user=await db('uts_users').where({email:'payment@example.test'}).first();await db('uts_user_modules').where({user_id:user.id,module:'payments'}).update({permissions:JSON.stringify(['view','edit','delete'])});
      const login=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password:'Test-password-123'})});const uc=login.headers.get('set-cookie')!.split(';')[0];
      const get=async(path:string)=>{const r=await fetch(base+'business/'+path,{headers:{Cookie:uc}});return {status:r.status,body:await r.json()};};
      const hidden=await get('payments/'+p.id);assert.equal(hidden.body.record.restrictedBills,true);assert.deepEqual(hidden.body.record.reversals,[]);assert.ok(!JSON.stringify((await get('audit')).body).includes(b.transactionId));
      await db('uts_user_firms').insert({user_id:user.id,firm_id:secondFirm.id,permissions:JSON.stringify(['read'])});assert.equal((await get('payments/'+p.id)).body.record.restrictedBills,false);
      await request('records/'+b.id,undefined,'DELETE');assert.equal((await get('payments/'+p.id)).body.record.restrictedBills,true);
    });
    await t.test('bill edit and receipt save serialize without over-allocation; stale reversal conflicts',async()=>{
      const c=await buyer(),b=await bill(c,'100');const pair=await Promise.all([request('records/'+b.id,{...b,items:[{description:'Reduced',quantity:'1',price:'20',tax:'0'}]},'PATCH'),pay(c,[b],'100')]);pair.forEach(r=>assert.ok([200,201].includes(r.status),JSON.stringify(r.body)));
      const f=await finance(c);assert.equal(f.outstandingBills,'0.00');assert.equal(f.actualMoneyReceived,'100.00');assert.equal(f.unallocatedCash,'80.00');const p=pair[1].body.record;
      const current=(await request('payments/'+p.id,undefined,'GET')).body.record;
      assert.equal((await request('payments/'+p.id,{version:0},'DELETE')).status,409);assert.equal((await request('payments/'+p.id+'/dishonour',{version:current.version})).status,400);
      assert.equal((await request('payments/'+p.id,{version:current.version},'DELETE')).status,200);
    });

    await t.test('additive revision migration preserves populated financial history and balances',async()=>{
      const receipts=await db('uts_receipts').orderBy('id'),allocations=await db('uts_receipt_allocations').orderBy('id'),history=await db('uts_receipt_reversals').orderBy('id');
      await db.schema.alterTable('uts_receipts',table=>table.dropColumn('revision'));
      const migration=(await import('../migrations/202612260002_receipt_revision.cjs')).default;
      await migration.up(db);await migration.up(db);
      assert.deepEqual(await db('uts_receipts').orderBy('id'),receipts);
      assert.deepEqual(await db('uts_receipt_allocations').orderBy('id'),allocations);assert.deepEqual(await db('uts_receipt_reversals').orderBy('id'),history);
      await assert.rejects(()=>migration.down(db),/forward-only/);
    });
  } finally {
    if(server)await new Promise<void>((done,reject)=>server!.close(e=>e?reject(e):done()));
    await closeDatabase?.();await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await admin.end();
    await new Promise<void>(done=>mock.close(()=>done()));await rm(directory,{recursive:true,force:true});
  }
});
