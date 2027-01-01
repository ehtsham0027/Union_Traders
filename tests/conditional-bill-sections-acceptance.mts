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
 const firm=await create('Synthetic Four Star firm'),other=await create('Other synthetic paper firm');
 const third=await create('Third synthetic firm'),db=await database.getDatabase();
 for(const [owner,layout,section] of [[firm,'ak-sections-v1','items'],[other,'umer-v1','works'],[third,'four-star-v1','both']] as const){
  const lines=[...(section!=='works'?[{description:'Synthetic goods',quantity:'1',price:'100',taxRate:'18',lineSection:'items'}]:[]),...(section!=='items'?[{description:'Synthetic works',quantity:'1',price:'200',taxRate:'16',lineSection:'works'}]:[])];
  const payload={clientRequestId:randomUUID(),firmId:owner.id,firm:owner.name,customer:'Synthetic conditional buyer',date:'2027-01-01',items:lines};
  const created=await b('records/bills',payload,'POST');assert.equal(created.status,201,JSON.stringify(created.data));const bill=created.data.record;
  const original=await b('documents/pdf?ids='+bill.id+'&selection=original');assert.equal(original.status,200);
  const settings=(await b('settings/'+owner.id)).data.settings;settings.templates.bills={...settings.templates.bills,documentLayout:layout,printMedium:'preprinted'};settings.tableRows={minimumRows:12,rowHeightMm:7};assert.equal((await b('settings/'+owner.id,settings,'PUT')).status,200);
  const records=await db('uts_business_records').orderBy('id'),snapshots=await db('uts_document_print_snapshots').orderBy('id'),numbers=await db('uts_document_numbers').orderBy('document_id');
  for(const result of [await b('documents/pdf?ids='+bill.id),await b('editor/preview?kind=bills',payload,'POST')]){
   assert.equal(result.status,200,JSON.stringify(result.data));const text=pdfText(result.bytes);assert.equal(text.includes('GST'),section!=='works');assert.equal(text.includes('PST'),section!=='items');assert.ok(!text.includes('No works')&&!text.includes('No items')&&!text.includes('No goods'));assert.ok(text.includes(section==='items'?'118.00':section==='works'?'232.00':'350.00'));
  }
  assert.deepEqual((await b('documents/pdf?ids='+bill.id+'&selection=original')).bytes,original.bytes);assert.deepEqual(await db('uts_business_records').orderBy('id'),records);assert.deepEqual(await db('uts_document_print_snapshots').orderBy('id'),snapshots);assert.deepEqual(await db('uts_document_numbers').orderBy('document_id'),numbers);
 }
 console.log('PASS all firm layouts: saved pinned sections, draft previews, goods-only, works-only, mixed Bills, unchanged canonical records/numbering/original PDF history.');
}finally{if(browser)await browser.close();if(vite)await new Promise<void>(r=>vite.httpServer.close(()=>r()));if(api)await new Promise<void>(r=>api.close(()=>r()));if(closeDatabase)await closeDatabase();await admin.query('DROP DATABASE IF EXISTS `'+databaseName+'`');await admin.end();await rm(directory,{recursive:true,force:true});}
