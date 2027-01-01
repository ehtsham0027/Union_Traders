import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

test('Phase 3 runtime financial reports, permissions and export integration', async(t) => {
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
      const response = await fetch(base + 'business/' + path, { method, headers: { Cookie: cookie, 'Content-Type': 'application/json', Connection:'close' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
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

    const invoke=async(uc:string,path:string,body?:any,method='GET')=>{const r=await fetch(base+'business/'+path,{method,headers:{Cookie:uc,'Content-Type':'application/json',Connection:'close'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
    const employee=async(modules:any,firms:any[]=[])=>{const email=randomUUID()+'@example.test';assert.equal((await request('users',{name:'Independent verifier',email,password:'Probe-password-123',role:'employee',active:true,firms,modules})).status,201);const login=await fetch(base+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'Probe-password-123'})});assert.equal(login.status,200);return login.headers.get('set-cookie')!.split(';')[0];};

    const ExcelJS=(await import('exceljs')).default;
    const {PDFDocument}=await import('@cantoo/pdf-lib');const {pdfText}=await import('./pdf-text.js');
    const report=async(filters:any={},uc=cookie)=>{const r=await invoke(uc,'reports/financial?'+new URLSearchParams(filters));assert.equal(r.status,200,JSON.stringify(r.body));return r.body.report;};
    const section=(r:any,key:string)=>r.sections.find((s:any)=>s.key===key);
    const exportFile=async(filters:any,format:string,uc=cookie)=>{const response=await fetch(base+'business/reports/financial/export?'+new URLSearchParams({...filters,format}),{headers:{Cookie:uc}});const bytes=Buffer.from(await response.arrayBuffer());return {response,bytes};};
    const c=await buyer(),settled=await bill(c,'80000'),old=await bill(c,'100',firm,'1960-01-01'),foreign=await bill(c,'200',secondFirm);
    const receipt=await saved(await pay(c,[settled],'70000',[deduct('10000','Tax')]));
    await saved(await request('advances',{customerId:c.id,date:'2020-01-02',amount:'1000',remarks:'=DANGEROUS()',clientRequestId:randomUUID()}));
    await t.test('bill receipt projection groups mixed sections, actual cash, unallocated amounts and permissions',async()=>{
      const c=await buyer();const made=await request('records/bills',{firm:firm.name,firmId:firm.id,customer:c.name,customerId:c.id,date:'2020-01-01',clientRequestId:randomUUID(),items:[{description:'Sample goods',quantity:'1',price:'1000',taxRate:'18',lineSection:'items'},{description:'Sample works',quantity:'1',price:'2000',taxRate:'16',lineSection:'works'}]});assert.equal(made.status,201,JSON.stringify(made.body));
      const list=await request(`customer-finance/${c.id}/bill-adjustments`,undefined,'GET'),b=list.body.bills[0];const input={customerId:c.id,date:'2020-01-02',method:'Cash',clientRequestId:randomUUID(),bills:[{id:b.id,version:b.version,amountWithoutGst:b.amountWithoutGst,gst:b.gst,gross:b.gross,sections:b.sections,commissionRate:'2'}]};
      const paid=await request('payments/bill-adjustments',input);assert.equal(paid.status,201,JSON.stringify(paid.body));const id=paid.body.receipts[0].id;
      let r=await report({type:'statement',customerId:c.id,receiptView:'bills'}),rows=section(r,'receipts');assert.equal(rows.total,1);assert.equal(rows.rows.length,2);assert.deepEqual(rows.rows.map((x:any)=>[x.section,x.incomeTax,x.commission,x.netSettled]),[['items','64.90','23.60','911.50'],['works','255.20','46.40','1698.40']]);assert.equal(rows.rows[0].billNo,made.body.record.billId);assert.equal(rows.rows[0].receiptId,id);assert.equal(rows.columns.some((x:any)=>x.label==='Receipt'),false);
      assert.equal(section(await report({type:'statement',customerId:c.id}),'receipts').rows[0].id,id,'legacy reports remain compatible');
      const cashOnly=await saved(await pay(c,[],'50'));r=await report({type:'statement',customerId:c.id,receiptView:'bills'});rows=section(r,'receipts');const unallocated=rows.rows.find((x:any)=>x.receiptId===cashOnly.id);assert.equal(unallocated.billNo,'Unallocated payment');assert.equal(unallocated.netSettled,'0.00');assert.ok(unallocated.splitNote.includes('50.00'));
      const paged=section(await report({type:'statement',customerId:c.id,receiptView:'bills',pagination:JSON.stringify({receipts:{page:2,pageSize:1}})}),'receipts');assert.equal(paged.total,2);assert.ok(paged.rows.length>=1&&paged.rows.length<=2);assert.equal(new Set(paged.rows.map((x:any)=>x.groupId)).size,1);
      assert.equal((await request('payments/'+id,{version:1},'DELETE')).status,200);r=await report({type:'statement',customerId:c.id,receiptView:'bills'});const reversed=section(r,'receipts').rows.filter((x:any)=>x.receiptId===id);assert.equal(reversed.length,2);assert.ok(reversed.every((x:any)=>x.netSettled==='0.00'&&x.state==='Reversed'));
      const reader=await employee({'customer-finance':['view'],reports:['view'],payments:['view']});const hidden=section(await report({type:'statement',customerId:c.id,receiptView:'bills'},reader),'receipts');assert.equal(hidden.total,0);assert.deepEqual(hidden.rows,[]);
      const c2=await buyer(),one=await bill(c2,'100'),two=await bill(c2,'100',secondFirm);await saved(await pay(c2,[one,two],'250'));
      const grouped=section(await report({type:'statement',customerId:c2.id,receiptView:'bills'}),'receipts');assert.equal(grouped.total,3);assert.equal(grouped.rows.reduce((n:number,x:any)=>n+Number(x.netSettled),0),200);assert.ok(grouped.rows.some((x:any)=>x.billNo==='Unallocated payment'&&x.splitNote.includes('50.00')));
      const scopedReader=await employee({'customer-finance':['view'],reports:['view'],payments:['view'],transactions:['view']},[{firmId:firm.id,permissions:['read']}]);const allowed=section(await report({type:'statement',customerId:c2.id,receiptView:'bills'},scopedReader),'receipts');assert.ok(!JSON.stringify(allowed).includes(two.transactionId));assert.equal(allowed.rows.filter((x:any)=>x.billNo===one.billId).length,1);
    });

    await t.test('authoritative CAB/OBB, active category totals, status and every old outstanding bill',async()=>{
      const r=await report({type:'statement',customerId:c.id});assert.equal(r.summary.accountBalance,'31000.00');assert.equal(r.summary.outstandingBills,'300.00');
      const outstanding=section(r,'bills');assert.equal(outstanding.total,2);assert.ok(outstanding.rows.some((b:any)=>b.id===old.transactionId));
      assert.equal(section(r,'categories').rows[0].amount,'10000.00');
      const ledger=await report({type:'settlement',customerId:c.id});assert.equal(section(ledger,'bills').total,3);assert.equal(section(ledger,'bills').rows.find((b:any)=>b.id===settled.transactionId).status,'Fully settled');
      assert.equal((await finance(c)).accountBalance,r.summary.accountBalance);assert.ok(!JSON.stringify(r).includes('aging'));
    });
    await t.test('account cumulative is current active projection; date-filtered rows never invent historical opening or closing',async()=>{
      const r=await report({type:'account',customerId:c.id});const rows=section(r,'account').rows;assert.equal(rows.at(-1).running,'31000.00');assert.ok(rows.some((r:any)=>r.kind==='Actual receipt'&&r.decrease==='70000.00'));
      const dated=await report({type:'account',customerId:c.id,from:'2020-01-01',to:'2020-12-31'});assert.equal(section(dated,'account').rows.length,1);assert.ok(!section(dated,'account').columns.some((c:any)=>c.key==='running'));assert.equal(dated.summary.accountBalance,'31000.00');assert.ok(!('closingBalance' in dated.summary));
      assert.equal((await invoke(cookie,'reports/financial?type=account&customerId='+c.id+'&from=2026-02-30')).status,400);assert.equal((await invoke(cookie,'reports/financial?type=account&customerId='+c.id+'&firmId='+firm.id)).status,400);
    });
    await t.test('summary-only user never receives bill/receipt/allocation/category identifiers through any report',async()=>{
      const uc=await employee({reports:['view'],'customer-finance':['view']});
      for(const type of ['statement','summary']){const r=await report({type,customerId:c.id},uc);assert.equal(r.summary.accountBalance,'31000.00');assert.ok(!JSON.stringify(r).includes(settled.transactionId));assert.ok(!JSON.stringify(r).includes(receipt.id));assert.ok(!r.sections.some((s:any)=>['receipts','allocations','categories'].includes(s.key)));}
      for(const type of ['account','settlement','outstanding'])assert.equal((await invoke(uc,'reports/financial?type='+type+'&customerId='+c.id)).status,403);
      assert.equal((await invoke(uc,'reports/financial/receipts/'+receipt.id)).status,403);
      for(const format of ['pdf','xlsx'])assert.equal((await exportFile({type:'statement',customerId:c.id},format,uc)).response.status,403);
    });
    await t.test('Reports and Finance are independently required, including options, exports and history alias',async()=>{
      for(const modules of [{reports:['view']},{'customer-finance':['view']}]){const uc=await employee(modules);for(const suffix of ['?type=summary','/options','/receipts/'+receipt.id,'/export?type=summary&format=xlsx'])assert.equal((await invoke(uc,'reports/financial'+suffix)).status,403);}
    });
    const employeeSession=await employee({reports:['view'],'customer-finance':['view'],transactions:['view'],payments:['view'],advances:['view']},[{firmId:firm.id,permissions:['read','export','print']}]);
    await t.test('firm projection excludes global cash/CAB and all other-firm detail, before aggregation',async()=>{
      const r=await report({type:'statement',customerId:c.id,firmId:firm.id},employeeSession);assert.ok(!('accountBalance' in r.summary));assert.ok(!r.sections.some((s:any)=>['account','receipts','customers','advances'].includes(s.key)));assert.ok(!JSON.stringify(r).includes(foreign.transactionId));assert.equal(section(r,'bills').totals.outstanding,'100.00');assert.equal(r.canExport,true);
      assert.equal((await invoke(employeeSession,'reports/financial?type=outstanding&firmId='+secondFirm.id)).status,403);
      assert.equal((await exportFile({type:'statement',customerId:c.id},'xlsx',employeeSession)).response.status,403);
      const noExport=await employee({reports:['view'],'customer-finance':['view'],transactions:['view'],payments:['view']},[{firmId:firm.id,permissions:['read']}]);assert.equal((await exportFile({type:'outstanding',firmId:firm.id},'xlsx',noExport)).response.status,403);
    });
    await t.test('native XLSX has typed exact amounts and literal text; export contains all rows, independent of UI page',async()=>{
      const filters={type:'statement',customerId:c.id,page:'2',pageSize:'1'};
      const {response,bytes}=await exportFile(filters,'xlsx');assert.equal(response.status,200,bytes.toString());assert.equal(response.headers.get('content-type'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');assert.equal(bytes.subarray(0,2).toString(),'PK');
      const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);const bills=workbook.getWorksheet('bills')!;assert.equal(bills.rowCount,10); // 4 headings + 2 bills + 4 totals
      const advances=workbook.getWorksheet('advances')!;assert.equal(advances.getCell('C5').value,1000);assert.equal(advances.getCell('D5').value,'=DANGEROUS()');assert.equal(advances.getCell('D5').type,ExcelJS.ValueType.String);
      const employeeFile=await exportFile({type:'statement',customerId:c.id,firmId:firm.id},'xlsx',employeeSession);assert.equal(employeeFile.response.status,200);const scoped=new ExcelJS.Workbook();await scoped.xlsx.load(employeeFile.bytes);assert.ok(!scoped.getWorksheet('account'));assert.ok(!scoped.getWorksheet('receipts'));
      const unsupported=await exportFile(filters,'csv');assert.equal(unsupported.response.status,400);
    });
    await t.test('PDF portrait A4, all report sections and authoritative amounts agree with UI/XLSX',async()=>{
      const {response,bytes}=await exportFile({type:'statement',customerId:c.id},'pdf');assert.equal(response.status,200,bytes.toString());const doc=await PDFDocument.load(bytes);for(const page of doc.getPages()){assert.ok(Math.abs(page.getWidth()-595.28)<1);assert.ok(Math.abs(page.getHeight()-841.89)<1);}
      const text=pdfText(bytes);assert.ok(text.includes('31000.00'));assert.ok(text.includes('300.00'));assert.ok(text.includes('Current-state'));assert.ok(text.includes('01-01-1960'));assert.ok(!text.includes('1960-01-01'));
    });
    await t.test('corrections and deletes are reflected immediately; dishonour reverses full cash/deductions',async()=>{
      const buyer2=await buyer(),b=await bill(buyer2,'100');const p=await saved(await pay(buyer2,[b],'90',[deduct('10','Withholding')],{method:'Cheque'}));
      let r=await report({type:'statement',customerId:buyer2.id});assert.equal(r.summary.outstandingBills,'0.00');
      await request('payments/'+p.id+'/dishonour',{version:p.version});r=await report({type:'statement',customerId:buyer2.id});assert.equal(r.summary.accountBalance,'100000.00');assert.equal(r.summary.outstandingBills,'100.00');assert.equal(section(r,'categories').total,0);assert.equal(section(r,'receiptStates').rows[0].state,'Dishonoured');
      await request('records/'+b.id,undefined,'DELETE');r=await report({type:'statement',customerId:buyer2.id});assert.equal(r.summary.outstandingBills,'0.00');assert.equal(section(r,'bills').total,0);assert.ok(!JSON.stringify(r).includes(b.transactionId));
      const restricted=(await invoke(employeeSession,'reports/financial/receipts/'+p.id)).body.record;assert.equal(restricted.restrictedBills,true);assert.deepEqual(restricted.allocations,[]);assert.deepEqual(restricted.reversals,[]);
      await request('records/'+b.id+'/restore');assert.equal((await report({type:'statement',customerId:buyer2.id})).summary.outstandingBills,'100.00');
    });
    await t.test('partial reconciliation, active deduction categories and receipt edit/reversal totals remain authoritative',async()=>{
      const buyer2=await buyer();let b=await bill(buyer2,'100');let p=await saved(await pay(buyer2,[b],'50',[deduct('20','Tax'),deduct('10','Discount')]));
      let r=await report({type:'settlement',customerId:buyer2.id});assert.equal(section(r,'bills').rows[0].status,'Partially settled');assert.equal(section(r,'categories').rows.reduce((n:number,row:any)=>n+Number(row.amount),0),30);
      b=await editBill(b,'10');r=await report({type:'settlement',customerId:buyer2.id});const financeNow=await finance(buyer2);assert.equal(r.summary.accountBalance,financeNow.accountBalance);assert.equal(section(r,'bills').totals.outstanding,'0.00');assert.ok(section(r,'allocations').rows.some((a:any)=>a.reason==='bill-reduced'));
      p=(await request('payments/'+p.id,undefined,'GET')).body.record;await request('payments/'+p.id,{version:p.version},'DELETE');r=await report({type:'statement',customerId:buyer2.id});assert.equal(r.summary.accountBalance,'100000.00');assert.equal(r.summary.outstandingBills,'10.00');
    });
    await t.test('advance corrections/deletion and receipt edits update runtime account reports without historical rows',async()=>{
      const buyer2=await buyer();let advance=await saved(await request('advances',{customerId:buyer2.id,date:'2020-01-01',amount:'100',remarks:'Original',clientRequestId:randomUUID()}));
      advance=await saved(await request('advances/'+advance.id,{...advance,amount:'200'},'PATCH'));
      let p=await saved(await pay(buyer2,[],'50'));p=await saved(await request('payments/'+p.id,{...p,amount:'75',date:'2021-01-01'},'PATCH'));
      let r=await report({type:'account',customerId:buyer2.id});assert.equal(r.summary.accountBalance,'100125.00');assert.equal(section(r,'account').total,3);assert.equal(section(r,'account').rows.filter((r:any)=>r.kind==='Actual receipt')[0].decrease,'75.00');
      await request('advances/'+advance.id,{version:advance.version},'DELETE');r=await report({type:'account',customerId:buyer2.id});assert.equal(r.summary.accountBalance,'99925.00');assert.equal(section(r,'account').total,2);
      const history=(await invoke(cookie,'reports/financial/receipts/'+p.id)).body.record;assert.equal(history.reversals.length,1);assert.ok(!('before_values' in history.reversals[0]));
    });
    await t.test('all-customer summary pages and firm dates use correct scopes; export limits fail before truncation',async()=>{
      const r=await report({type:'summary',pageSize:'1'});assert.equal(section(r,'customers').rows.length,1);assert.ok(section(r,'customers').total>=4);
      const dated=await report({type:'outstanding',customerId:c.id,from:'1950-01-01',to:'1970-01-01'});assert.equal(section(dated,'bills').total,1);assert.equal(section(dated,'bills').rows[0].id,old.transactionId);
      const buyer2=await buyer();for(let i=0;i<51;i++)await db('uts_advances').insert(Array.from({length:100},()=>({id:randomUUID(),customer_id:buyer2.id,entry_date:'2020-01-01',amount:'0.01',remarks:'Bounded export fixture'})));
      const denied=await exportFile({type:'account',customerId:buyer2.id},'xlsx');assert.equal(denied.response.status,422);assert.ok(denied.bytes.toString().includes('5,000'));
      const {financialReport}=await import('../src/services/financial-report.service.js');
      const actor=await db('uts_users').where({email:'admin@example.test'}).first();const dto=await db.transaction(trx=>financialReport(trx,actor,{type:'statement',customerId:c.id},true));
      dto.sections[0].rows[0].billAmount='1000000000000000.01';const {reportXlsx}=await import('../src/services/financial-report-export.service.js');const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await reportXlsx(dto));assert.equal(workbook.getWorksheet('bills')!.getCell('E5').value,'1000000000000000.01');assert.ok(workbook.getWorksheet('bills')!.getCell('B5').value instanceof Date);
    });
    await t.test('one report uses a consistent database snapshot during concurrent receipts; next request reflects the correction',async()=>{
      const buyer2=await buyer();const actor=await db('uts_users').where({email:'admin@example.test'}).first();const {financialReport}=await import('../src/services/financial-report.service.js');
      await db.transaction(async trx=>{
        await trx('uts_customer_openings').where({customer_id:buyer2.id}).first();
        await saved(await pay(buyer2,[],'100'));
        const retained=await financialReport(trx,actor,{type:'statement',customerId:buyer2.id});assert.equal(retained.summary.accountBalance,'100000.00');assert.equal(section(retained,'receipts').total,0);
      },{isolationLevel:'repeatable read'});
      const fresh=await report({type:'statement',customerId:buyer2.id});assert.equal(fresh.summary.accountBalance,'99900.00');assert.equal(section(fresh,'receipts').total,1);
    });
    await t.test('signed negative opening and receipts preserve negative CAB and typed Excel values',async()=>{
      const buyer2=(await request('records/customers',{name:'Negative '+randomUUID(),openingBalance:'-100',openingBalanceDate:'2019-01-01'})).body.record;await saved(await pay(buyer2,[],'100'));
      const r=await report({type:'account',customerId:buyer2.id});assert.equal(r.summary.accountBalance,'-200.00');assert.equal(section(r,'account').rows.at(-1).running,'-200.00');assert.ok(section(r,'account').rows.some((r:any)=>r.kind==='Signed opening'&&r.decrease==='100.00'));
      const {bytes,response}=await exportFile({type:'account',customerId:buyer2.id},'xlsx');assert.equal(response.status,200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);let found=false;workbook.getWorksheet('Report')!.eachRow(row=>{if(row.getCell(1).value==='CAB'){assert.equal(row.getCell(2).value,-200);found=true;}});assert.ok(found);
    });
    await t.test('all-customer summaries use batched authoritative services rather than per-customer queries',async()=>{
      const customers=Array.from({length:150},()=>({id:randomUUID(),name:'Batch '+randomUUID()}));
      await db.transaction(async trx=>{await trx('uts_business_records').insert(customers.map(c=>({id:c.id,kind:'customers',data:JSON.stringify({name:c.name,status:'Active'})})));await trx('uts_customers').insert(customers);});
      let queries=0;const observe=()=>queries++;db.on('query',observe);let r;try{r=await report({type:'summary',pageSize:'100'});}finally{db.removeListener('query',observe);}
      assert.equal(section(r,'customers').rows.length,100);assert.ok(queries<35,'Summary query count is bounded independently of 100 customer rows');
      const {customerFinanceForCustomers}=await import('../src/services/customer-finance.service.js');const actor=await db('uts_users').where({email:'admin@example.test'}).first();const batch=await customerFinanceForCustomers(db,[c.id],actor);const normal=await finance(c);for(const key of Object.keys(batch.get(c.id)!))assert.equal((batch.get(c.id) as any)[key],normal[key]);
    });
    await t.test('D1: bounded section pagination is independent, authorized and ignored by complete exports',async()=>{
      const buyer2=await buyer();
      for(let i=0;i<34;i++)await saved(await request('advances',{customerId:buyer2.id,date:'2020-01-01',amount:'0.01',clientRequestId:randomUUID()}));
      const filters={type:'statement',customerId:buyer2.id,pagination:JSON.stringify({account:{page:2,pageSize:10},advances:{page:3,pageSize:5}})};
      const r=await report(filters);assert.equal(section(r,'account').page,2);assert.equal(section(r,'account').rows.length,10);assert.equal(section(r,'advances').page,3);assert.equal(section(r,'advances').rows.length,5);assert.equal(section(r,'receipts').page,1);assert.equal(section(r,'receipts').total,0);assert.equal(r.summary.accountBalance,'100000.34');
      for(const value of ['{broken',JSON.stringify({unknown:{page:1,pageSize:10}}),JSON.stringify({account:{page:0,pageSize:10}}),JSON.stringify({account:{page:2,pageSize:101}})])assert.equal((await invoke(cookie,'reports/financial?'+new URLSearchParams({...filters,pagination:value}))).status,400);
      const scoped=await report({...filters,firmId:firm.id,type:'settlement',pagination:JSON.stringify({bills:{page:2,pageSize:1},allocations:{page:1,pageSize:5}})},employeeSession);assert.equal(section(scoped,'bills').total,0);assert.ok(!JSON.stringify(scoped).includes(secondFirm.id));
      const {response,bytes}=await exportFile(filters,'xlsx');assert.equal(response.status,200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);assert.equal(workbook.getWorksheet('account')!.rowCount,41);assert.equal(workbook.getWorksheet('advances')!.rowCount,39);
    });
    await t.test('D3: authorized firm metadata survives empty results in API, PDF and native XLSX',async()=>{
      const buyer2=await buyer();
      for(const [owner,session]of [[firm,cookie],[secondFirm,cookie],[firm,employeeSession]]){
        const filters={type:'statement',customerId:buyer2.id,firmId:owner.id};const r=await report(filters,session);assert.deepEqual(r.firm,{id:owner.id,name:owner.name});assert.equal(section(r,'bills').total,0);assert.equal(r.scope,'Authorized firm-specific detail');
        const pdf=await exportFile(filters,'pdf',session);assert.equal(pdf.response.status,200);const text=pdfText(pdf.bytes);assert.ok(text.includes(owner.id));assert.ok(text.includes(owner.name));
        const excel=await exportFile(filters,'xlsx',session);assert.equal(excel.response.status,200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(excel.bytes);const meta=new Map();workbook.getWorksheet('Report')!.eachRow(row=>meta.set(row.getCell(1).value,row.getCell(2).value));assert.equal(meta.get('Firm'),owner.name);assert.equal(meta.get('Firm ID'),owner.id);
        if(session===employeeSession){assert.ok(!text.includes(secondFirm.id));let values='';workbook.eachSheet(sheet=>sheet.eachRow(row=>values+=JSON.stringify(row.values)));assert.ok(!values.includes(secondFirm.id));assert.ok(!values.includes(secondFirm.name));assert.ok(!workbook.getWorksheet('receipts'));}
      }
      const denied=await invoke(employeeSession,'reports/financial?'+new URLSearchParams({type:'statement',customerId:buyer2.id,firmId:secondFirm.id}));assert.equal(denied.status,403);assert.ok(!JSON.stringify(denied.body).includes(secondFirm.name));
      for(const format of ['pdf','xlsx'])assert.equal((await exportFile({type:'statement',customerId:buyer2.id,firmId:secondFirm.id},format,employeeSession)).response.status,403);
      const global=await report({type:'statement',customerId:buyer2.id});assert.equal(global.firm,null);assert.equal(global.scope,'All-firm totals; authorized details only');
      const nonempty=await report({type:'settlement',customerId:c.id,firmId:firm.id},employeeSession);assert.deepEqual(nonempty.firm,{id:firm.id,name:firm.name});assert.ok(!JSON.stringify(nonempty).includes(foreign.transactionId));
    });
    await t.test('large indexed dataset is paged and decimal-safe; exports do not truncate',async()=>{
      const buyer2=await buyer(),baseAdvance={customer_id:buyer2.id,entry_date:'2020-02-01',amount:'0.01',remarks:'Large fixture'};
      for(let i=0;i<6;i++)await db('uts_advances').insert(Array.from({length:100},()=>({id:randomUUID(),...baseAdvance})));
      const queries:any[]=[];const observe=(q:any)=>queries.push(q.sql);db.on('query',observe);let r;try{r=await report({type:'account',customerId:buyer2.id,page:'5',pageSize:'25'});}finally{db.removeListener('query',observe);}
      assert.equal(section(r,'account').total,601);assert.equal(section(r,'account').rows.length,25);assert.equal(r.summary.accountBalance,'100006.00');assert.ok(queries.some(q=>/limit \?/i.test(q)));assert.ok(queries.length<35,'Query count stays bounded by page, not number of movements');
      const {response,bytes}=await exportFile({type:'account',customerId:buyer2.id},'xlsx');assert.equal(response.status,200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);assert.equal(workbook.getWorksheet('account')!.rowCount,607);
      const plans=await db.raw('EXPLAIN SELECT id FROM uts_advances WHERE customer_id=? AND deleted_at IS NULL ORDER BY entry_date,id LIMIT 25',[buyer2.id]);assert.ok(plans[0][0].possible_keys?.includes('customer_id'));
    });
  } finally {
    if(server)await new Promise<void>((done,reject)=>server!.close(e=>e?reject(e):done()));
    await closeDatabase?.();await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await admin.end();
    await new Promise<void>(done=>mock.close(()=>done()));await rm(directory,{recursive:true,force:true});
  }
});
