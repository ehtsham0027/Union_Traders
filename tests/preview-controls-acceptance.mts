import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import {pdfText} from '../server/tests/pdf-text.ts';
import {responsePdfFilename,businessPdfFilename,pdfFilename} from '../server/src/shared/pdf-filename.ts';
import {chromium} from '@playwright/test';
import {preview} from 'vite';
const directory=await mkdtemp(join(tmpdir(),'uts-pdf-filename-test-'));
const databaseName='uts_pdf_filename_test_'+randomBytes(6).toString('hex');
Object.assign(process.env,{NODE_ENV:'test',FRONTEND_ORIGIN:'http://127.0.0.1:5199',PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex'),OCR_MODE:'external',OCR_URL:'http://127.0.0.1:1',OCR_API_TOKEN:randomBytes(32).toString('hex')});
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
 const payload=(owner=firm)=>({clientRequestId:randomUUID(),firmId:owner.id,firm:owner.name,customer:'Synthetic paper buyer',date:'2026-12-28',po:'',items:[{description:'Exact synthetic work',quantity:'1',price:'120.01',tax:'0.24'}],remarks:'Saved details only'});


 const bill=(await b('records/bills',payload(),'POST')).data.record;const db=await database.getDatabase();
 const linked=await db('uts_transaction_documents').where({transaction_id:bill.transactionId});
 const names:any[]=[];
 for(const link of linked){
  const record=JSON.parse((await db('uts_business_records').where({id:link.document_id}).first()).data);
  for(const inline of [true,false]){
   const r=await b('documents/pdf?ids='+link.document_id+'&inline='+inline);assert.equal(r.status,200);
   assert.equal(responsePdfFilename(r.headers.get('content-disposition')),businessPdfFilename(link.kind,record.number,firm.name));
   if(link.document_id!==record.number)assert.ok(!r.headers.get('content-disposition')!.includes(link.document_id));
  }
  const studio=await b('document-studio/documents/'+link.document_id+'/pdf?inline=false');assert.equal(studio.status,200);assert.equal(responsePdfFilename(studio.headers.get('content-disposition')),businessPdfFilename(link.kind,record.number,firm.name));
  const preview=await b('editor/preview?kind='+link.kind,payload(),'POST');assert.equal(preview.status,200);const previewName=responsePdfFilename(preview.headers.get('content-disposition'));assert.ok(previewName.endsWith('.pdf'));assert.ok(pdfText(preview.bytes).includes(previewName.slice(0,-4).split(' - ').at(-1)!));
  names.push({id:link.document_id,kind:link.kind,number:record.number});
 }
 const old=names.find(n=>n.id===bill.id)!;
 const original=await b('documents/pdf?ids='+bill.id+'&selection=original');assert.equal(original.status,200);
 const presentation=await b('records/'+bill.id+'/presentation',{number:'BILL/2026:0040',remarks:''},'PATCH');assert.equal(presentation.status,200,JSON.stringify(presentation.data));
 const current=await b('documents/pdf?ids='+bill.id);assert.equal(current.status,200);assert.equal(responsePdfFilename(current.headers.get('content-disposition')),firm.name+' - BILL-2026-0040.pdf');
 const historical=await b('document-studio/documents/'+bill.id+'/pdf?selection=original&inline=false');assert.equal(historical.status,200);assert.equal(responsePdfFilename(historical.headers.get('content-disposition')),firm.name+' - '+old.number+'.pdf');assert.deepEqual(historical.bytes,original.bytes);
 const combined=await b('documents/pdf?ids='+names.map(n=>n.id).join(','));assert.equal(combined.status,200);assert.equal(responsePdfFilename(combined.headers.get('content-disposition')),pdfFilename(names.map(n=>businessPdfFilename(n.kind,n.id===bill.id?'BILL-2026-0040':n.number,firm.name).slice(0,-4)).join('__')));
 const employee=await b('users',{name:'Synthetic denied employee',email:'denied@example.test',password:'Synthetic-denied-123',role:'employee',active:true,firms:[],modules:{transactions:['view']}},'POST');assert.equal(employee.status,201);
 const login=await fetch(origin+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'denied@example.test',password:'Synthetic-denied-123'})});const denied=login.headers.get('set-cookie')!.split(';')[0];
 const forbidden=await b('documents/pdf?ids='+bill.id,undefined,'GET',denied);assert.equal(forbidden.status,403);assert.equal(forbidden.headers.get('content-disposition'),null);
 console.log('PASS real API filenames: Bill/Invoice/DC, inline/export, preview, original/history, renamed numbers, combined output, denied firm access');
 const {createServer}=await import('vite');vite=await createServer({configFile:false,optimizeDeps:{entries:['src/business.ts']},server:{host:'127.0.0.1',port:5199,strictPort:true,watch:{ignored:['**/artifacts/**']},proxy:{'/api':{target:origin,changeOrigin:false}}},plugins:[{name:'synthetic-filename-page',configureServer(v){v.middlewares.use('/__filename',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body>Synthetic download verification</body></html>');});}}]});await vite.listen();
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});const context=await browser.newContext({acceptDownloads:true});const [name,...value]=cookie.split('=');await context.addCookies([{name,value:value.join('='),domain:'127.0.0.1',path:'/api',httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();
 await page.goto(vite.resolvedUrls.local[0]+'__filename',{waitUntil:'domcontentloaded'});
 const download=page.waitForEvent('download',{timeout:15000});await page.evaluate(async(id:string)=>{const api=await import('/src/business.ts');await api.downloadDocuments([id]);},bill.id);
 assert.equal((await download).suggestedFilename(),firm.name+' - BILL-2026-0040.pdf');
 console.log('PASS Chrome application download uses response document number, not internal UUID');
 await vite.close();const production=await preview({preview:{host:'127.0.0.1',port:5199,strictPort:true,proxy:{'/api':{target:origin,changeOrigin:false}}}});vite={close:()=>new Promise<void>(r=>production.httpServer.close(()=>r()))};
 await page.goto(production.resolvedUrls.local[0]+'#/transactions?editor=transaction&id='+bill.id,{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:'Preview',exact:true}).click();
 const previewDownload=page.getByRole('link',{name:'Download preview PDF',exact:true});await previewDownload.waitFor();assert.equal(await previewDownload.getAttribute('download'),firm.name+' - BILL-2026-0040.pdf');
 const unsavedDownload=page.waitForEvent('download',{timeout:15000});await previewDownload.click();assert.equal((await unsavedDownload).suggestedFilename(),firm.name+' - BILL-2026-0040.pdf');
 await page.locator('canvas[data-rendered-page="1"]').waitFor();assert.equal(await page.locator('.editor-preview-modal iframe').count(),0);
 assert.equal(await page.locator('.editor-preview-modal a[download]').count(),1);assert.equal(await page.locator('.editor-preview-modal .modal-body .studio-toolbar').count(),0);
 for(const label of ['PDF page','PDF zoom'])assert.equal(await page.getByLabel(label,{exact:true}).evaluate(el=>!!el.closest('.modal-head')),true);
 await page.getByLabel('PDF zoom',{exact:true}).selectOption('100');await page.locator('canvas[data-rendered-page="1"]').waitFor();
 const small=await browser.newContext({viewport:{width:390,height:844}});await small.close();
 await page.setViewportSize({width:390,height:844});assert.ok(await page.getByRole('link',{name:'Download preview PDF'}).isVisible());await page.setViewportSize({width:1440,height:1000});

 const invoice=names.find(n=>n.kind==='invoices');await page.getByRole('button',{name:'Invoice',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[aria-label="Download preview PDF"]')?.getAttribute('download')?.includes('INV-'));const invoiceDownload=page.waitForEvent('download');await previewDownload.click();assert.equal((await invoiceDownload).suggestedFilename(),firm.name+' - '+invoice.number+'.pdf');
 await page.screenshot({path:'artifacts/preview-controls.png'});console.log('PASS Chrome single named download, page/zoom controls in modal topbar, rendered PDF, tab switching and responsive header');

}finally{
 if(browser)await browser.close();if(vite)await vite.close();if(api)await new Promise<void>(r=>api.close(()=>r()));if(closeDatabase)await closeDatabase();
 await admin.query('DROP DATABASE IF EXISTS `'+databaseName+'`');await admin.end();await rm(directory,{recursive:true,force:true});
}
