import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import {preview} from 'vite';
import {chromium,expect} from '@playwright/test';
import {pdfText} from '../server/tests/pdf-text.ts';
const testPort=Number(process.env.COMMERCIAL_TEST_PORT||5199);
const directory=await mkdtemp(join(tmpdir(),'uts-commercial-grid-test-'));
const databaseName='uts_commercial_grid_test_'+randomBytes(6).toString('hex');
Object.assign(process.env,{NODE_ENV:'test',FRONTEND_ORIGIN:`http://127.0.0.1:${testPort}`,PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex'),OCR_MODE:'external',OCR_URL:'http://127.0.0.1:1',OCR_API_TOKEN:randomBytes(32).toString('hex')});
const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
const admin=await mysql.createConnection({...credentials,database:undefined});
let api:any,vite:any,browser:any,closeDatabase:any;
try{
 await admin.query('CREATE DATABASE `'+databaseName+'` CHARACTER SET utf8mb4');
 const database=await import('../server/src/database/knex.ts');closeDatabase=database.closeDatabase;
 await (await import('../server/src/services/installation.service.ts')).installApplication(credentials);
 const {app}=await import('../server/src/app.ts');api=app.listen(0,'127.0.0.1');await new Promise<void>(r=>api.once('listening',r));
 const origin='http://127.0.0.1:'+api.address().port;
 const setup=await fetch(origin+'/api/v1/auth/setup',{method:'POST',headers:{'Content-Type':'application/json','X-Installation-Key':process.env.INSTALLATION_SECRET!},body:JSON.stringify({name:'Synthetic Paper Admin',email:'paper@example.test',password:'Synthetic-test-123'})});assert.equal(setup.status,201);
 const cookie=setup.headers.get('set-cookie')!.split(';')[0];
 const request=async(path:string,body?:unknown,method='GET',session=cookie)=>{const response=await fetch(origin+'/api/v1/'+path,{method,headers:{Cookie:session,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const bytes=Buffer.from(await response.arrayBuffer());let data:any;try{data=JSON.parse(bytes.toString());}catch{}return {status:response.status,data,bytes,headers:response.headers};};
 const b=(path:string,body?:unknown,method='GET',session=cookie)=>request('business/'+path,body,method,session);
 const create=async(name:string)=>{const r=await b('records/firms',{name,address:'Do not repeat on letter pad'},'POST');assert.equal(r.status,201);return r.data.record;};
 const firm=await create('Synthetic paper firm'),other=await create('Other synthetic paper firm');
 const payload=(owner=firm)=>({clientRequestId:randomUUID(),firmId:owner.id,firm:owner.name,customer:'Synthetic paper buyer',date:'2026-12-28',po:'PO-SYNTHETIC-'+owner.id,poDate:'2026-12-12',items:[{description:'Synthetic grid item',quantity:'2',price:'100.00',tax:'36.00',taxRate:'18'}],remarks:'Saved details only'});

 const third=await create('Third synthetic paper firm'),owners=[firm,other,third],saved:any[]=[];const db=await database.getDatabase();
 for(const owner of owners){
  const created=await b('records/bills',payload(owner),'POST');assert.equal(created.status,201,JSON.stringify(created.data));const bill=created.data.record;
  const links=await db('uts_transaction_documents').where({transaction_id:bill.transactionId});const invoice=links.find((l:any)=>l.kind==='invoices');
  const original=await b('documents/pdf?ids='+bill.id+'&selection=original');assert.equal(original.status,200);
  const invoiceOriginal=await b('documents/pdf?ids='+invoice.document_id+'&selection=original');assert.equal(invoiceOriginal.status,200);
  const dc=links.find((l:any)=>l.kind==='delivery-challans');const dcPdf=await b('documents/pdf?ids='+dc.document_id);assert.equal(dcPdf.status,200);
  saved.push({owner,bill,invoice:invoice.document_id,original:original.bytes,invoiceOriginal:invoiceOriginal.bytes,dc:dc.document_id,dcPdf:dcPdf.bytes});
 }
 const snapshots=await db('uts_document_print_snapshots').orderBy('id'),numbers=await db('uts_document_numbers').orderBy('document_id');
 for(const [i,item]of saved.entries()){
  const preferences=(await b('settings/'+item.owner.id)).data.settings;
  preferences.templates.bills={...(preferences.templates.bills||{}),printMedium:'preprinted',documentLayout:'bordered-v1'};
  preferences.templates['delivery-challans']={...(preferences.templates['delivery-challans']||{}),printMedium:i===1?'designed':'preprinted',documentLayout:'bordered-v1'};
  preferences.templates.invoices={...(preferences.templates.invoices||{}),printMedium:i===1?'preprinted':'designed',documentLayout:'bordered-v1'};
  assert.equal((await b('settings/'+item.owner.id,preferences,'PUT')).status,200);
  const billPdf=await b('documents/pdf?ids='+item.bill.id);assert.equal(billPdf.status,200);assert.equal(billPdf.headers.get('x-print-preservation'),'layout-copy');
  const billText=pdfText(billPdf.bytes);for(const value of ['Detail of Items','Synthetic grid item','200.00','36.00','236.00','GST 18%'])assert.ok(billText.includes(value),value);assert.ok(!billText.includes(item.owner.name));
  const invoicePdf=await b('documents/pdf?ids='+item.invoice);assert.equal(invoicePdf.status,200);const text=pdfText(invoicePdf.bytes);
  for(const value of ['SALES TAX INVOICE','Bill No: '+item.bill.number,'200.00','36.00','236.00','18%'])assert.ok(text.includes(value),value);assert.ok(!text.includes('Synthetic grid item'));assert.ok(!text.includes('Withholding'));
  assert.equal(text.includes(item.owner.name),i!==1,'Saved paper choice respected');
  assert.deepEqual((await b('documents/pdf?ids='+item.bill.id+'&selection=original')).bytes,item.original);
  assert.deepEqual((await b('documents/pdf?ids='+item.invoice+'&selection=original')).bytes,item.invoiceOriginal);
  const dcPdf=await b('documents/pdf?ids='+item.dc);assert.equal(dcPdf.status,200);assert.equal(dcPdf.headers.get('x-print-preservation'),'layout-copy');const dcText=pdfText(dcPdf.bytes);
  for(const value of ['DELIVERY CHALLAN','PO-SYNTHETIC-'+item.owner.id,'12-12-2026','Synthetic grid item','Name of items','Qty.'])assert.ok(dcText.includes(value),value);
  for(const value of ['236.00','200.00','36.00','GST','Currency:','Grand total'])assert.ok(!dcText.includes(value),value);
  assert.equal(dcText.includes(item.owner.name),i===1);assert.deepEqual((await b('documents/pdf?ids='+item.dc+'&selection=original')).bytes,item.dcPdf);
 }
 const draft={...payload(),previewBillNumber:'SCREEN-BILL-30450'};
 const unsaved=await b('editor/preview?kind=invoices',draft,'POST');assert.equal(unsaved.status,200);assert.equal(unsaved.headers.get('x-document-layout'),'bordered-v1');assert.ok(pdfText(unsaved.bytes).includes('Bill No: SCREEN-BILL-30450'));
 const existing=await b('editor/preview?kind=invoices&documentId='+saved[0].bill.id,draft,'POST');assert.equal(existing.status,200);assert.ok(pdfText(existing.bytes).includes('Bill No: '+saved[0].bill.number));assert.ok(!pdfText(existing.bytes).includes('SCREEN-BILL-30450'));
 const crossed=await b('editor/preview?kind=invoices&documentId='+saved[1].bill.id,draft,'POST');assert.equal(crossed.status,403);
 assert.deepEqual(await db('uts_document_numbers').orderBy('document_id'),numbers,'Previews never allocate numbers');assert.deepEqual(await db('uts_document_print_snapshots').orderBy('id'),snapshots,'Output preference never rewrites saved history');
 const user=await b('users',{name:'Restricted grid employee',email:'grid-denied@example.test',password:'Synthetic-employee-123',role:'employee',active:true,firms:[{firmId:other.id,permissions:['read','print','export']}],modules:{transactions:['view'],settings:['view']}},'POST');assert.equal(user.status,201);
 const login=await fetch(origin+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'grid-denied@example.test',password:'Synthetic-employee-123'})});const employee=login.headers.get('set-cookie')!.split(';')[0];assert.equal((await b('documents/pdf?ids='+saved[0].invoice,undefined,'GET',employee)).status,403);
 const dcDenied=await b('documents/pdf?ids='+saved[0].dc,undefined,'GET',employee);assert.equal(dcDenied.status,403);
 console.log('PASS real API: all three firms, both formats, saved/unsaved canonical Bill references, exact values, paper modes, originals/history, DC originals, no DC financial disclosure and firm restrictions');
 vite=await preview({preview:{host:'127.0.0.1',port:testPort,strictPort:true,proxy:{'/api':{target:origin,changeOrigin:false}}}});
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});const context=await browser.newContext({viewport:{width:1440,height:1000}});const [name,...value]=cookie.split('=');await context.addCookies([{name,value:value.join('='),domain:'127.0.0.1',path:'/api',httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();page.on('dialog',d=>void d.accept());
 await page.goto(vite.resolvedUrls.local[0]+'#/settings');await page.getByRole('button',{name:'Document templates',exact:true}).click();await expect(page.getByLabel('Bill document format',{exact:true})).toHaveValue('bordered-v1');await expect(page.getByLabel('Invoice document format',{exact:true})).toHaveValue('bordered-v1');await expect(page.getByLabel('Delivery Challan document format',{exact:true})).toHaveValue('bordered-v1');
 await page.getByLabel('Invoice document format',{exact:true}).selectOption('assigned');await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByText('Settings saved.',{exact:true})).toBeVisible();await page.getByLabel('Invoice document format',{exact:true}).selectOption('bordered-v1');await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByText('Settings saved.',{exact:true})).toBeVisible();await page.reload();await page.getByRole('button',{name:'Document templates',exact:true}).click();await expect(page.getByLabel('Invoice document format',{exact:true})).toHaveValue('bordered-v1');
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?editor=transaction&id='+saved[0].bill.id,{waitUntil:'domcontentloaded'});await expect(page.getByLabel('Transaction Date',{exact:true})).toHaveValue('28-12-2026');await expect(page.getByLabel('PO Date',{exact:true})).toHaveValue('12-12-2026');
 const dateRequest=page.waitForRequest(r=>r.url().includes('/editor/preview?kind=bills')&&r.method()==='POST'&&r.postDataJSON().date==='2026-12-29');
 await page.getByLabel('Transaction Date',{exact:true}).fill('29-12-2026');await dateRequest;await expect(page.getByLabel('Transaction Date',{exact:true})).toHaveValue('29-12-2026');
 await page.getByLabel('Transaction Date',{exact:true}).fill('29-02-2025');await expect(page.getByLabel('Transaction Date',{exact:true})).toHaveAttribute('aria-invalid','true');
 const restored=page.waitForResponse(r=>r.url().includes('/editor/preview?kind=bills')&&r.request().postDataJSON().date==='2026-12-28'&&r.status()===200);
 await page.getByLabel('Transaction Date',{exact:true}).fill('2026-12-28');await restored;await expect(page.getByLabel('Transaction Date',{exact:true})).toHaveValue('28-12-2026');
 await page.getByRole('button',{name:'Preview',exact:true}).click();await expect(page.getByText(/Bordered itemized Bill on preprinted letter pad/)).toBeVisible();
 const response=page.waitForResponse(r=>r.url().includes('/editor/preview?kind=invoices')&&r.status()===200);await page.getByRole('button',{name:'Invoice',exact:true}).click();const pdf=await response;assert.ok(pdfText(Buffer.from(await pdf.body())).includes('Bill No: '+saved[0].bill.number));await expect(page.getByText(/Bordered sales-tax summary on plain paper/)).toBeVisible();
 await page.getByRole('button',{name:'Delivery Challan',exact:true}).click();await expect(page.getByText(/Bordered Delivery Challan on preprinted letter pad/)).toBeVisible();
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?tab=transactions');await expect(page.getByRole('cell',{name:'28-12-2026',exact:true}).first()).toBeVisible();
 assert.equal((await b('records/'+saved[0].bill.id)).data.record.date,'2026-12-28','Editing preview never rewrites saved dates');
 await mkdir('artifacts/commercial-grid',{recursive:true});await page.screenshot({path:'artifacts/commercial-grid/editor-invoice.png'});
 // Reference-format regression: only the first synthetic firm opts in.
 const otherBefore=(await b('settings/'+saved[1].owner.id)).data.settings,reference=(await b('settings/'+firm.id)).data.settings;
 for(const kind of ['bills','invoices'])reference.templates[kind]={...reference.templates[kind],documentLayout:'reference-v1'};
 assert.equal((await b('settings/'+firm.id,reference,'PUT')).status,200);
 for(const preprinted of [true,false]){
  const current=(await b('settings/'+firm.id)).data.settings;
  for(const kind of ['bills','invoices'])current.templates[kind].printMedium=preprinted?'preprinted':'designed';
  assert.equal((await b('settings/'+firm.id,current,'PUT')).status,200);
  for(const [kind,documentId]of [['bills',saved[0].bill.id],['invoices',saved[0].invoice]]){
   const pdf=await b('documents/pdf?ids='+documentId);assert.equal(pdf.status,200);const t=pdfText(pdf.bytes);
   for(const value of ['SELLER','BUYER',firm.name,'200.00','36.00','236.00',kind==='bills'?'BILL':'SALE INVOICE'])assert.ok(t.includes(value),value);
   assert.equal(t.split(firm.name).length-1,preprinted?1:2);
   assert.equal(t.includes('Synthetic grid item'),kind==='bills');
   const preview=await b('editor/preview?kind='+kind,{...payload(),previewBillNumber:'REFERENCE-SCREEN-BILL'},'POST');assert.equal(preview.status,200);assert.equal(preview.headers.get('x-document-layout'),'reference-v1');
  }
 }
 assert.deepEqual((await b('documents/pdf?ids='+saved[0].bill.id+'&selection=original')).bytes,saved[0].original);
 assert.deepEqual((await b('documents/pdf?ids='+saved[0].invoice+'&selection=original')).bytes,saved[0].invoiceOriginal);
 assert.deepEqual((await b('settings/'+saved[1].owner.id)).data.settings,otherBefore);
 assert.deepEqual(await db('uts_document_print_snapshots').orderBy('id'),snapshots);
 assert.deepEqual(await db('uts_document_numbers').orderBy('document_id'),numbers);
 assert.equal((await b('documents/pdf?ids='+saved[0].invoice,undefined,'GET',employee)).status,403);
 await page.goto(vite.resolvedUrls.local[0]+'#/settings');await page.getByRole('button',{name:'Document templates',exact:true}).click();
 await expect(page.getByLabel('Bill document format',{exact:true})).toHaveValue('reference-v1');
 await expect(page.getByLabel('Invoice document format',{exact:true})).toHaveValue('reference-v1');
 await page.getByLabel('Bill printing paper',{exact:true}).selectOption('preprinted');
 const top=page.getByLabel('Bill top blank space (mm)',{exact:true});await expect(top).not.toHaveAttribute('max','65');await top.fill('80');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByText('Settings saved.',{exact:true})).toBeVisible();
 await page.reload();await page.getByRole('button',{name:'Document templates',exact:true}).click();await expect(page.getByLabel('Bill top blank space (mm)',{exact:true})).toHaveValue('80');
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?editor=transaction&id='+saved[0].bill.id);await page.getByRole('button',{name:'Preview',exact:true}).click();await expect(page.getByText(/Seller \/ Buyer Bill on preprinted letter pad/)).toBeVisible();
 const invoiceResponse=page.waitForResponse(r=>r.url().includes('/editor/preview?kind=invoices')&&r.status()===200);await page.getByRole('button',{name:'Invoice',exact:true}).click();const invoiceBody=await invoiceResponse;assert.ok(pdfText(Buffer.from(await invoiceBody.body())).includes('SALE INVOICE'));await expect(page.getByText(/Seller \/ Buyer Sale Invoice on plain paper/)).toBeVisible();
 await mkdir('artifacts/ak-reference-implementation',{recursive:true});await page.screenshot({path:'artifacts/ak-reference-implementation/editor-invoice.png'});
 // Firm-wide settings survive save/reload and cannot vary between document kinds.
 const profiles=[{minimumRows:15,rowHeightMm:6},{minimumRows:12,rowHeightMm:7},{minimumRows:10,rowHeightMm:8}];
 for(const [i,owner]of owners.entries()){
  const before=(await b('settings/'+owner.id)).data.settings;
  assert.equal((await b('settings/'+owner.id,{...before,tableRows:profiles[i]},'PUT')).status,200);
  assert.deepEqual((await b('settings/'+owner.id)).data.settings.tableRows,profiles[i]);
  assert.equal((await b('settings/'+owner.id,{...before,tableRows:{minimumRows:31,rowHeightMm:6}},'PUT')).status,400);
  assert.deepEqual((await b('settings/'+owner.id)).data.settings.tableRows,profiles[i]);
  assert.equal((await b('settings/'+owner.id,{...before,tableRows:profiles[i]},'PUT',employee)).status,403);
 }
 await page.goto(vite.resolvedUrls.local[0]+'#/settings');await page.getByRole('button',{name:'Document templates',exact:true}).click();
 await expect(page.getByLabel('Minimum table rows',{exact:true})).toHaveValue('15');await expect(page.getByLabel('Table row height (mm)',{exact:true})).toHaveValue('6');
 await page.getByLabel('Minimum table rows',{exact:true}).fill('12');await page.getByLabel('Table row height (mm)',{exact:true}).fill('7');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByText('Settings saved.',{exact:true})).toBeVisible();
 await page.reload();await page.getByRole('button',{name:'Document templates',exact:true}).click();await expect(page.getByLabel('Minimum table rows',{exact:true})).toHaveValue('12');await expect(page.getByLabel('Table row height (mm)',{exact:true})).toHaveValue('7');
 assert.deepEqual((await b('settings/'+other.id)).data.settings.tableRows,profiles[1]);
 assert.deepEqual((await b('documents/pdf?ids='+saved[0].bill.id+'&selection=original')).bytes,saved[0].original);assert.deepEqual(await db('uts_document_print_snapshots').orderBy('id'),snapshots);assert.deepEqual(await db('uts_document_numbers').orderBy('document_id'),numbers);
 const untouched0=(await b('settings/'+firm.id)).data.settings,untouched2=(await b('settings/'+third.id)).data.settings;
 for(const preprinted of [true,false]){
  const settings=(await b('settings/'+other.id)).data.settings;
  for(const kind of ['bills','invoices','delivery-challans'])settings.templates[kind]={...settings.templates[kind],documentLayout:'umer-v1',printMedium:preprinted?'preprinted':'designed'};
  assert.equal((await b('settings/'+other.id,settings,'PUT')).status,200);
  for(const [kind,doc]of [['bills',saved[1].bill.id],['invoices',saved[1].invoice],['delivery-challans',saved[1].dc]]){
   const response=await b('documents/pdf?ids='+doc);assert.equal(response.status,200);const text=pdfText(response.bytes);assert.ok(text.includes('Customer Name'));assert.equal(text.includes(other.name),!preprinted);
   if(kind==='delivery-challans'){assert.ok(!text.includes('236.00')&&!text.includes('Subtotal'));}else for(const value of ['Subtotal (PKR)','GST 18% (PKR)','Grand Total (PKR)','200.00','36.00','236.00'])assert.ok(text.includes(value),value);
   const preview=await b('editor/preview?kind='+kind,{...payload(other),previewBillNumber:'UMER-SCREEN-BILL'},'POST');assert.equal(preview.status,200);assert.equal(preview.headers.get('x-document-layout'),'umer-v1');
  }
 }
 assert.deepEqual((await b('documents/pdf?ids='+saved[1].bill.id+'&selection=original')).bytes,saved[1].original);assert.deepEqual((await b('documents/pdf?ids='+saved[1].invoice+'&selection=original')).bytes,saved[1].invoiceOriginal);
 assert.deepEqual((await b('settings/'+firm.id)).data.settings,untouched0);assert.deepEqual((await b('settings/'+third.id)).data.settings,untouched2);assert.deepEqual(await db('uts_document_print_snapshots').orderBy('id'),snapshots);assert.deepEqual(await db('uts_document_numbers').orderBy('document_id'),numbers);
 assert.equal((await b('documents/pdf?ids='+saved[1].bill.id,undefined,'GET',employee)).status,200,'Employee explicitly authorized for this firm may print');
 const deniedUmer=await b('users',{name:'Other firm only',email:'umer-denied@example.test',password:'Synthetic-employee-123',role:'employee',active:true,firms:[{firmId:third.id,permissions:['read','print']}],modules:{transactions:['view']}},'POST');assert.equal(deniedUmer.status,201);
 const deniedLogin=await fetch(origin+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'umer-denied@example.test',password:'Synthetic-employee-123'})});assert.equal(deniedLogin.status,200);const deniedCookie=deniedLogin.headers.get('set-cookie')!.split(';')[0];assert.equal((await b('documents/pdf?ids='+saved[1].bill.id,undefined,'GET',deniedCookie)).status,403);
 await page.getByRole('button',{name:'Configure firm',exact:true}).click();await page.getByRole('option',{name:other.name,exact:true}).click();await expect(page.getByLabel('Bill document format',{exact:true})).toHaveValue('umer-v1');await expect(page.getByLabel('Minimum table rows',{exact:true})).toHaveValue('12');await expect(page.getByLabel('Table row height (mm)',{exact:true})).toHaveValue('7');
 await page.getByLabel('Bill printing paper',{exact:true}).selectOption('preprinted');await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByText('Settings saved.',{exact:true})).toBeVisible();
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?editor=transaction&id='+saved[1].bill.id);await page.getByRole('button',{name:'Preview',exact:true}).click();await expect(page.getByText(/Monochrome boxed Bill on preprinted letter pad/)).toBeVisible();
 console.log('PASS Umer layout API/browser: all document kinds and papers, boxed details, horizontal totals, correct metadata, other firms/originals unchanged, restricted access denied and compiled preview UI');
 console.log('PASS firm row profiles: three independent firm settings, bounds, restricted writes denied, GUI save/reload, originals and numbering unchanged');
 console.log('PASS reference API/browser: two paper modes, Seller/Buyer, correct titles/tables, header suppression, save/reload, 80 mm margin, exact originals, no numbering/history changes, other firms unchanged and restricted user denied');
 console.log('PASS compiled Chrome UI: DD-MM-YYYY date entry, invalid leap dates, ISO paste/payloads, grid display and unchanged saved dates; format selector save/reload, itemized Bill, tax-summary Invoice and correct linked Bill reference');
}finally{
 if(browser)await browser.close();if(vite)await new Promise<void>(r=>vite.httpServer.close(()=>r()));if(api)await new Promise<void>(r=>api.close(()=>r()));if(closeDatabase)await closeDatabase();
 await admin.query('DROP DATABASE IF EXISTS `'+databaseName+'`');await admin.end();await rm(directory,{recursive:true,force:true});
}
