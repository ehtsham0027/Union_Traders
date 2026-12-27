// Supported Hostinger TUS upload. Keep upload grants in memory; never log them.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
const label=process.argv[2]||'release';
if(!['release','rollback'].includes(label))throw Error('Unsupported package');
const root='artifacts/releases/hostinger-ocr-ipc-20261227/';
const file=root+'Union_Traders_Hostinger_OCR_IPC_'+label+'_2026-12-27.zip';
const expected={release:'e6bf4216c428f1aee3a9ea50df549bc10692f720f1861df7418943e56f5a624f',rollback:'c0929f6ee37484866da0595e71a63fe69fe6b307fbc78c3100743c065cfa0a56'};
const bytes=fs.readFileSync(file),hash=createHash('sha256').update(bytes).digest('hex');
if(hash!==expected[label])throw Error('Package hash mismatch');
const account='u963318110',domain='firms.mzpospro.com';
const archive='uts-ocr-ipc-'+label+'-'+Date.now()+'-'+randomBytes(8).toString('hex')+'.zip';
try {
 const raw=execFileSync('C:/Tools/Hostinger/hostinger.exe',['hosting','files','generate-upload-url','--domain',domain,'--username',account,'--no-input','--format','json'],{encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
 const grant=JSON.parse(raw);if(!grant.url||!grant.auth_key||!grant.rest_auth_key)throw Error('Unexpected upload grant shape');
 const url=new URL(grant.url.replace(/\/$/,'')+'/'+archive);url.searchParams.set('override','false');
 if(url.protocol!=='https:')throw Error('Upload URL must use HTTPS');
 const auth={'X-Auth':grant.auth_key,'X-Auth-Rest':grant.rest_auth_key,'Tus-Resumable':'1.0.0'};
 const created=await fetch(url,{method:'POST',headers:{...auth,'Upload-Length':String(bytes.length),'Upload-Offset':'0'},redirect:'error',signal:AbortSignal.timeout(30000)});
 if(created.status!==201)throw Error('TUS creation HTTP '+created.status);
 await created.arrayBuffer();
 const patched=await fetch(url,{method:'PATCH',headers:{...auth,'Upload-Offset':'0','Content-Type':'application/offset+octet-stream'},body:bytes,redirect:'error',signal:AbortSignal.timeout(120000)});
 const offset=patched.headers.get('upload-offset');
 if(patched.status!==204||Number(offset)!==bytes.length)throw Error('TUS upload incomplete: HTTP '+patched.status);
 await patched.arrayBuffer();
 const result={status:'UPLOADED',utc:new Date().toISOString(),domain,account,label,archive_path:archive,bytes:bytes.length,sha256:hash,tus_create_status:201,tus_patch_status:204,upload_offset:Number(offset),upload_credentials_saved:false};
 fs.writeFileSync('artifacts/hostinger-ocr-release-deployment/upload-'+label+'.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 const options={archive_path:archive,message:'Verified OCR IPC code release; HTTP remains default; no environment/schema changes'};
 if(label==='rollback')options.message='Restore verified pre-IPC code; preserve existing private configuration and database';
 fs.writeFileSync('artifacts/hostinger-ocr-release-deployment/source-options-'+label+'.json',JSON.stringify(options,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(result));
}catch(e){console.error(JSON.stringify({status:'UPLOAD_FAILED',label,message:e.message?.startsWith('Command failed')?'CLI upload grant request failed; confidential output withheld':e.message}));process.exitCode=1;}
