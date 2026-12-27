import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync, statSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import net from 'node:net';
import { OcrIpcWorker } from './server/dist/services/ocr-ipc.service.js';
import { IpcDecoder, frameHeader } from './server/dist/services/ocr-ipc-protocol.js';

const root=process.env.TEST_ROOT, py=process.env.TEST_PYTHON, real=process.env.TEST_REAL_TESSERACT;
assert.ok(root?.startsWith('/home/u963318110/uts-ocr-ipc-linux-'));
assert.equal(Number(process.versions.node.split('.')[0]),22);
assert.equal(process.env.DATABASE_URL,undefined); assert.equal(process.env.APP_ENCRYPTION_KEY,undefined);
let networkAttempts=0;
const deny=()=>{networkAttempts++;throw new Error('Network disabled for stdio validation');};
net.connect=deny;net.createConnection=deny;net.Socket.prototype.connect=deny;net.Server.prototype.listen=deny;
const env={...process.env,PYTHONPATH:root,TEST_NETWORK_GUARD:'1',PYTHONDONTWRITEBYTECODE:'1'};
const scratch=join(root,'scratch'); mkdirSync(scratch,{mode:0o700,recursive:true});
const scan=readFileSync(join(root,'scan.pdf')), ledger=readFileSync(join(root,'ledger.pdf'));
const results=[];
function record(value){appendFileSync(join(root,'native-results.jsonl'),JSON.stringify(value)+'\n');console.log(JSON.stringify(value));}
function state(pid){try{const raw=readFileSync(`/proc/${pid}/stat`,'utf8').split(') ')[1].split(' ');return {state:raw[0],start:raw[19]};}catch(e){if(e.code==='ENOENT'||e.code==='ESRCH')return null;throw e;}}
async function waitFor(fn,ms=10000){const deadline=Date.now()+ms;while(Date.now()<deadline){if(fn())return;await delay(20);}assert.ok(fn(),'condition deadline');}
function sessionInfo(w){const s=w.session;assert.ok(s?.child.pid);return {pid:s.child.pid,generation:s.generation,scratch:s.scratch};}
function create(extra={}){return new OcrIpcWorker({executable:py,args:['-B','-u','stdio_worker.py'],cwd:root,environment:{...env},scratchBase:scratch,startupMs:30000,requestMs:15000,restartMs:100,shutdownMs:7000,...extra});}
async function start(w){w.start();await waitFor(()=>w.available,30000);return sessionInfo(w);}
function checkResult(result){assert.equal(result.manual_review_required,true);assert.equal(result.auto_post_allowed,false);assert.equal(result.pages.length,1);}
function checkScan(result){checkResult(result);const text=result.pages[0].raw_text;for(const value of ['25','120.01','3000.25'])assert.ok(text.includes(value),`exact scanned value ${value}`);assert.equal(typeof text,'string');}
async function dead(pid){await waitFor(()=>{const s=state(pid);return !s||s.state==='Z';},5000);return state(pid)?.state==='Z'?'zombie':'absent';}
async function stopped(w){await w.stop();assert.equal(w.available,false);assert.deepEqual(readdirSync(scratch),[]);}
async function test(name,run){const at=Date.now();try{const evidence=await run();results.push({name,pass:true,ms:Date.now()-at,...evidence});record(results.at(-1));}catch(e){record({name,pass:false,ms:Date.now()-at,error:e.message});throw e;}}

// A sibling disposable Node process demonstrates EOF cleanup after its actual death.
if(process.argv.includes('--parent-driver')){
 const observer=process.env.TEST_OBSERVER_FILE;
 const w=create({environment:{...env,TESSERACT_CMD:join(root,'tesseract-observer.py'),TEST_OBSERVER_FILE:observer},restartMs:10000});
 const s=await start(w);
 void w.extract(scan,'synthetic-parent.pdf').catch(()=>{});
 await waitFor(()=>existsSync(observer));
 process.send({session:s,observer:JSON.parse(readFileSync(observer,'utf8'))});
 setInterval(()=>{},1000);
}else{
try{
 await test('raw Python token rejection and authenticated ping',async()=>{
  const directory=mkdtempSync(join(scratch,'uts-ocr-ipc-'));const token=randomBytes(32).toString('hex'),generation=randomBytes(16).toString('hex');
  const child=spawn(py,['-B','-u','stdio_worker.py'],{cwd:root,detached:true,env:{...env,OCR_API_TOKEN:token,OCR_IPC_GENERATION:generation,OCR_IPC_SCRATCH:directory},stdio:['pipe','pipe','pipe']});
  const responses=[]; let failure; const done=new Promise(resolve=>child.on('close',code=>resolve(code)));child.stderr.on('data',()=>{});
  const decoder=new IpcDecoder('responses',(h,p)=>responses.push(h)); child.stdout.on('data',x=>{try{decoder.push(x);}catch(e){failure=e;}});
  try{
   await waitFor(()=>failure||responses.length,30000);if(failure)throw failure;assert.equal(responses.shift().type,'hello');
   const ping=(id,t)=>child.stdin.write(frameHeader({version:1,type:'ping',id,generation,bytes:0,token:t}));
   ping('wrong-token','invalid-test-token');await waitFor(()=>responses.length);assert.equal(responses.shift().status,401);
   ping('correct-token',token);await waitFor(()=>responses.length);assert.equal(responses.shift().type,'pong');
   child.stdin.end();assert.equal(await done,0);assert.ok(!existsSync(directory));return {wrong_token:401,correct_token:'pong',scratch_removed:true};
  }finally{child.stdin.end();if(child.exitCode===null){try{process.kill(-child.pid,'SIGKILL');}catch{}}await done;rmSync(directory,{recursive:true,force:true});}
 });
 await test('persistent Node22 Python scan, exact ledger and manual-review parity',async()=>{
  const w=create();const s=await start(w);
  try{
   assert.equal(statSync(s.scratch).mode&0o777,0o700);
   const first=await w.extract(scan,'synthetic-scan.pdf');checkScan(first);
   const second=await w.extract(ledger,'synthetic-ledger.pdf');checkResult(second);
   assert.deepEqual(second.pages[0].calculated_totals,{debit:'100.01',credit:'25.00',net_debit_minus_credit:'75.01'});
   assert.equal(sessionInfo(w).pid,s.pid);assert.equal(sessionInfo(w).generation,s.generation);
   assert.deepEqual(readdirSync(s.scratch),[]);
   writeFileSync(join(root,'synthetic-scan-result.json'),JSON.stringify(first,null,2));
   writeFileSync(join(root,'synthetic-ledger-result.json'),JSON.stringify(second,null,2));
   return {scanned_values:['25','120.01','3000.25'],ledger_totals:second.pages[0].calculated_totals,persistent_pid:s.pid,private_mode:'0700',job_scratch_empty:true};
  }finally{await stopped(w);}
 });
 for(const mode of ['timeout','worker-crash','stdin-eof'])await test(`${mode} during owned real Tesseract`,async()=>{
  const observer=join(root,mode+'-observer.json');
  const environment={...env,TESSERACT_CMD:join(root,'tesseract-observer.py'),TEST_OBSERVER_FILE:observer};
  const w=create({environment,requestMs:mode==='timeout'?2500:15000,restartMs:200});const s=await start(w);let event;
  try{
   const promise=w.extract(scan,'synthetic-fault.pdf');const rejection=assert.rejects(promise,e=>e.status===(mode==='timeout'?504:503));
   await waitFor(()=>existsSync(observer));event=JSON.parse(readFileSync(observer,'utf8'));
   assert.equal(event.pgid,s.pid);await waitFor(()=>state(event.pid)?.state==='T');
   assert.ok(readdirSync(s.scratch).length>0,'processing scratch must exist before fault');
   environment.TESSERACT_CMD=real;
   if(mode==='worker-crash')process.kill(s.pid,'SIGKILL');
   if(mode==='stdin-eof')await w.stop();
   await rejection;
   const childFinal=await dead(event.pid),wrapperFinal=await dead(event.wrapper),workerFinal=await dead(s.pid);
   await waitFor(()=>!existsSync(s.scratch));
   let recovered=false;
   if(mode!=='stdin-eof'){
    await waitFor(()=>w.available,30000);assert.notEqual(sessionInfo(w).generation,s.generation);checkScan(await w.extract(scan,'synthetic-retry.pdf'));recovered=true;
   }else{
    const replacement=create();try{await start(replacement);checkScan(await replacement.extract(scan,'synthetic-new-worker.pdf'));recovered=true;}finally{await stopped(replacement);}
   }
   return {worker:s.pid,tesseract:event.pid,expected_error:mode==='timeout'?504:503,child_final:childFinal,wrapper_final:wrapperFinal,worker_final:workerFinal,scratch_removed:true,recovered};
  }finally{await stopped(w);}
 });
 await test('Node parent SIGKILL delivers EOF and Python kills its owned group',async()=>{
  const observer=join(root,'parent-death-observer.json');
  const child=spawn(process.execPath,['--max-old-space-size=192','linux-harness.mjs','--parent-driver'],{cwd:root,env:{...env,TEST_OBSERVER_FILE:observer},stdio:['ignore','pipe','pipe','ipc']});
  child.stdout.on('data',()=>{});child.stderr.on('data',()=>{});let packet;child.on('message',x=>{packet=x;});const done=new Promise(resolve=>child.on('close',resolve));
  try{
   await waitFor(()=>packet,30000);assert.equal(packet.observer.pgid,packet.session.pid);await waitFor(()=>state(packet.observer.pid)?.state==='T');
   process.kill(child.pid,'SIGKILL');await done;
   const finals={python:await dead(packet.session.pid),wrapper:await dead(packet.observer.wrapper),tesseract:await dead(packet.observer.pid)};
   await waitFor(()=>!existsSync(packet.session.scratch));assert.deepEqual(readdirSync(scratch),[]);
   return {parent:child.pid,owned_worker:packet.session.pid,finals,scratch_removed_by_python:true};
  }finally{
   if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await done;
   if(packet){try{process.kill(-packet.session.pid,'SIGKILL');}catch{}}
  }
 });
 await test('no HTTP localhost calls and Python audit guards active',async()=>{
  assert.equal(networkAttempts,0);
  const events=readFileSync(join(root,'network-guard.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  assert.ok(events.some(x=>x.event==='guard-loaded'));assert.ok(!events.some(x=>x.event==='network-blocked'));
  return {node_network_calls:0,python_network_calls:0,python_guard_processes:events.filter(x=>x.event==='guard-loaded').length};
 });
 record({summary:'PASS',tests:results.length,node:process.versions.node,scratch_empty:readdirSync(scratch).length===0,main_peak_rss_bytes:process.resourceUsage().maxRSS*1024});
}catch(e){console.error(e.stack);process.exitCode=1;}
}
