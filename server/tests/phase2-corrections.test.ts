import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

test('Phase 2 targeted corrections and adversarial regressions', async(t) => {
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
    // Fault injection wraps the test connection; it never changes Knex or the active installation.
    const interruptedDatabase=(statement:string)=>{
      const wrapped:any=(...args:any[])=>(db as any)(...args);
      Object.defineProperty(wrapped,'schema',{get:()=>db.schema});wrapped.fn=db.fn;wrapped.transaction=db.transaction.bind(db);
      wrapped.raw=(...args:any[])=>{if(String(args[0]).startsWith(statement))throw new Error('Synthetic migration interruption');return (db.raw as any)(...args);};return wrapped;
    };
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

    const invoke=async(uc:string,path:string,body?:any,method='GET')=>{const r=await fetch(base+'business/'+path,{method,headers:{Cookie:uc,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
    const employee=async(modules:any,firms:any[]=[])=>{const email=randomUUID()+'@example.test';assert.equal((await request('users',{name:'Independent verifier',email,password:'Probe-password-123',role:'employee',active:true,firms,modules})).status,201);const login=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'Probe-password-123'})});assert.equal(login.status,200);return login.headers.get('set-cookie')!.split(';')[0];};
    await t.test('independent accounting: multiple categorized deductions, increase, reduction, customer change, restore',async()=>{
      const c=await buyer(),b=await bill(c,'100'),other=await bill(c,'100',secondFirm);
      const p=await saved(await pay(c,[b],'90',[deduct('10')]));assert.equal((await finance(c)).accountBalance,'99910.00');
      let changed=await editBill(b,'120');assert.equal((await detail(b)).outstandingAmount,'20.00');assert.equal((await finance(c)).outstandingBills,'120.00');
      changed=await editBill(changed,'5');assert.equal((await detail(b)).outstandingAmount,'0.00');assert.equal((await detail(other)).outstandingAmount,'100.00');assert.equal((await finance(c)).accountBalance,'99910.00');
      await request('records/'+b.id,undefined,'DELETE');assert.equal((await finance(c)).unallocatedCash,'90.00');await request('records/'+b.id+'/restore');assert.equal((await detail(b)).outstandingAmount,'5.00');
      console.log('EVIDENCE accounting/reconciliation',JSON.stringify(await finance(c)));
    });
    await t.test('controlled mutex contention: two receipt saves and dishonour versus bill reduction',async()=>{
      const c=await buyer(),b=await bill(c,'100');const blocker=await db.transaction();await blocker('uts_settlement_lock').where({id:1}).forUpdate().first();
      let mutexQueries=0;const observe=(q:any)=>{if(/select.*uts_settlement_lock.*for update/i.test(q.sql))mutexQueries++;};db.on('query',observe);
      const awaitQueued=async(count:number)=>{const limit=Date.now()+15000;while(mutexQueries<count&&Date.now()<limit)await new Promise(r=>setTimeout(r,20));assert.ok(mutexQueries>=count,'Both competing operations submitted their lock queries before release');};
      let completed=0;const queued=[pay(c,[b],'80').then(r=>{completed++;return r;}),pay(c,[b],'80').then(r=>{completed++;return r;})];await awaitQueued(2);assert.equal(completed,0,'Both requests wait behind held settlement lock');await blocker.commit();const results=await Promise.all(queued);results.forEach(r=>assert.equal(r.status,201,JSON.stringify(r.body)));assert.equal((await detail(b)).cashAllocated,'100.00');assert.equal((await finance(c)).unallocatedCash,'60.00');
      const ch=await buyer(),cb=await bill(ch,'100');const p=await saved(await pay(ch,[cb],'90',[deduct('10')],{method:'Cheque'}));
      const barrier=await db.transaction();await barrier('uts_settlement_lock').where({id:1}).forUpdate().first();mutexQueries=0;let done=0;
      const race=[request('payments/'+p.id+'/dishonour',{version:p.version}).then(r=>{done++;return r;}),request('records/'+cb.id,{...cb,items:[{description:'Reduced',quantity:'1',price:'50',tax:'0'}]},'PATCH').then(r=>{done++;return r;})];await awaitQueued(2);assert.equal(done,0);await barrier.commit();const outcome=await Promise.all(race);assert.equal(outcome[1].status,200,JSON.stringify(outcome));assert.ok([200,409].includes(outcome[0].status));
      const fresh=(await request('payments/'+p.id,undefined,'GET')).body.record;if(fresh.state==='Active')assert.equal((await request('payments/'+p.id+'/dishonour',{version:fresh.version})).status,200);
      assert.equal((await finance(ch)).accountBalance,'100000.00');assert.equal((await finance(ch)).outstandingBills,'50.00');assert.equal((await finance(ch)).unallocatedCash,'0.00');db.removeListener('query',observe);console.log('EVIDENCE controlled race statuses and queued lock submissions',JSON.stringify({statuses:outcome.map(r=>r.status),mutexQueries}));
    });
    await t.test('allocation failure atomically rolls back receipt and request, same nonce retry succeeds',async()=>{
      const c=await buyer(),b=await bill(c,'100'),nonce=randomUUID();await db.raw("CREATE TRIGGER closure_allocation_failure BEFORE INSERT ON uts_receipt_allocations FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic allocation failure'");
      try{assert.equal((await pay(c,[b],'60',[],{clientRequestId:nonce})).status,500);}finally{await db.raw('DROP TRIGGER closure_allocation_failure');}
      assert.equal((await finance(c)).actualMoneyReceived,'0.00');assert.equal((await db('uts_receipts').where({customer_id:c.id})).length,0);const p=await saved(await pay(c,[b],'60',[],{clientRequestId:nonce}));assert.equal((await detail(b)).outstandingAmount,'40.00');
      const row=await db('uts_receipt_allocations').where({receipt_id:p.id}).first();await assert.rejects(()=>db('uts_receipt_allocations').where({id:row.id}).update({amount:'-1'}));await assert.rejects(()=>db('uts_receipt_allocations').where({id:row.id}).update({deduction_id:randomUUID()}));
      console.log('EVIDENCE rollback and constraint checks passed');
    });
    await t.test('REGRESSION deleted bill audit snapshots require Recycle View',async()=>{
      const c=await buyer(),b=await bill(c,'100');const p=await saved(await pay(c,[b],'90',[deduct('10')]));await request('records/'+b.id,undefined,'DELETE');
      const uc=await employee({payments:['view'],transactions:['view'],audit:['view'],'customer-finance':['view']},[{firmId:firm.id,permissions:['read']}]);
      assert.equal((await invoke(uc,'transactions/'+b.transactionId)).status,403);const r=await invoke(uc,'payments/'+p.id);assert.equal(r.status,200);assert.equal(r.body.record.restrictedBills,true);assert.deepEqual(r.body.record.allocations,[]);
      const audit=await invoke(uc,'audit');assert.equal(audit.status,200);const leaked=audit.body.events.filter((e:any)=>e.module==='payments'&&JSON.stringify(e).includes(b.transactionId));
      console.log('EVIDENCE deleted audit leak',JSON.stringify({receiptRestricted:r.body.record.restrictedBills,leakedEvents:leaked.map((e:any)=>({id:e.id,type:e.event_type})),canonicalId:b.transactionId}));
      assert.equal(leaked.length,0,'Deleted bill payment snapshots must require Recycle View');
    });
    await t.test('REGRESSION global-only Finance/Audit do not inherit bill details via canonical financial audit',async()=>{
      const c=await buyer(),b=await bill(c,'100');await saved(await pay(c,[b],'60'));
      const uc=await employee({'customer-finance':['view'],audit:['view']},[{firmId:firm.id,permissions:['read']}]);
      assert.equal((await invoke(uc,'customer-finance/'+c.id+'/bills')).status,403);assert.equal((await invoke(uc,'payments?customerId='+c.id)).status,403);const events=(await invoke(uc,'audit')).body.events;assert.ok(!JSON.stringify(events).includes(b.transactionId));
    });

    await t.test('D2 submitted order, unchanged edit and explicit reorder retain deterministic category attribution',async()=>{
      const c=await buyer(),a=await bill(c,'10',firm,'2020-01-01'),b=await bill(c,'10',firm,'2021-01-01');
      let p=await saved(await pay(c,[b,a],'0',[deduct('10','FIRST'),deduct('10','SECOND')]));
      const categories=(r:any)=>r.allocations.filter((a:any)=>!a.cancelled_at).map((a:any)=>({bill:a.transaction_id,category:r.deductions.find((d:any)=>d.id===a.deduction_id)?.category,amount:a.amount})).sort((a:any,b:any)=>a.bill.localeCompare(b.bill));
      assert.deepEqual(p.deductions.map((d:any)=>[d.category,d.entry_position,d.order_source]),[['FIRST',0,'submitted'],['SECOND',1,'submitted']]);
      const before=categories(p);assert.equal(before.find((x:any)=>x.bill===a.transactionId).category,'FIRST');
      p=await saved(await request('payments/'+p.id,{...p},'PATCH'));assert.deepEqual(categories(p),before);
      p=await saved(await request('payments/'+p.id,{...p,deductions:[...p.deductions].reverse()},'PATCH'));
      assert.equal(categories(p).find((x:any)=>x.bill===a.transactionId).category,'SECOND');
      assert.deepEqual(p.deductions.map((d:any)=>d.category),['SECOND','FIRST']);assert.equal(p.reversals.length,2);
      assert.equal((await db('uts_receipt_deductions').where({receipt_id:p.id})).length,6);
    });

    await t.test('REGRESSION activity feed requires Payments View for payment mutation history',async()=>{
      const c=await buyer(),b=await bill(c,'100'),p=await saved(await pay(c,[b],'60'));await editBill(b,'20');
      const uc=await employee({'customer-finance':['view'],audit:['view']},[{firmId:firm.id,permissions:['read']}]);
      assert.equal((await invoke(uc,'payments/'+p.id)).status,403);assert.ok(!JSON.stringify((await invoke(uc,'audit')).body).includes(p.id));
      const feed=await invoke(uc,'activity');assert.equal(feed.status,200);const exposed=feed.body.events.filter((e:any)=>e.summary.includes(p.id));console.log('EVIDENCE activity payment-history bypass',JSON.stringify(exposed));
      assert.equal(exposed.length,0,'Activity history must not reveal payment mutation identity without Payments View');
    });
    await t.test('D1/D4 historical JSON, mixed firms, deleted selections and minimal activity use identical authorization',async()=>{
      const c=await buyer(),a=await bill(c,'10'),b=await bill(c,'10',secondFirm);
      const p=await saved(await pay(c,[a,b],'1'));await request('records/'+a.id,undefined,'DELETE');
      const {audit}=await import('../src/services/workflow-policy.service.js');const actor=await db('uts_users').where({email:'admin@example.test'}).first();
      // Historical snapshot predates deletion; nested JSON strings must still be resolved.
      await audit(db,actor,'payment.historical',p.id,{module:'payments',firmId:firm.id,before:{before_values:JSON.stringify({receipt:{selected_bills:JSON.stringify([a.transactionId,b.transactionId])}})}});
      const minimal=await saved(await pay(c,[],'5'));await audit(db,actor,'payment.minimal',minimal.id,{module:'payments'});
      await audit(db,actor,'transaction.allowed','visible-nonpayment',{module:'transactions',firmId:firm.id});
      const assignments=[{firmId:firm.id,permissions:['read']},{firmId:secondFirm.id,permissions:['read']}];
      const modules={payments:['view'],transactions:['view'],audit:['view'],'customer-finance':['view']};
      const noRecycle=await employee(modules,assignments);
      const oneFirm=await employee({...modules,'recycle-bin':['view']},assignments.slice(0,1));
      const authorized=await employee({...modules,'recycle-bin':['view']},assignments);
      const noPayment=await employee({transactions:['view'],audit:['view'],'customer-finance':['view']},assignments);
      for(const uc of [noRecycle,oneFirm,noPayment])for(const path of ['audit','activity']){
        const r=await invoke(uc,path);assert.equal(r.status,200);assert.ok(!JSON.stringify(r.body).includes(p.id),path+' denied receipt history');
        assert.ok(r.body.events.some((e:any)=>e.summary.includes('visible-nonpayment')),'Legitimate non-payment activity retained');
      }
      for(const path of ['audit','activity']){
        assert.ok(JSON.stringify((await invoke(authorized,path)).body).includes(p.id));
        assert.ok(JSON.stringify((await request(path,undefined,'GET')).body).includes(p.id),'Super Admin retains access');
        assert.ok(!JSON.stringify((await invoke(noPayment,path)).body).includes(minimal.id),'Unallocated payment metadata remains protected');
      }
      await audit(db,actor,'payment.orphaned_history','orphaned-protected-payment',{module:'payments',firmId:firm.id,before:{remarks:'Unrecoverable legacy scope'}});
      for(const uc of [noRecycle,oneFirm,noPayment,authorized])for(const path of ['audit','activity'])assert.ok(!JSON.stringify((await invoke(uc,path)).body).includes('orphaned-protected-payment'));
      assert.ok(JSON.stringify((await request('audit',undefined,'GET')).body).includes('orphaned-protected-payment'));
      const active=await bill(c,'1');
      await audit(db,actor,'payment.alternate_history',active.transactionId,{module:'payments',firmId:firm.id,receiptId:p.id,after:{billScopes:[{id:a.transactionId,firmId:firm.id},{id:b.transactionId,firmId:secondFirm.id}]}});
      for(const uc of [noRecycle,oneFirm,noPayment]){
        const result=await invoke(uc,'transactions/'+active.transactionId);assert.equal(result.status,200);assert.ok(!result.body.events.some((e:any)=>e.event_type==='payment.alternate_history'));
      }
      assert.ok((await invoke(authorized,'transactions/'+active.transactionId)).body.events.some((e:any)=>e.event_type==='payment.alternate_history'));
      const feed=(await invoke(authorized,'activity')).body.events;assert.ok(feed.every((e:any)=>Object.keys(e).sort().join(',')==='created_at,id,summary'));
      const history=(await invoke(noRecycle,'payments/'+p.id)).body.record;assert.deepEqual(history.reversals,[]);assert.ok(!JSON.stringify(history.allocations).includes(a.transactionId));
      // Minimal legacy events must inherit retained receipt scope as well.
      await audit(db,actor,'payment.legacy_minimal',p.id,{module:'payments',firmId:firm.id});
      assert.ok(!(await invoke(noRecycle,'audit')).body.events.some((e:any)=>e.event_type==='payment.legacy_minimal'));
    });
    await t.test('D1 authorized pagination excludes denied events before slicing',async()=>{
      const {audit}=await import('../src/services/workflow-policy.service.js');const actor=await db('uts_users').where({email:'admin@example.test'}).first();
      for(let i=0;i<65;i++)await audit(db,actor,'transaction.page','page-allowed-'+i,{module:'transactions',firmId:firm.id});
      for(let i=0;i<260;i++)await audit(db,actor,'payment.page','page-denied-'+i,{module:'payments',firmId:secondFirm.id});
      const uc=await employee({transactions:['view'],audit:['view']},[{firmId:firm.id,permissions:['read']}]);
      const page1=(await invoke(uc,'audit?page=1')).body.events,page2=(await invoke(uc,'audit?page=2')).body.events;
      assert.equal(page1.length,50);assert.ok(page1.every((e:any)=>e.entity_id.startsWith('page-allowed-')));
      assert.equal(page2.filter((e:any)=>e.entity_id.startsWith('page-allowed-')).length,15);
      assert.equal(new Set([...page1,...page2].map((e:any)=>e.id)).size,page1.length+page2.length);
      assert.equal((await invoke(uc,'activity')).body.events.length,50);
    });
    await t.test('REGRESSION interrupted revision migration retries complete its data repair',async()=>{
      const c=await buyer(),b=await bill(c,'100');let p=await saved(await pay(c,[b],'0',[deduct('10','ORIGINAL')]));p=await saved(await request('payments/'+p.id,{...p,deductions:[deduct('20','LATEST')]},'PATCH'));
      const prior=await db('uts_receipts').where({id:p.id}).first();assert.equal(prior.revision,2);
      const deductions=await db('uts_receipt_deductions').orderBy('id'),allocations=await db('uts_receipt_allocations').orderBy('id'),history=await db('uts_receipt_reversals').orderBy('id');
      const allReceipts=await db('uts_receipts').orderBy('id');
      await db.schema.alterTable('uts_receipts',table=>table.dropColumn('revision'));
      const migration=(await import('../migrations/202612260002_receipt_revision.cjs')).default;
      await assert.rejects(()=>migration.up(interruptedDatabase('UPDATE uts_receipts')),/Synthetic migration interruption/);
      assert.equal(await db.schema.hasColumn('uts_receipts','revision'),true);
      assert.equal((await db('uts_receipts').where({id:p.id}).first()).revision,1);
      await migration.up(db);await migration.up(db);
      assert.deepEqual(await db('uts_receipts').orderBy('id'),allReceipts);
      assert.deepEqual(await db('uts_receipt_deductions').orderBy('id'),deductions);
      assert.deepEqual(await db('uts_receipt_allocations').orderBy('id'),allocations);
      assert.deepEqual(await db('uts_receipt_reversals').orderBy('id'),history);
      const projected=(await request('payments/'+p.id,undefined,'GET')).body.record;
      assert.equal((await db('uts_receipts').where({id:p.id}).first()).revision,prior.revision);assert.deepEqual(projected.deductions.map((d:any)=>d.category),['LATEST']);
      console.log('EVIDENCE interrupted ALTER, retry twice: all receipts and complete financial history preserved');
    });
    await t.test('D2 additive populated migration recovers edit input, labels unrecoverable order and safely reruns',async()=>{
      const c=await buyer(),a=await bill(c,'30'),b=await bill(c,'30',firm,'2021-01-01');
      let p=await saved(await pay(c,[a,b],'0',[deduct('10','Z-FIRST'),deduct('10','A-SECOND')]));
      p=await saved(await request('payments/'+p.id,{...p,deductions:[deduct('15','Z-EDIT'),deduct('15','A-EDIT')]},'PATCH'));
      const legacyReceipt=await saved(await pay(c,[a,b],'0',[deduct('2','LEGACY-FIRST'),deduct('2','LEGACY-SECOND')]));
      const originals=await db('uts_receipt_deductions').orderBy('id');const withoutOrder=(rows:any[])=>rows.map(({entry_position,order_source,...r}:any)=>r);
      const allocations=await db('uts_receipt_allocations').orderBy('id'),history=await db('uts_receipt_reversals').orderBy('id'),receipts=await db('uts_receipts').orderBy('id');
      // MariaDB may reuse the composite unique index to support the receipt FK.
      await db.schema.alterTable('uts_receipt_deductions',t=>t.index(['receipt_id'],'correction_fixture_receipt_fk'));
      await db.schema.alterTable('uts_receipt_deductions',t=>{t.dropUnique(['receipt_id','receipt_version','entry_position'],'uts_deduction_revision_position');t.dropColumn('entry_position');t.dropColumn('order_source');});
      const migration=(await import('../migrations/202612260003_deduction_order.cjs')).default;
      // Interrupt after committed backfill, before index DDL; rerun completes safely.
      await assert.rejects(()=>migration.up(interruptedDatabase('SHOW INDEX')),/Synthetic migration interruption/);
      await migration.up(db);const first=await db('uts_receipt_deductions').orderBy('id');await migration.up(db);
      assert.deepEqual(await db('uts_receipt_deductions').orderBy('id'),first);
      assert.deepEqual(withoutOrder(first),withoutOrder(originals));
      const legacy=first.filter((d:any)=>d.receipt_id===p.id&&d.receipt_version===1).sort((a:any,b:any)=>a.entry_position-b.entry_position);
      assert.deepEqual(legacy.map((d:any)=>d.id),originals.filter((d:any)=>d.receipt_id===p.id&&d.receipt_version===1).map((d:any)=>d.id));assert.ok(legacy.every((d:any)=>d.order_source==='legacy-display'));
      const edited=first.filter((d:any)=>d.receipt_id===p.id&&d.receipt_version===2).sort((a:any,b:any)=>a.entry_position-b.entry_position);
      assert.deepEqual(edited.map((d:any)=>[d.category,d.entry_position,d.order_source]),[['Z-EDIT',0,'recovered-edit'],['A-EDIT',1,'recovered-edit']]);
      assert.deepEqual(await db('uts_receipt_allocations').orderBy('id'),allocations);assert.deepEqual(await db('uts_receipt_reversals').orderBy('id'),history);assert.deepEqual(await db('uts_receipts').orderBy('id'),receipts);
      // Force the unrecoverable fallback to oppose allocation order, making the round-trip assertion deterministic.
      await db('uts_receipt_deductions').where({receipt_id:legacyReceipt.id}).update({entry_position:db.raw('entry_position + 100')});
      await db('uts_receipt_deductions').where({receipt_id:legacyReceipt.id,category:'LEGACY-SECOND'}).update({entry_position:0});
      await db('uts_receipt_deductions').where({receipt_id:legacyReceipt.id,category:'LEGACY-FIRST'}).update({entry_position:1});
      const legacyRead=(await request('payments/'+legacyReceipt.id,undefined,'GET')).body.record;
      const legacyVersion=(await db('uts_receipts').where({id:legacyReceipt.id}).first()).revision;const savedLegacy=await saved(await request('payments/'+legacyReceipt.id,{...legacyRead},'PATCH'));assert.equal((await db('uts_receipts').where({id:legacyReceipt.id}).first()).revision,legacyVersion);assert.deepEqual(savedLegacy.allocations,legacyRead.allocations);
      console.log('EVIDENCE populated ordering migration: retained IDs/content/allocation/reversal history; recovered edit and labelled legacy fallback; retry idempotent');
    });
  } finally {
    if(server)await new Promise<void>((done,reject)=>server!.close(e=>e?reject(e):done()));
    await closeDatabase?.();await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await admin.end();
    await new Promise<void>(done=>mock.close(()=>done()));await rm(directory,{recursive:true,force:true});
  }
});
