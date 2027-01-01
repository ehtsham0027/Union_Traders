import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import {preview} from 'vite';
import {chromium,expect} from '@playwright/test';
const directory=await mkdtemp(join(tmpdir(),'uts-gst-inclusive-')),databaseName='uts_gst_inclusive_'+randomBytes(6).toString('hex'),port=Number(process.env.GST_TEST_PORT||5211);
Object.assign(process.env,{NODE_ENV:'test',FRONTEND_ORIGIN:`http://127.0.0.1:${port}`,PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex'),OCR_MODE:'external',OCR_URL:'http://127.0.0.1:1',OCR_API_TOKEN:randomBytes(32).toString('hex')});
const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
const admin=await mysql.createConnection({...credentials,database:undefined});let api:any,vite:any,browser:any,closeDatabase:any;
try{
 await admin.query('CREATE DATABASE `'+databaseName+'` CHARACTER SET utf8mb4');const database=await import('../server/src/database/knex.ts');closeDatabase=database.closeDatabase;await(await import('../server/src/services/installation.service.ts')).installApplication(credentials);const{app}=await import('../server/src/app.ts');api=app.listen(0,'127.0.0.1');await new Promise<void>(r=>api.once('listening',r));const origin='http://127.0.0.1:'+api.address().port;
 const setup=await fetch(origin+'/api/v1/auth/setup',{method:'POST',headers:{'Content-Type':'application/json','X-Installation-Key':process.env.INSTALLATION_SECRET!},body:JSON.stringify({name:'Synthetic Total Admin',email:'total@example.test',password:'Synthetic-test-123'})});assert.equal(setup.status,201);const cookie=setup.headers.get('set-cookie')!.split(';')[0];
 const request=async(path:string,body:any)=>{const r=await fetch(origin+'/api/v1/business/'+path,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});return{status:r.status,body:await r.json()};};
 const firm=await request('records/firms',{name:'Synthetic Total Firm'});assert.equal(firm.status,201);const db=await database.getDatabase(),before=await db('uts_business_records').count({n:'*'}).first();
 const inclusive={description:'GST inclusive product',quantity:'1',price:'100',tax:'15.25',taxRate:'18',taxInclusive:true};
 const calculated=await request('editor/calculate',{items:[inclusive]});assert.equal(calculated.status,200);assert.equal(calculated.body.subtotal,'84.75');assert.equal(calculated.body.taxTotal,'15.25');assert.equal(calculated.body.amount,'100.00');
 vite=await preview({preview:{host:'127.0.0.1',port,strictPort:true,proxy:{'/api':{target:origin,changeOrigin:false}}}});browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});const context=await browser.newContext({viewport:{width:1440,height:1000}}),[name,...parts]=cookie.split('=');await context.addCookies([{name,value:parts.join('='),domain:'127.0.0.1',path:'/api',httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();page.on('dialog',d=>void d.accept());
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?editor=transaction');const total=page.locator('.editor-grand-total strong'),status=page.locator('.editor-calculation-status');await expect(total).toHaveText('Rs. 0.00');
 await expect(page.getByRole('heading',{name:'Items',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Add line',exact:true}).click();
 const checkbox=page.getByRole('checkbox',{name:'Price includes GST'});await expect(checkbox).not.toBeChecked();
 await page.getByLabel('Line 1 taxRate',{exact:true}).fill('18');await page.getByLabel('Line 1 price',{exact:true}).fill('100');await expect(total).toHaveText('Rs. 118.00');
 await checkbox.check();await expect(total).toHaveText('Rs. 100.00');await expect(page.getByLabel('Line 1 tax',{exact:true})).toHaveValue('15.25');await expect(page.locator('.summary-row').first()).toContainText('84.75');await expect(status).toBeEmpty();
 await page.getByLabel('Line 1 quantity',{exact:true}).fill('3');await expect(total).toHaveText('Rs. 300.00');await expect(page.getByLabel('Line 1 tax',{exact:true})).toHaveValue('45.76');
 await checkbox.uncheck();await expect(total).toHaveText('Rs. 354.00');await checkbox.check();await page.getByLabel('Line 1 quantity',{exact:true}).fill('1');await expect(total).toHaveText('Rs. 100.00');
 const input={clientRequestId:crypto.randomUUID(),firmId:firm.body.record.id,firm:'Synthetic Total Firm',customer:'Synthetic GST Buyer',date:'2027-01-01',items:[inclusive]};
 const saved=await request('records/bills',input);assert.equal(saved.status,201,JSON.stringify(saved.body));const record=saved.body.record;assert.equal(record.subtotal,'84.75');assert.equal(record.taxTotal,'15.25');assert.equal(record.amount,'100.00');assert.equal(record.items[0].taxInclusive,true);
 for(const linked of saved.body.linkedDocuments){assert.equal(linked.amount,'100.00');assert.equal(linked.items[0].taxInclusive,true);}
 const lines=await db('uts_transaction_lines').where({transaction_id:record.transactionId});assert.equal(Number(lines[0].unit_price),100);assert.equal(Number(lines[0].tax_amount),15.25);assert.equal(Number(lines[0].line_total),100);
 const pdf=await fetch(origin+'/api/v1/business/editor/preview?kind=bills',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(input)});assert.equal(pdf.status,200,await pdf.clone().text());const {pdfText}=await import('../server/tests/pdf-text.ts');const text=pdfText(Buffer.from(await pdf.arrayBuffer()));assert.ok(text.includes('84.75'));assert.ok(text.includes('15.25'));assert.ok(text.includes('100.00'));
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?editor=transaction&id='+record.id);await page.reload();await expect(checkbox).toBeChecked();await expect(page.getByLabel('Line 1 price',{exact:true})).toHaveValue('100.00');await expect(total).toHaveText('Rs. 100.00');
 await mkdir('artifacts/gst-inclusive',{recursive:true});await page.screenshot({path:'artifacts/gst-inclusive/editor.png'});
 const updated=await fetch(origin+'/api/v1/business/records/'+record.id,{method:'PATCH',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({...input,version:record.version,items:[{...inclusive,quantity:'2',tax:'30.51'}]})});assert.equal(updated.status,200,await updated.clone().text());const edited=(await updated.json()).record;assert.equal(edited.amount,'200.00');assert.equal(edited.subtotal,'169.49');assert.equal(edited.taxTotal,'30.51');assert.equal(edited.items[0].taxInclusive,true);
 console.log('PASS inclusive GST: browser checkbox, mixed mode toggling, quantity edits, exact totals, API save/update, linked documents, canonical lines, PDF preview, and editor reload.');
}finally{if(browser)await browser.close();if(vite)await new Promise<void>(r=>vite.httpServer.close(()=>r()));if(api)await new Promise<void>(r=>api.close(()=>r()));if(closeDatabase)await closeDatabase();await admin.query('DROP DATABASE IF EXISTS `'+databaseName+'`');await admin.end();await rm(directory,{recursive:true,force:true});}
