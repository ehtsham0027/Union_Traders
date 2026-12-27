// Stream over SSH with a non-secret `options` object. Never print private values.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
process.umask(0o077);
const base='/home/u963318110/domains/firms.mzpospro.com',file=base+'/app-private/production.env';
const current=fs.realpathSync(base+'/hbuilds/current')+'/nodejs';
const require=createRequire(current+'/server/hostinger.cjs'),dotenv=require('dotenv');
const hash=b=>createHash('sha256').update(b).digest('hex');
const config=base+'/app-private/data/database-config.enc';
function atomic(p,b){const temp=p+'.ocr-final-'+randomBytes(6).toString('hex');fs.writeFileSync(temp,b,{mode:0o600,flag:'wx'});fs.renameSync(temp,p);}
let dir=options.operation_dir;
if(options.action==='prepare'){
 const raw=fs.readFileSync(file),env=dotenv.parse(raw);
 if(Object.hasOwn(env,'OCR_LOCAL_TRANSPORT')||Object.hasOwn(env,'OPENCV_FOR_THREADS_NUM'))throw Error('OCR settings changed unexpectedly');
 for(const k of ['OMP_NUM_THREADS','OMP_THREAD_LIMIT','OPENBLAS_NUM_THREADS'])if(env[k]!=='1')throw Error('Required existing thread cap missing: '+k);
 dir=fs.mkdtempSync('/home/u963318110/uts-ocr-final-');fs.chmodSync(dir,0o700);
 fs.writeFileSync(dir+'/production.env.before',raw,{mode:0o600,flag:'wx'});
 const state={original_env_sha256:hash(raw),database_config_sha256:hash(fs.readFileSync(config)),initial_release:current,created_utc:new Date().toISOString()};
 fs.writeFileSync(dir+'/state.json',JSON.stringify(state,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({status:'PREPARED',operation_dir:dir,original_env_saved_private:true,existing_thread_caps_confirmed:true,production_changed:false}));
}else{
 if(!/^\/home\/u963318110\/uts-ocr-final-[A-Za-z0-9]+$/.test(dir))throw Error('Invalid operation directory');
 const state=JSON.parse(fs.readFileSync(dir+'/state.json','utf8')),original=fs.readFileSync(dir+'/production.env.before');
 if(hash(original)!==state.original_env_sha256||hash(fs.readFileSync(config))!==state.database_config_sha256)throw Error('Protected original/config changed');
 const live=fs.readFileSync(file);
 if(options.action==='activate'){
  if(hash(live)!==state.original_env_sha256)throw Error('Environment drift before activation');
  if(!current.includes('/'+options.build+'/nodejs'))throw Error('Unexpected active release');
  if(!fs.readFileSync(current+'/server/dist/services/ocr-ipc.service.js','utf8').includes('requestMs ?? 90000'))throw Error('90-second backend not installed');
  const next=Buffer.from(original.toString()+(original.toString().endsWith('\n')?'':'\n')+'OCR_LOCAL_TRANSPORT=stdio\nOPENCV_FOR_THREADS_NUM=1\n');
  const before=dotenv.parse(original),after=dotenv.parse(next);for(const[k,v]of Object.entries(before))if(after[k]!==v)throw Error('Unrelated private setting change');
  // Journal expected bytes before the atomic replace, so interruption can be recovered.
  state.activated_env_sha256=hash(next);state.activation_utc=new Date().toISOString();atomic(dir+'/state.json',JSON.stringify(state,null,2)+'\n');
  atomic(file,next);
  console.log(JSON.stringify({status:'ACTIVATED_CONFIGURATION',operation_dir:dir,transport:'stdio',opencv_threads:'1',other_settings_unchanged:true,database_config_unchanged:true,restart_required:true}));
 }else if(options.action==='rollback'){
  if(![state.original_env_sha256,state.activated_env_sha256].includes(hash(live)))throw Error('Environment drift; refuse to overwrite operator changes');
  atomic(file,original);
  console.log(JSON.stringify({status:'ORIGINAL_CONFIGURATION_RESTORED',transport:'http default',opencv_cap_present:false,original_bytes_restored:true,database_config_unchanged:true,restart_required:true}));
 }else if(options.action==='verify'){
  const env=dotenv.parse(live),sameOriginal=hash(live)===state.original_env_sha256,sameActivated=hash(live)===state.activated_env_sha256;
  const before=dotenv.parse(original);for(const[k,v]of Object.entries(before))if(env[k]!==v)throw Error('Unrelated setting drift');
  if(!sameOriginal&&!sameActivated)throw Error('Unexpected live environment bytes');
  console.log(JSON.stringify({status:'PASS',transport:env.OCR_LOCAL_TRANSPORT||'http default',opencv_threads:env.OPENCV_FOR_THREADS_NUM||'absent',same_original:sameOriginal,same_activated:sameActivated,original_key_and_other_values_unchanged:true,database_config_unchanged:true,mode:(fs.statSync(file).mode&0o777).toString(8)}));
 }else throw Error('Unknown action');
}
