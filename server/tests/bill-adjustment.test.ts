import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import mysql from 'mysql2/promise';
import {calculateBillAdjustment,billAdjustmentSections,calculateSectionedBillAdjustment} from '../src/shared/bill-adjustment.js';

test('Bill adjustment decimal formula and GST deducted once',()=>{
 assert.deepEqual(calculateBillAdjustment('1000','180','2'),{amountWithoutGst:'1000.00',gst:'180.00',gross:'1180.00',incomeTax:'64.90',withholdingTax:'36.00',gstAdjustment:'144.00',commissionRate:'2',commission:'23.60',net:'911.50'});
 const rounded=calculateBillAdjustment('1','0.03','0');assert.equal(rounded.withholdingTax,'0.01');assert.equal(rounded.gstAdjustment,'0.02');assert.equal(rounded.incomeTax,'0.06');assert.equal(rounded.net,'0.94');
 assert.equal(calculateBillAdjustment('999999999999.99','0','0').net,'944999999999.99');
 for(const rate of ['-1','101','NaN','1.12345','100'])assert.throws(()=>calculateBillAdjustment('1000','180',rate));
});

test('section calculations apply 5.5% to goods and 11% to works, preserving saved classification and cents',()=>{
 const lines=[{lineSection:'items' as const,taxRate:'18',tax:'180.00',lineTotal:'1180.00'},{lineSection:'works' as const,taxRate:'16',tax:'320.00',lineTotal:'2320.00'}];
 const sections=billAdjustmentSections(lines,'3000','500','3500'),result=calculateSectionedBillAdjustment(sections,'2');
 assert.deepEqual(sections.map(s=>[s.section,s.incomeTaxRate]),[['items','5.5'],['works','11']]);
 assert.deepEqual(result.rows.map(s=>[s.incomeTax,s.commission,s.net]),[['64.90','23.60','911.50'],['255.20','46.40','1698.40']]);
 assert.deepEqual(result.totals,{amountWithoutGst:'3000.00',gst:'500.00',gross:'3500.00',incomeTax:'320.10',commission:'70.00',net:'2609.90'});
 assert.equal(billAdjustmentSections([{taxRate:'16',tax:'16.00',lineTotal:'116.00'}],'100','16','116')[0].section,'works');
 assert.equal(billAdjustmentSections([{lineSection:'works',taxRate:'18',tax:'18.00',lineTotal:'118.00'}],'100','18','118')[0].incomeTaxRate,'11');
 assert.equal(calculateBillAdjustment('1','0.03','0','11').incomeTax,'0.11');
 assert.throws(()=>billAdjustmentSections(lines,'2999','500','3500'),/disagree/);assert.throws(()=>billAdjustmentSections([],'0','0','0'),/missing/);
 assert.throws(()=>billAdjustmentSections([{tax:'10.00',lineTotal:'1.00'}],'0','10','1'),/inconsistent/);
 const zero=billAdjustmentSections([{tax:'0.00',lineTotal:'0.00',lineSection:'works'}],'0','0','0');assert.equal(zero.length,1);assert.equal(zero[0].incomeTaxRate,'11');
});

test('Per-bill adjustment real API integrity, authorization and concurrency',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'uts-adjust-')),databaseName='uts_adjust_'+randomBytes(6).toString('hex');
 Object.assign(process.env,{NODE_ENV:'test',PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex'),OCR_MODE:'external',OCR_URL:'http://127.0.0.1:1',OCR_API_TOKEN:randomBytes(32).toString('hex')});
 const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
 const admin=await mysql.createConnection({...credentials,database:undefined});let server:import('node:http').Server|undefined,closeDatabase:(()=>Promise<void>)|undefined;
 try{
  await admin.query('CREATE DATABASE `'+databaseName+'` CHARACTER SET utf8mb4');const database=await import('../src/database/knex.js');closeDatabase=database.closeDatabase;await(await import('../src/services/installation.service.js')).installApplication(credentials);const{app}=await import('../src/app.js');server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server!.once('listening',r));const address=server.address();assert.ok(address&&typeof address!=='string');const base='http://127.0.0.1:'+address.port+'/api/v1/';
  const setup=await fetch(base+'auth/setup',{method:'POST',headers:{'Content-Type':'application/json','X-Installation-Key':process.env.INSTALLATION_SECRET!},body:JSON.stringify({name:'Synthetic Adjustment Admin',email:'adjust@example.test',password:'Synthetic-test-123'})});assert.equal(setup.status,201);const cookie=setup.headers.get('set-cookie')!.split(';')[0];
  const request=async(path:string,body?:unknown,method='POST',auth=cookie)=>{const r=await fetch(base+'business/'+path,{method,headers:{Cookie:auth,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
  const db=await database.getDatabase();
  const firm=(await request('records/firms',{name:'Synthetic Adjustment Firm'})).body.record,other=(await request('records/firms',{name:'Synthetic Other Firm'})).body.record;
  const buyer=async()=>{const r=await request('records/customers',{name:'Synthetic '+randomUUID(),openingBalance:'5000',openingBalanceDate:'2020-01-01'});assert.equal(r.status,201);return r.body.record;};
  const bill=async(c:any,owner=firm)=>{const r=await request('records/bills',{firm:owner.name,firmId:owner.id,customer:c.name,customerId:c.id,date:'2020-01-01',clientRequestId:randomUUID(),items:[{description:'Synthetic taxed goods',quantity:'1',price:'1000',tax:'180'}]});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.record;};
  const list=async(c:any,auth=cookie,page=1)=>request(`customer-finance/${c.id}/bill-adjustments?page=${page}&pageSize=25`,undefined,'GET',auth);
  const payload=(c:any,bills:any[])=>({customerId:c.id,date:'2020-01-02',method:'Cash',remarks:'Synthetic adjustment',clientRequestId:randomUUID(),bills:bills.map(b=>({id:b.transactionId,version:b.version,amountWithoutGst:'1000.00',gst:'180.00',gross:'1180.00',commissionRate:'2'}))});
  const finance=async(c:any)=>(await request(`customers/${c.id}/finance`,undefined,'GET')).body.finance;
  await t.test('customer default create/edit, per-bill overrides and immutable saved history',async()=>{
   const legacy=await buyer();assert.equal((await list(legacy)).body.defaultCommissionRate,'0');
   const created=await request('records/customers',{name:'Synthetic commission '+randomUUID(),commissionRate:'5.0000',openingBalance:'5000',openingBalanceDate:'2020-01-01'});assert.equal(created.status,201);const c=created.body.record;assert.equal(c.commissionRate,'5');
   const a=await bill(c),b=await bill(c);assert.equal((await list(c)).body.defaultCommissionRate,'5');const input=payload(c,[a,b]);input.bills[0].commissionRate='5';const saved=await request('payments/bill-adjustments',input);assert.equal(saved.status,201,JSON.stringify(saved.body));assert.deepEqual(saved.body.receipts.map((r:any)=>r.net).sort(),['876.10','911.50']);
   const history=await Promise.all(saved.body.receipts.map(async(r:any)=>(await request('payments/'+r.id,undefined,'GET')).body.record));const balanceBefore=await finance(c);
   const current=(await request('records/'+c.id,undefined,'GET')).body.record;const changed=await request('records/'+c.id,{version:current.version||1,commissionRate:'3'},'PATCH');assert.equal(changed.status,200,JSON.stringify(changed.body));assert.equal(changed.body.record.commissionRate,'3');assert.equal((await list(c)).body.defaultCommissionRate,'3');assert.equal((await list(c)).body.total,0);
   assert.deepEqual(await Promise.all(saved.body.receipts.map(async(r:any)=>(await request('payments/'+r.id,undefined,'GET')).body.record)),history);assert.deepEqual(await finance(c),balanceBefore);
   const preserved=await request('records/'+c.id,{version:changed.body.record.version,phone:'Synthetic profile edit'},'PATCH');assert.equal(preserved.status,200);assert.equal(preserved.body.record.commissionRate,'3');
   for(const commissionRate of ['-1','101','5.12345','NaN','']){assert.equal((await request('records/customers',{name:'Invalid '+randomUUID(),commissionRate})).status,400);assert.equal((await request('records/'+c.id,{commissionRate},'PATCH')).status,400);}
   const further=await bill(c);assert.ok((await list(c)).body.bills.some((r:any)=>r.id===further.transactionId));assert.equal((await list(c)).body.defaultCommissionRate,'3');
  });
  await t.test('exact categorized deductions, per-bill attribution, idempotent retries and reversal',async()=>{
   const c=await buyer(),a=await bill(c),b=await bill(c,other),unselected=await bill(c);const input=payload(c,[b,a]);const result=await request('payments/bill-adjustments',input);assert.equal(result.status,201,JSON.stringify(result.body));assert.equal(result.body.receipts.length,2);
   let f=await finance(c);assert.equal(f.accountBalance,'3177.00');assert.equal(f.actualMoneyReceived,'1823.00');assert.equal(f.outstandingBills,'1180.00');assert.equal(f.deductionsAllocated,'537.00');assert.equal(f.unallocatedCash,'0.00');
   for(const r of result.body.receipts){const receipt=(await request('payments/'+r.id,undefined,'GET')).body.record;assert.equal(receipt.amount,'911.50');assert.deepEqual(receipt.deductions.map((d:any)=>[d.category,d.amount]),[['GST adjustment (4/5)','144.00'],['W.H. tax (1/5 GST)','36.00'],['Income tax','64.90'],['Commission','23.60']]);assert.equal(new Set(receipt.allocations.map((a:any)=>a.transaction_id)).size,1);assert.equal(receipt.unallocatedCash,'0.00');}
   const retry=await request('payments/bill-adjustments',input);assert.equal(retry.status,201);assert.deepEqual(retry.body,result.body);assert.equal((await finance(c)).accountBalance,'3177.00');
   const conflict=structuredClone(input);conflict.bills[0].commissionRate='3';assert.equal((await request('payments/bill-adjustments',conflict)).status,409);
   assert.equal((await db('uts_receipt_allocations').where({transaction_id:unselected.transactionId})).length,0);
   const r=result.body.receipts[0];assert.equal((await request('payments/'+r.id,{version:1},'DELETE')).status,200);f=await finance(c);assert.equal(f.accountBalance,'4088.50');assert.equal(f.outstandingBills,'2360.00');assert.ok(await db('uts_audit_events').where({entity_id:r.id,event_type:'payment.created'}).first());
  });
  await t.test('mixed and works-only bills list section subrows and settle once at authoritative section rates',async()=>{
   for(const mixed of [true,false]){
    const c=await buyer();const inputLines=[...(mixed?[{description:'Sample goods',quantity:'1',price:'1000',taxRate:'18',lineSection:'items'}]:[]),{description:'Sample works',quantity:'1',price:'2000',taxRate:'16',lineSection:'works'}];
    const made=await request('records/bills',{firm:firm.name,firmId:firm.id,customer:c.name,customerId:c.id,date:'2020-01-01',clientRequestId:randomUUID(),items:inputLines});assert.equal(made.status,201,JSON.stringify(made.body));
    const listed=(await list(c)).body.bills;assert.equal(listed.length,1);const b=listed[0];assert.deepEqual(b.sections.map((r:any)=>r.incomeTaxRate),mixed?['5.5','11']:['11']);
    const input={customerId:c.id,date:'2020-01-02',method:'Cash',remarks:'Synthetic mixed sections',clientRequestId:randomUUID(),bills:[{id:b.id,version:b.version,amountWithoutGst:b.amountWithoutGst,gst:b.gst,gross:b.gross,commissionRate:'2',sections:b.sections}]};
    const stale=structuredClone(input);stale.bills[0].sections.at(-1).incomeTaxRate='5.5';assert.equal((await request('payments/bill-adjustments',stale)).status,409);
    const old=structuredClone(input);delete old.bills[0].sections;assert.equal((await request('payments/bill-adjustments',old)).status,409);
    const saved=await request('payments/bill-adjustments',input);assert.equal(saved.status,201,JSON.stringify(saved.body));assert.equal(saved.body.receipts.length,1);assert.equal(saved.body.receipts[0].net,mixed?'2609.90':'1698.40');
    const receipt=(await request('payments/'+saved.body.receipts[0].id,undefined,'GET')).body.record;assert.equal(receipt.amount,mixed?'2609.90':'1698.40');
    assert.ok(receipt.deductions.some((r:any)=>r.category==='PST adjustment'&&r.amount==='320.00'));assert.ok(receipt.deductions.some((r:any)=>r.category==='Income tax (Works / Labor 11%)'&&r.amount==='255.20'));
    assert.equal(new Set(receipt.allocations.map((r:any)=>r.transaction_id)).size,1);assert.equal((await finance(c)).outstandingBills,'0.00');assert.equal((await finance(c)).unallocatedCash,'0.00');
    assert.deepEqual((await request('payments/bill-adjustments',input)).body,saved.body);
    assert.equal((await request('payments/'+receipt.id,{version:receipt.version},'DELETE')).status,200);assert.equal((await finance(c)).outstandingBills,b.gross);
   }
  });
  await t.test('stale/partial/deleted/wrong-customer/invalid input fails atomically',async()=>{
   const c=await buyer(),a=await bill(c),b=await bill(c);const input=payload(c,[a,b]);
   const bad=structuredClone(input);bad.bills[1].version+=1;assert.equal((await request('payments/bill-adjustments',bad)).status,409);assert.equal((await finance(c)).actualMoneyReceived,'0.00');
   const forged=structuredClone(input);forged.bills[0].gross='1.00';assert.equal((await request('payments/bill-adjustments',forged)).status,409);
   const invalid=structuredClone(input);invalid.bills[0].gst='NaN';assert.equal((await request('payments/bill-adjustments',invalid)).status,400);
   const rate=structuredClone(input);rate.bills[0].commissionRate='100';assert.equal((await request('payments/bill-adjustments',rate)).status,400);
   const otherCustomer=await buyer();assert.equal((await request('payments/bill-adjustments',{...input,customerId:otherCustomer.id})).status,400);
   assert.equal((await request('payments',{customerId:c.id,date:'2020-01-01',method:'Cash',amount:'1',selectedBills:[b.transactionId],clientRequestId:randomUUID()})).status,201);
   assert.equal((await request('payments/bill-adjustments',input)).status,409);assert.equal((await finance(c)).actualMoneyReceived,'1.00');assert.equal((await list(c)).body.bills.find((r:any)=>r.id===b.transactionId).partlySettled,true);
   assert.equal((await request('records/'+a.id,undefined,'DELETE')).status,200);assert.equal((await request('payments/bill-adjustments',payload(c,[a]))).status,400);assert.ok(!(await list(c)).body.bills.some((r:any)=>r.id===a.transactionId));
  });
  await t.test('concurrent duplicate requests and competing full settlements',async()=>{
   const c=await buyer(),b=await bill(c),input=payload(c,[b]);const duplicate=await Promise.all([request('payments/bill-adjustments',input),request('payments/bill-adjustments',input)]);assert.deepEqual(duplicate.map(r=>r.status),[201,201]);assert.deepEqual(duplicate[0].body,duplicate[1].body);assert.equal((await finance(c)).actualMoneyReceived,'911.50');
   const c2=await buyer(),b2=await bill(c2);const competing=await Promise.all([request('payments/bill-adjustments',payload(c2,[b2])),request('payments/bill-adjustments',payload(c2,[b2]))]);assert.deepEqual(competing.map(r=>r.status).sort(),[201,409]);assert.equal((await finance(c2)).outstandingBills,'0.00');
  });
  await t.test('audit failure rolls back the entire multi-bill batch',async()=>{
   const c=await buyer(),a=await bill(c),b=await bill(c),last=[a.transactionId,b.transactionId].sort().at(-1);await db.raw("CREATE TRIGGER uts_adjust_failure BEFORE INSERT ON uts_audit_events FOR EACH ROW BEGIN IF NEW.event_type = 'payment.created' AND LOCATE(?,NEW.metadata)>0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic adjustment audit failure'; END IF; END",[last]);
   try{assert.equal((await request('payments/bill-adjustments',payload(c,[a,b]))).status,500);}finally{await db.raw('DROP TRIGGER uts_adjust_failure');}
   assert.equal((await finance(c)).actualMoneyReceived,'0.00');assert.equal((await finance(c)).outstandingBills,'2360.00');assert.equal((await db('uts_receipts').where({customer_id:c.id})).length,0);
  });
  await t.test('firm/source-module negative API permissions and safe pagination',async()=>{
   const c=await buyer(),a=await bill(c),hidden=await bill(c,other);let authorized='';
   for(const missing of ['', 'payments','transactions','customer-finance','create']){
    const modules:Record<string,string[]>={'customer-finance':['view'],payments:['view','create'],transactions:['view']};if(missing==='create')modules.payments=['view'];else if(missing)delete modules[missing];
    const email=randomUUID()+'@example.test',password='Synthetic-user-123';assert.equal((await request('users',{name:'Synthetic restricted',email,password,role:'employee',active:true,firms:[{firmId:firm.id,permissions:['read']}],modules})).status,201);
    const login=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});assert.equal(login.status,200);const auth=login.headers.get('set-cookie')!.split(';')[0];if(!missing)authorized=auth;
    const result=await list(c,auth);assert.equal(result.status,missing&&missing!=='create'?403:200);if(result.status===200){assert.equal(result.body.total,1);assert.equal(result.body.bills[0].id,a.transactionId);assert.ok(!JSON.stringify(result.body).includes(hidden.transactionId));}
    assert.equal((await request('payments/bill-adjustments',payload(c,[hidden]),'POST',auth)).status,403);
    if(missing)assert.equal((await request('payments/bill-adjustments',payload(c,[a]),'POST',auth)).status,403);
   }
   const page=await request(`customer-finance/${c.id}/bill-adjustments?page=2&pageSize=1`,undefined,'GET');assert.equal(page.status,200);assert.equal(page.body.total,2);assert.equal(page.body.bills.length,1);assert.equal((await list(c,cookie,-1)).status,400);
   const noFirmEmail=randomUUID()+'@example.test',noFirmPassword='Synthetic-user-123';assert.equal((await request('users',{name:'Synthetic no firm',email:noFirmEmail,password:noFirmPassword,role:'employee',active:true,firms:[],modules:{'customer-finance':['view'],payments:['view','create'],transactions:['view']}})).status,201);const noFirmLogin=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:noFirmEmail,password:noFirmPassword})});assert.equal(noFirmLogin.status,200);const noFirmAuth=noFirmLogin.headers.get('set-cookie')!.split(';')[0];const noFirmList=await list(c,noFirmAuth);assert.equal(noFirmList.status,200);assert.equal(noFirmList.body.total,0);assert.deepEqual(noFirmList.body.bills,[]);assert.equal(Object.hasOwn(noFirmList.body,'defaultCommissionRate'),false);
   const concurrentCustomer=await buyer(),concurrentBill=await bill(concurrentCustomer),same=payload(concurrentCustomer,[concurrentBill]);const retries=await Promise.all([request('payments/bill-adjustments',same,'POST',authorized),request('payments/bill-adjustments',same,'POST',authorized)]);assert.deepEqual(retries.map(r=>r.status),[201,201]);assert.deepEqual(retries[0].body,retries[1].body);
  });
 }finally{if(server)await new Promise<void>(r=>server!.close(()=>r()));if(closeDatabase)await closeDatabase();await admin.query('DROP DATABASE IF EXISTS `'+databaseName+'`');await admin.end();await rm(directory,{recursive:true,force:true});}
});
