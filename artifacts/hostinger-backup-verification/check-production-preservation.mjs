// One-off operator script. Stream over SSH; never start the application.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash,createDecipheriv} from 'node:crypto';
import {execFileSync} from 'node:child_process';
process.umask(0o077);
const base='/home/u963318110/domains/firms.mzpospro.com';
const release=base+'/hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs';
const require=createRequire(release+'/server/hostinger.cjs');
const mysql=require('mysql2/promise'),dotenv=require('dotenv');
const hash=b=>createHash('sha256').update(b).digest('hex');
const envPath=base+'/app-private/production.env', envRaw=fs.readFileSync(envPath), env=dotenv.parse(envRaw);
const configPath=env.PRIVATE_DATA_DIR+'/database-config.enc', configRaw=fs.readFileSync(configPath), encrypted=JSON.parse(configRaw);
const decipher=createDecipheriv('aes-256-gcm',Buffer.from(env.APP_ENCRYPTION_KEY,'hex'),Buffer.from(encrypted.iv,'base64'));
decipher.setAuthTag(Buffer.from(encrypted.authTag,'base64'));
const credentials=JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted.ciphertext,'base64')),decipher.final()]));
const expected='u963318110_firms';
if(credentials.database!==expected || credentials.user!==expected || credentials.host!=='localhost' || Number(credentials.port)!==3306) throw Error('Unexpected production identity');
const flags=['--single-transaction','--quick','--skip-lock-tables','--no-tablespaces','--routines','--events','--triggers','--hex-blob','--tz-utc','--skip-add-locks','--skip-disable-keys','--complete-insert','--skip-extended-insert','--order-by-primary','--skip-comments','--skip-dump-date'];
let conn,backupDir,cnf;
function write(p,data){fs.writeFileSync(p,data,{mode:0o600,flag:'wx'});}
function run(exe,args,options={}){return execFileSync(exe,args,{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe'],...options});}
function proof(sql,tables){
 const rows=Object.fromEntries(tables.map(t=>[t,[]])), schema=[];
 for(const line of sql.toString('utf8').split('\n')){
  const match=/^INSERT INTO `((?:``|[^`])+)` \(/.exec(line);
  if(match){const t=match[1].replaceAll('``','`');if(!rows[t])throw Error('Unexpected dump table');rows[t].push(hash(line));}
  else if(!/^\s*(?:\/\*!|SET |LOCK |UNLOCK |--|$|DELIMITER)/.test(line))schema.push(line.replace(/ AUTO_INCREMENT=\d+/g,''));
 }
 return {tables:Object.fromEntries(Object.entries(rows).map(([t,r])=>[t,{rows:r.length,sha256:hash(r.sort().join('\n'))}])),schemaSha256:hash(schema.join('\n'))};
}
backupDir='/home/u963318110/uts-backup-20261227T103015093Z-LkmVpX';
try {
 cnf=backupDir+'/preservation-client.cnf';
 const quote=s=>'"'+String(s).replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('\n','\\n').replaceAll('\r','\\r')+'"';
 write(cnf,'[client]\nhost=localhost\nport=3306\nprotocol=TCP\nuser='+quote(credentials.user)+'\npassword='+quote(credentials.password)+'\n');
 const current=execFileSync('/usr/bin/ionice',['-c','3','/usr/bin/mariadb-dump','--defaults-file='+cnf,...flags,'--',expected],{timeout:120000,maxBuffer:256*1024*1024,stdio:['ignore','pipe','pipe']});
 const original=fs.readFileSync(backupDir+'/database.sql');
 const same=hash(current)===hash(original);
 const result={utc:new Date().toISOString(),production_database_dump_bytes_identical_to_captured_backup:same,current_dump_bytes:current.length,production_env_unchanged:hash(fs.readFileSync(envPath))===hash(envRaw),encrypted_config_unchanged:hash(fs.readFileSync(configPath))===hash(configRaw),restored_dump_bytes_identical_to_backup:hash(fs.readFileSync(backupDir+'/restored-comparison.sql'))===hash(original)};
 write(backupDir+'/preservation-result.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));if(!same)process.exitCode=1;
}catch(e){console.error(JSON.stringify({status:'FAILED',code:e.code||e.name}));process.exitCode=1;}
finally{if(cnf&&fs.existsSync(cnf))fs.unlinkSync(cnf);}