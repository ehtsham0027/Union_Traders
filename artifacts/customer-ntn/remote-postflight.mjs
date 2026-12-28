// Streamed operator inspection: no application bootstrap, migration calls or business writes.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash,createDecipheriv} from 'node:crypto';
import {execFileSync} from 'node:child_process';
process.umask(0o077);
const base='/home/u963318110/domains/firms.mzpospro.com';
const release=base+'/hbuilds/versions/01a2bc90-e9f4-7f33-911a-6609db62646d/nodejs';
if(fs.realpathSync(base+'/hbuilds/current')!==path.dirname(release))throw Error('Current build mismatch');
const backup='/home/u963318110/uts-backup-20261227T103015093Z-LkmVpX';
const hash=b=>createHash('sha256').update(b).digest('hex');
const require=createRequire(release+'/server/hostinger.cjs'),dotenv=require('dotenv'),mysql=require('mysql2/promise');
const envPath=base+'/app-private/production.env',envRaw=fs.readFileSync(envPath),env=dotenv.parse(envRaw);
const configPath=base+'/app-private/data/database-config.enc',raw=fs.readFileSync(configPath),entry=JSON.parse(raw);
const decoder=createDecipheriv('aes-256-gcm',Buffer.from(env.APP_ENCRYPTION_KEY,'hex'),Buffer.from(entry.iv,'base64'));decoder.setAuthTag(Buffer.from(entry.authTag,'base64'));
const c=JSON.parse(Buffer.concat([decoder.update(Buffer.from(entry.ciphertext,'base64')),decoder.final()]));
let conn,tmp;
try {
 if(c.database!=='u963318110_firms'||c.user!=='u963318110_firms'||c.host!=='localhost'||Number(c.port)!==3306||env.PRIVATE_DATA_DIR!==base+'/app-private/data')throw Error('Unexpected database/private identity');
 if(env.OCR_LOCAL_TRANSPORT!=='stdio'||env.OPENCV_FOR_THREADS_NUM!=='1'||env.OCR_MODE!=='local')throw Error('Unexpected active OCR configuration');
 for(const item of expected.files){const p=path.join(release,item.path),s=fs.lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||s.size!==item.bytes||hash(fs.readFileSync(p))!==item.sha256)throw Error('Deployed code differs from verified baseline: '+item.path);}
 const names=new Set(expected.files.map(f=>f.path));
 function walk(rel){for(const e of fs.readdirSync(path.join(release,rel),{withFileTypes:true})){const p=rel+'/'+e.name;if(e.isDirectory())walk(p);else if(!names.has(p))throw Error('Unexpected deployed file: '+p);}}
 for(const p of ['dist','public','src','server/dist','server/src','server/scripts','server/migrations'])walk(p);
 if(!fs.existsSync(release+'/BuildTrack_OCR_V2_4_FINAL/stdio_worker.py'))throw Error('Expected packaged stdio worker missing');
 execFileSync('/usr/bin/sha256sum',['-c','SHA256SUMS'],{cwd:backup,stdio:['ignore','pipe','pipe'],timeout:10000});
 execFileSync('/usr/bin/unzip',['-tq',backup+'/private-files.zip'],{stdio:['ignore','pipe','pipe'],timeout:10000});
 const protectedState=JSON.parse(fs.readFileSync(operationDir+'/state.json','utf8'));
 const originalEnv=dotenv.parse(fs.readFileSync(operationDir+'/production.env.before'));
 if(hash(envRaw)!==protectedState.activated_env_sha256||hash(raw)!==protectedState.database_config_sha256)throw Error('Protected configuration drift');
 for(const[k,v]of Object.entries(originalEnv))if(env[k]!==v)throw Error('Unrelated private setting changed');
 const durable=[];function inventory(dir,rel=''){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name),name=rel+'/'+e.name;if(e.isSymbolicLink())throw Error('Unexpected private symlink');if(e.isDirectory())inventory(file,name);else if(e.isFile())durable.push([name,fs.statSync(file).size,hash(fs.readFileSync(file))]);}}for(const p of ['data/uploads','data/studio-assets','data/studio-pdfs'])if(fs.existsSync(base+'/app-private/'+p))inventory(base+'/app-private/'+p,p);const durable_inventory_sha256=hash(JSON.stringify(durable.sort()));
 const restoration=JSON.parse(fs.readFileSync(backup+'/restore-verification.json','utf8'));if(restoration.status!=='PASS')throw Error('Restore evidence not PASS');
 conn=await mysql.createConnection({...c,connectTimeout:10000,multipleStatements:false,decimalNumbers:false});await conn.query('START TRANSACTION READ ONLY');
 const [migrations]=await conn.query('SELECT name,batch FROM uts_knex_migrations ORDER BY id');
 const [lock]=await conn.query('SELECT is_locked FROM uts_knex_migrations_lock');
 const applied=migrations.map(r=>r.name).sort(),files=fs.readdirSync(release+'/server/migrations').filter(n=>n.endsWith('.cjs')).sort();
 if(JSON.stringify(applied)!==JSON.stringify(files)||migrations.length!==15||lock.some(r=>Number(r.is_locked)!==0))throw Error('Unexpected migration state');
 const [tables]=await conn.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
 if(tables.length!==55||tables.some(t=>t.engine!=='InnoDB'))throw Error('Unexpected schema/engine state');
 const counts={};for(const t of tables){const [rows]=await conn.query('SELECT COUNT(*) AS n FROM `'+t.name.replaceAll('`','``')+'`');counts[t.name]=Number(rows[0].n);}
 await conn.rollback();
 tmp=fs.mkdtempSync('/home/u963318110/uts-release-preflight-');fs.chmodSync(tmp,0o700);
 const cnf=tmp+'/client.cnf',quote=s=>'"'+String(s).replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('\n','\\n').replaceAll('\r','\\r')+'"';
 fs.writeFileSync(cnf,'[client]\nhost=localhost\nport=3306\nprotocol=TCP\nuser='+quote(c.user)+'\npassword='+quote(c.password)+'\n',{flag:'wx',mode:0o600});
 const original=JSON.parse(fs.readFileSync(backup+'/backup-result.json','utf8'));
 const dump=execFileSync('/usr/bin/ionice',['-c','3','/usr/bin/mariadb-dump','--defaults-file='+cnf,...original.dump_flags,'--',c.database],{stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:256*1024*1024});
 const dumpHash=hash(dump);
 const captured=JSON.parse(fs.readFileSync(backup+'/database-proof.json','utf8'));
 const rowHashes=Object.fromEntries(Object.keys(captured.tables).map(t=>[t,[]])),schema=[];
 for(const line of dump.toString('utf8').split('\n')){
  const m=/^INSERT INTO `((?:``|[^`])+)` \(/.exec(line);
  if(m){const t=m[1].replaceAll('``','`');if(!rowHashes[t])throw Error('Unexpected table in final dump');rowHashes[t].push(hash(line));}
  else if(!/^\s*(?:\/\*!|SET |LOCK |UNLOCK |--|$|DELIMITER)/.test(line))schema.push(line.replace(/ AUTO_INCREMENT=\d+/g,''));
 }
 const changed=Object.entries(rowHashes).filter(([t,v])=>v.length!==captured.tables[t].rows||hash(v.sort().join('\n'))!==captured.tables[t].sha256).map(([t])=>t);
 if(hash(schema.join('\n'))!==captured.schemaSha256)throw Error('Unexpected schema change');
 const [auditTypes]=await conn.query('SELECT event_type,COUNT(*) AS count FROM uts_audit_events GROUP BY event_type ORDER BY event_type');
 if(hash(fs.readFileSync(envPath))!==hash(envRaw)||hash(fs.readFileSync(configPath))!==hash(raw))throw Error('Private configuration changed during preflight');
 console.log(JSON.stringify({status:'PASS',utc:new Date().toISOString(),target_domain:'firms.mzpospro.com',target_account:'u963318110',build:'01a2bc90-e9f4-7f33-911a-6609db62646d',deployed_release_files_verified:expected.files.length,unexpected_code_files:0,migrations,durable_inventory_sha256,durable_files:durable.length,base_tables:tables.length,pending_migrations:0,migration_lock:0,backup_checksums_and_zip_pass:true,isolated_restore_evidence:'PASS',database_matches_verified_backup:dumpHash===original.checksums['database.sql'],historical_backup_comparison_only:true,schema_hash_unchanged:true,changed_operational_tables:changed,audit_event_type_counts:auditTypes,database_sql_sha256:dumpHash,table_row_counts:counts,private_environment_changed_only_authorized_selectors:true,encrypted_config_matches_backup:true,selector_present:true,opencv_cap_present:true,ocr_mode:'local',effective_transport:'stdio',adapter_sha256:hash(fs.readFileSync(release+'/server/hostinger.cjs')),private_values_preserved_except_authorized_selectors:true}));
}catch(e){console.error(JSON.stringify({status:'FAIL',code:e.code||e.name,message:e.message?.startsWith('Command failed')?'Native verification failed; confidential stderr withheld':e.message}));process.exitCode=1;}
finally{if(conn)await conn.end();if(tmp){const p=tmp+'/client.cnf';if(fs.existsSync(p))fs.unlinkSync(p);fs.rmdirSync(tmp);}}
