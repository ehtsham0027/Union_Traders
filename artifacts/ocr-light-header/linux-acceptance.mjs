import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import net from 'node:net';
const release=process.argv[2],root=process.cwd();
assert.ok(root.startsWith('/home/u963318110/uts-ocr-light-check-'));
assert.equal(process.versions.node.split('.')[0],'22');
assert.equal(process.env.APP_ENCRYPTION_KEY,undefined);
assert.equal(process.env.DATABASE_URL,undefined);
net.connect=net.createConnection=net.Socket.prototype.connect=()=>{throw Error('No network permitted in acceptance worker');};
const {OcrIpcWorker}=await import(pathToFileURL(release+'/server/dist/services/ocr-ipc.service.js').href);
const scratch=join(root,'scratch');mkdirSync(scratch,{mode:0o700});
const worker=new OcrIpcWorker({executable:'/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python',args:['-B','-u','stdio_worker.py'],cwd:release+'/BuildTrack_OCR_V2_4_FINAL',environment:{...process.env},scratchBase:scratch,startupMs:30000,requestMs:90000,restartMs:1000,shutdownMs:7000});
const start=Date.now();
try{
 worker.start();
 const deadline=Date.now()+30000;
 while(!worker.available && Date.now()<deadline)await new Promise(r=>setTimeout(r,50));
 assert.ok(worker.available,'stdio handshake');
 const result=await worker.extract(readFileSync(join(root,'synthetic-light-header.pdf')),'synthetic-light-header.pdf');
 const doc=result.document;
 assert.equal(doc.type,'purchase_order');assert.equal(doc.rows.length,1);
 for(const [key,value] of Object.entries({price:'1250.25',quantity:'4',amount:'5001.00',tax:'900.18'}))assert.equal(doc.rows[0][key],value,key);
 assert.equal(doc.totals.grand_total,'5901.18');assert.ok(Object.values(doc.validation).every(x=>x===true));
 assert.equal(result.manual_review_required,true);assert.equal(result.auto_post_allowed,false);
 await worker.stop();assert.deepEqual(readdirSync(scratch),[]);
 console.log(JSON.stringify({status:'PASS',node:process.versions.node,transport:'authenticated stdio',rows:1,subtotal:doc.totals.subtotal,tax:doc.totals.tax_total,total:doc.totals.grand_total,validation:doc.validation,manual_review_required:true,auto_post_allowed:false,scratch_clean:true,elapsed_ms:Date.now()-start}));
}finally{await worker.stop();}
