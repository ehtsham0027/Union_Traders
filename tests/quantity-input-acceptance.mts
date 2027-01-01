import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import {preview} from 'vite';
import {chromium,expect} from '@playwright/test';
const directory=await mkdtemp(join(tmpdir(),'uts-section-tax-dropdown-')),databaseName='uts_section_tax_dropdown_'+randomBytes(6).toString('hex'),port=Number(process.env.SECTION_TAX_TEST_PORT||5214);
Object.assign(process.env,{NODE_ENV:'test',FRONTEND_ORIGIN:`http://127.0.0.1:${port}`,PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex'),OCR_MODE:'external',OCR_URL:'http://127.0.0.1:1',OCR_API_TOKEN:randomBytes(32).toString('hex')});
const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
const fixture={document:{type:'purchase_order',metadata:{supplier:'Synthetic Total Firm',customer:'Synthetic OCR Buyer',po_number:'SPLIT-PO',po_date:'01 Jan, 2027'},rows:[{description:'OCR goods',quantity:'1',price:'100',tax:'18',tax_percent:'18%'},{description:'OCR labor',quantity:'1',price:'100',tax:'16',tax_percent:'16%'},{description:'OCR inferred labor',quantity:'1',price:'100.03',tax:'16.00'}],issues:[]},manual_review_required:true,auto_post_allowed:false};
const mock=createServer(async(req,res)=>{for await(const chunk of req){}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(fixture));});mock.listen(0,'127.0.0.1');await new Promise<void>(resolve=>mock.once('listening',resolve));process.env.OCR_URL='http://127.0.0.1:'+(mock.address() as any).port+'/ocr';
const admin=await mysql.createConnection({...credentials,database:undefined});let api:any,vite:any,browser:any,closeDatabase:any;
try{
 await admin.query('CREATE DATABASE `'+databaseName+'` CHARACTER SET utf8mb4');const database=await import('../server/src/database/knex.ts');closeDatabase=database.closeDatabase;await(await import('../server/src/services/installation.service.ts')).installApplication(credentials);const{app}=await import('../server/src/app.ts');api=app.listen(0,'127.0.0.1');await new Promise<void>(r=>api.once('listening',r));const origin='http://127.0.0.1:'+api.address().port;
 const setup=await fetch(origin+'/api/v1/auth/setup',{method:'POST',headers:{'Content-Type':'application/json','X-Installation-Key':process.env.INSTALLATION_SECRET!},body:JSON.stringify({name:'Synthetic Total Admin',email:'total@example.test',password:'Synthetic-test-123'})});assert.equal(setup.status,201);const cookie=setup.headers.get('set-cookie')!.split(';')[0];
 const request=async(path:string,body:any)=>{const r=await fetch(origin+'/api/v1/business/'+path,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});return{status:r.status,body:await r.json()};};
 const firm=await request('records/firms',{name:'Synthetic Total Firm'});assert.equal(firm.status,201);const db=await database.getDatabase(),before=await db('uts_business_records').count({n:'*'}).first();
 for(let i=1;i<=12;i++){const product=await request('records/products',{name:'Dropdown product '+String(i).padStart(2,'0'),price:100});assert.equal(product.status,201);}
 vite=await preview({preview:{host:'127.0.0.1',port,strictPort:true,proxy:{'/api':{target:origin,changeOrigin:false}}}});browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});const context=await browser.newContext({viewport:{width:1440,height:1100}}),[name,...parts]=cookie.split('=');await context.addCookies([{name,value:parts.join('='),domain:'127.0.0.1',path:'/api',httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();page.on('dialog',d=>void d.accept());
 await page.goto(vite.resolvedUrls.local[0]+'#/transactions?editor=transaction');
 await page.getByRole('button',{name:'Add line',exact:true}).click();await page.getByRole('button',{name:'Add work line',exact:true}).click();
 for(const i of [1,2]){const qty=page.getByLabel(`Line ${i} quantity`,{exact:true});await expect(qty).toHaveAttribute('step','1');await qty.fill('1');await qty.press('ArrowUp');await expect(qty).toHaveValue('2');await qty.press('ArrowDown');await expect(qty).toHaveValue('1');const width=await qty.evaluate(el=>el.getBoundingClientRect().width);assert.ok(width>=75,'Qty input wider than previous narrow column: '+width);}
 await mkdir('artifacts/quantity-input',{recursive:true});await page.screenshot({path:'artifacts/quantity-input/quantity-input.png'});console.log('PASS goods and works quantities increment/decrement by 1, wider inputs at desktop.');
}finally{await new Promise<void>(r=>mock.close(()=>r()));if(browser)await browser.close();if(vite)await new Promise<void>(r=>vite.httpServer.close(()=>r()));if(api)await new Promise<void>(r=>api.close(()=>r()));if(closeDatabase)await closeDatabase();await admin.query('DROP DATABASE IF EXISTS `'+databaseName+'`');await admin.end();await rm(directory,{recursive:true,force:true});}
