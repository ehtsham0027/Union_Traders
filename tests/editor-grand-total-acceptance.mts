import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import {preview} from 'vite';
import {chromium,expect} from '@playwright/test';
const directory=await mkdtemp(join(tmpdir(),'uts-editor-total-')),databaseName='uts_editor_total_'+randomBytes(6).toString('hex'),port=Number(process.env.EDITOR_TOTAL_TEST_PORT||5210);
Object.assign(process.env,{NODE_ENV:'test',FRONTEND_ORIGIN:`http://127.0.0.1:${port}`,PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex'),OCR_MODE:'external',OCR_URL:'http://127.0.0.1:1',OCR_API_TOKEN:randomBytes(32).toString('hex')});
const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
const admin=await mysql.createConnection({...credentials,database:undefined});let api:any,vite:any,browser:any,closeDatabase:any;
try{
 await admin.query('CREATE DATABASE `'+databaseName+'` CHARACTER SET utf8mb4');const database=await import('../server/src/database/knex.ts');closeDatabase=database.closeDatabase;await(await import('../server/src/services/installation.service.ts')).installApplication(credentials);const{app}=await import('../server/src/app.ts');api=app.listen(0,'127.0.0.1');await new Promise<void>(r=>api.once('listening',r));const origin='http://127.0.0.1:'+api.address().port;
 const setup=await fetch(origin+'/api/v1/auth/setup',{method:'POST',headers:{'Content-Type':'application/json','X-Installation-Key':process.env.INSTALLATION_SECRET!},body:JSON.stringify({name:'Synthetic Total Admin',email:'total@example.test',password:'Synthetic-test-123'})});assert.equal(setup.status,201);const cookie=setup.headers.get('set-cookie')!.split(';')[0];
 const request=async(path:string,body:any)=>{const r=await fetch(origin+'/api/v1/business/'+path,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});return{status:r.status,body:await r.json()};};
 const firm=await request('records/firms',{name:'Synthetic Total Firm'});assert.equal(firm.status,201);const db=await database.getDatabase(),before=await db('uts_business_records').count({n:'*'}).first();
 const blank={description:'',quantity:'1',price:'0',tax:'0.00',taxRate:'18'};
 for(const description of ['', '   ',undefined]){const r=await request('editor/calculate',{items:[{...blank,description}]});assert.equal(r.status,200);assert.equal(r.body.subtotal,'0.00');assert.equal(r.body.taxTotal,'0.00');assert.equal(r.body.amount,'0.00');}
 const decimal=await request('editor/calculate',{items:[{...blank,price:'100.25',tax:'18.05'}]});assert.equal(decimal.status,200);assert.equal(decimal.body.amount,'118.30');
 for(const patch of [{price:'1.001'},{quantity:'-1'},{quantity:''},{tax:'1',price:'100'},{taxRate:'101'}])assert.equal((await request('editor/calculate',{items:[{...blank,...patch}]})).status,400);
 const invalidSave={firm:'Synthetic Total Firm',firmId:firm.body.record.id,customer:'Unsaved buyer',date:'2026-12-31',items:[blank]};assert.equal((await request('records/bills',invalidSave)).status,400);assert.equal((await request('editor/preview?kind=bills',invalidSave)).status,400);assert.deepEqual(await db('uts_business_records').count({n:'*'}).first(),before);
 vite=await preview({preview:{host:'127.0.0.1',port,strictPort:true,proxy:{'/api':{target:origin,changeOrigin:false}}}});browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});const context=await browser.newContext({viewport:{width:1440,height:1000}}),[name,...parts]=cookie.split('=');await context.addCookies([{name,value:parts.join('='),domain:'127.0.0.1',path:'/api',httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();page.on('dialog',d=>void d.accept());
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?editor=transaction');const total=page.locator('.editor-grand-total strong'),status=page.locator('.editor-calculation-status');await expect(total).toHaveText('Rs. 0.00');await expect(status).toBeEmpty();
 await page.getByRole('button',{name:'Add line',exact:true}).click();await expect(total).toHaveText('Rs. 0.00');await expect(status).toBeEmpty();
 await page.getByLabel('Line 1 taxRate',{exact:true}).fill('18');await page.getByLabel('Line 1 price',{exact:true}).fill('100.25');await expect(total).toHaveText('Rs. 118.30');await expect(status).toBeEmpty();
 await page.getByLabel('Line 1 quantity',{exact:true}).fill('');await expect(total).toHaveText('Check amounts');assert.ok(!(await total.innerText()).includes('â'));await page.getByLabel('Line 1 quantity',{exact:true}).fill('1');await expect(total).toHaveText('Rs. 118.30');await expect(status).toBeEmpty();
 await mkdir('artifacts/editor-grand-total',{recursive:true});await page.screenshot({path:'artifacts/editor-grand-total/fixed.png'});assert.deepEqual(await db('uts_business_records').count({n:'*'}).first(),before);
 console.log('PASS real API and compiled browser: empty/unnamed rows show zero and exact totals, numeric/tax checks retained, save/preview reject blank descriptions, invalid amounts show readable fallback and recover; no business records created.');
}finally{if(browser)await browser.close();if(vite)await new Promise<void>(r=>vite.httpServer.close(()=>r()));if(api)await new Promise<void>(r=>api.close(()=>r()));if(closeDatabase)await closeDatabase();await admin.query('DROP DATABASE IF EXISTS `'+databaseName+'`');await admin.end();await rm(directory,{recursive:true,force:true});}
