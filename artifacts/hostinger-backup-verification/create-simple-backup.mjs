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
try{
 conn=await mysql.createConnection({...credentials,connectTimeout:10000,multipleStatements:false,decimalNumbers:false});
 await conn.query('START TRANSACTION READ ONLY');
 const [tables]=await conn.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
 if(tables.length!==55 || tables.some(t=>t.engine!=='InnoDB'))throw Error('Source schema changed; reassess');
 const [objects]=await conn.query("SELECT (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.VIEWS WHERE TABLE_SCHEMA=DATABASE()) AS n");
 if(Number(objects[0].n)!==0)throw Error('Database objects require relocation assessment');
 const [migrations]=await conn.query('SELECT * FROM uts_knex_migrations ORDER BY id');
 const [lock]=await conn.query('SELECT is_locked FROM uts_knex_migrations_lock');
 if(migrations.length!==15 || lock.some(r=>Number(r.is_locked)!==0))throw Error('Migration state changed');
 await conn.rollback();
 const privateRoot=base+'/app-private', members=['production.env','data/database-config.enc'];
 for(const p of ['data/uploads','data/studio-assets','data/studio-pdfs'])if(fs.existsSync(path.join(privateRoot,p)))members.push(p);
 const files=[];
 function inventory(relative){
  const p=path.join(privateRoot,relative),s=fs.lstatSync(p);
  if(s.isSymbolicLink() || s.uid!==process.getuid())throw Error('Unexpected ownership or symlink');
  if(s.isDirectory()){for(const name of fs.readdirSync(p))if(!name.startsWith('.staging-')&&!name.endsWith('.staging'))inventory(relative+'/'+name);}
  else if(s.isFile())files.push({path:relative,bytes:s.size,sha256:hash(fs.readFileSync(p))});
  else throw Error('Unexpected private file type');
 }
 members.forEach(inventory);
 backupDir=fs.mkdtempSync('/home/u963318110/uts-backup-'+new Date().toISOString().replace(/[-:.]/g,'')+'-');
 fs.chmodSync(backupDir,0o700);
 cnf=backupDir+'/source-client.cnf';
 const quote=s=>'"'+String(s).replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('\n','\\n').replaceAll('\r','\\r')+'"';
 write(cnf,'[client]\nhost=localhost\nport=3306\nprotocol=TCP\nuser='+quote(credentials.user)+'\npassword='+quote(credentials.password)+'\n');
 const partial=backupDir+'/database.sql.partial',fd=fs.openSync(partial,'wx',0o600);
 try{run('/usr/bin/ionice',['-c','3','/usr/bin/mariadb-dump','--defaults-file='+cnf,...flags,'--',expected],{stdio:['ignore',fd,'pipe']});fs.fsyncSync(fd);}finally{fs.closeSync(fd);fs.unlinkSync(cnf);cnf=undefined;}
 if(fs.statSync(partial).size===0 || fs.statSync(partial).size>256*1024*1024)throw Error('SQL size invalid');
 fs.renameSync(partial,backupDir+'/database.sql');
 const sql=fs.readFileSync(backupDir+'/database.sql');
 if(/^(?:CREATE DATABASE|USE )/m.test(sql.toString('utf8')))throw Error('Unexpected database-switch command');
 const tableProof=proof(sql,tables.map(t=>t.name));
 write(backupDir+'/database-proof.json',JSON.stringify(tableProof,null,2)+'\n');
 write(backupDir+'/private-files.sha256',files.map(f=>f.sha256+'  '+f.path).join('\n')+'\n');
 run('/usr/bin/zip',['-q','-r',backupDir+'/private-files.zip',...members,'-x','*/.staging-*','*.staging'],{cwd:privateRoot});
 fs.chmodSync(backupDir+'/private-files.zip',0o600);
 run('/usr/bin/unzip',['-tq',backupDir+'/private-files.zip']);
 for(const f of files)if(hash(fs.readFileSync(path.join(privateRoot,f.path)))!==f.sha256)throw Error('Private files changed during capture');
 if(hash(fs.readFileSync(envPath))!==hash(envRaw)||hash(fs.readFileSync(configPath))!==hash(configRaw))throw Error('Configuration changed');
 const checksumNames=['database.sql','private-files.zip','private-files.sha256','database-proof.json'];
 const checksums=Object.fromEntries(checksumNames.map(n=>[n,hash(fs.readFileSync(backupDir+'/'+n))]));
 write(backupDir+'/SHA256SUMS',Object.entries(checksums).map(([n,h])=>h+'  '+n).join('\n')+'\n');
 run('/usr/bin/sha256sum',['-c','SHA256SUMS'],{cwd:backupDir});
 const result={status:'BACKUP_CREATED_AND_CHECKED',utc:new Date().toISOString(),backup_dir:backupDir,database:expected,table_count:tables.length,migration_count:migrations.length,migration_lock:0,object_count:0,sql_bytes:sql.length,zip_bytes:fs.statSync(backupDir+'/private-files.zip').size,private_file_count:files.length,durable_directories_present:members.slice(2),dump_row_total:Object.values(tableProof.tables).reduce((s,v)=>s+v.rows,0),checksums,private_configuration_unchanged:true,zip_crc_pass:true,sha256_pass:true,dump_exit:0,dump_flags:flags};
 write(backupDir+'/backup-result.json',JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}catch(e){console.error(JSON.stringify({status:'FAILED',code:e.code||e.name,backup_dir:backupDir||null,message:e.message?.startsWith('Command failed')?'Native command failed; confidential stderr withheld':e.message}));process.exitCode=1;}
finally{if(cnf&&fs.existsSync(cnf))fs.unlinkSync(cnf);if(conn)await conn.end();}
