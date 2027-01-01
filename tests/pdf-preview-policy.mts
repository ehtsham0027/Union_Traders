import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {chromium} from '@playwright/test';
import PDFDocument from 'pdfkit';

const directory=await mkdtemp(join(tmpdir(),'uts-pdf-policy-'));
Object.assign(process.env,{NODE_ENV:'production',PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',SERVE_FRONTEND:'false',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),OCR_MODE:'external',OCR_API_TOKEN:randomBytes(32).toString('hex')});
let api:any,fixture:any,browser:any;
try{
 const {app}=await import('../server/src/app.ts');
 api=app.listen(0,'127.0.0.1');await new Promise<void>(r=>api.once('listening',r));
 const probe=await fetch('http://127.0.0.1:'+api.address().port+'/__synthetic_policy_probe');
 assert.equal(probe.status,404);
 const policy=probe.headers.get('content-security-policy')!;
 assert.ok(policy);
 const directives=Object.fromEntries(policy.split(';').map(d=>{const [name,...values]=d.trim().split(/\s+/);return [name,values];}));
 assert.deepEqual(directives['frame-src'],["'self'",'blob:']);
 assert.deepEqual(directives['default-src'],["'self'"]);
 assert.deepEqual(directives['object-src'],["'none'"]);
 assert.deepEqual(directives['script-src'],["'self'"]);
 assert.deepEqual(directives['script-src-attr'],["'none'"]);
 assert.deepEqual(directives['frame-ancestors'],["'self'"]);
 assert.equal(probe.headers.get('x-frame-options'),'SAMEORIGIN');
 assert.equal(probe.headers.get('x-content-type-options'),'nosniff');
 let framePolicies=[policy];
 if(process.env.PDF_POLICY_VERIFY_LIVE_HEADERS==='true'){
  const live=await fetch('https://firms.mzpospro.com/',{signal:AbortSignal.timeout(15000)});
  assert.equal(live.status,200);
  framePolicies=live.headers.get('content-security-policy')!.split(/,\s*/);
  assert.equal(framePolicies[0],policy,'Deployed application policy must match the tested production middleware');
  assert.ok(framePolicies.slice(1).every(p=>p.trim()==='upgrade-insecure-requests'),'Additional hosting policies must not prohibit PDF frames');
 }

 const document=new PDFDocument({size:'A4'}),chunks:Buffer[]=[];
 const pdf=await new Promise<Buffer>((resolve,reject)=>{document.on('data',c=>chunks.push(c));document.on('end',()=>resolve(Buffer.concat(chunks)));document.on('error',reject);document.text('SYNTHETIC PDF PREVIEW - NO BUSINESS DATA');document.end();});
 fixture=createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':framePolicies,'X-Frame-Options':'SAMEORIGIN','X-Content-Type-Options':'nosniff'});res.end('<!doctype html><html><body><h1>Synthetic PDF frame</h1></body></html>');});
 await new Promise<void>(r=>fixture.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
 const page=await browser.newPage();let externalRequests=0;
 await page.route('https://example.invalid/**',route=>{externalRequests++;return route.abort();});
 await page.addInitScript(()=>{(window as any).__violations=[];document.addEventListener('securitypolicyviolation',e=>(window as any).__violations.push({directive:e.effectiveDirective,blocked:e.blockedURI}));});
 await page.goto('http://127.0.0.1:'+fixture.address().port);
 const base64=pdf.toString('base64');
 await page.evaluate(async base64=>{
  const frame=document.createElement('iframe');frame.title='Synthetic PDF preview';
  const loaded=new Promise<void>((resolve,reject)=>{frame.onload=()=>resolve();frame.onerror=()=>reject(Error('PDF frame failed'));});
  frame.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'application/pdf'}));
  document.body.append(frame);await loaded;
 },base64);
 assert.deepEqual(await page.evaluate(()=>(window as any).__violations),[],'PDF Blob frame must not trigger a policy violation');
 // Unrelated web frames and inline scripts must remain blocked.
 await page.evaluate(()=>{const frame=document.createElement('iframe');frame.src='https://example.invalid/blocked';document.body.append(frame);const script=document.createElement('script');script.textContent='window.__unsafeExecuted = true';document.body.append(script);});
 await page.waitForFunction(()=>(window as any).__violations.some((e:any)=>e.directive==='frame-src')&&(window as any).__violations.some((e:any)=>e.directive==='script-src-elem'));
 assert.equal(externalRequests,0,'Untrusted frame must be rejected before network access');
 assert.equal(await page.evaluate(()=>(window as any).__unsafeExecuted),undefined);
 console.log(JSON.stringify({status:'PASS',production_middleware:true,live_headers_checked:process.env.PDF_POLICY_VERIFY_LIVE_HEADERS==='true',pdf_blob_frame_loaded:true,blob_policy_violations:0,untrusted_frames_blocked:true,inline_scripts_blocked:true,object_src_none:true,other_security_headers_preserved:true,production_database_accessed:false}));
}finally{
 if(browser)await browser.close();
 if(fixture)await new Promise<void>(r=>fixture.close(()=>r()));
 if(api)await new Promise<void>(r=>api.close(()=>r()));
 await rm(directory,{recursive:true,force:true});
}
