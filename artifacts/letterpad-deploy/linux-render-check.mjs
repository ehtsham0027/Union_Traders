import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const build=JSON.parse(fs.readFileSync('artifacts/letterpad-deploy/start-build.json','utf8')).uuid;
if(!/^[a-f0-9-]{36}$/.test(build))throw Error('Invalid build');
const script=`import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const release='/home/u963318110/domains/firms.mzpospro.com/hbuilds/versions/${build}/nodejs';
assert.equal(process.versions.node.split('.')[0],'22');
assert.equal(process.env.APP_ENCRYPTION_KEY,undefined);assert.equal(process.env.DATABASE_URL,undefined);
process.umask(0o077);
const root=fs.mkdtempSync('/home/u963318110/uts-letterpad-check-');fs.chmodSync(root,0o700);process.chdir(root);
process.env.NODE_ENV='test';process.env.PRIVATE_DATA_DIR=root;process.env.OCR_MODE='external';
try{
 const {syntheticPrintContext}=await import(pathToFileURL(release+'/server/dist/shared/document-studio/fixtures.js').href);
 const {letterpadPdf}=await import(pathToFileURL(release+'/server/dist/services/letterpad-print.service.js').href);
 const require=createRequire(release+'/server/hostinger.cjs');const {PDFDocument}=require('@cantoo/pdf-lib');
 const context=syntheticPrintContext('bills',true);const before=JSON.stringify(context);
 const result=await letterpadPdf(context,{top:40,bottom:25,left:15,right:15});
 assert.equal(JSON.stringify(context),before);assert.ok(result.bytes.subarray(0,5).equals(Buffer.from('%PDF-')));
 const pdf=await PDFDocument.load(result.bytes);assert.ok(pdf.getPageCount()>0);
 for(const page of pdf.getPages()){assert.ok(Math.abs(page.getWidth()-595.28)<1);assert.ok(Math.abs(page.getHeight()-841.89)<1);}
 assert.equal(fs.readdirSync(root).length,0,'Synthetic render must not create durable application files');
 console.log(JSON.stringify({status:'PASS',build:'${build}',node:process.versions.node,synthetic:true,pdf_bytes:result.bytes.length,pages:pdf.getPageCount(),portrait_a4:true,context_unchanged:true,production_database_accessed:false,private_environment_loaded:false}));
}finally{assert.equal(fs.readdirSync(root).length,0);fs.rmdirSync(root);}
`;
try{
 const result=execFileSync('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=15','-p','65002','u963318110@157.173.208.249','env -i PATH=/usr/bin:/bin /opt/alt/alt-nodejs22/root/usr/bin/node --max-old-space-size=192 --input-type=module'],{input:script,encoding:'utf8',timeout:40000,stdio:['pipe','pipe','pipe']});
 const data=JSON.parse(result);fs.writeFileSync('artifacts/letterpad-deploy/linux-render-check.json',JSON.stringify(data,null,2)+'\n');console.log(result.trim());
}catch(e){console.error(JSON.stringify({status:'FAIL',exit:e.status,diagnostics:e.stderr?.toString().slice(-1500)}));process.exitCode=1;}
