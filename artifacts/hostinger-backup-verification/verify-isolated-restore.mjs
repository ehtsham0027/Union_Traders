// One-off isolated recovery drill. No app bootstrap; no production write credential.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
process.umask(0o077);
const backupDir='/home/u963318110/uts-backup-20261227T103015093Z-LkmVpX';
const base='/home/u963318110/domains/firms.mzpospro.com';
const release=base+'/hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs';
const require=createRequire(release+'/server/hostinger.cjs'), mysql=require('mysql2/promise'), JSZip=require('jszip');
const credentials=JSON.parse(fs.readFileSync(backupDir+'/isolated-test-credentials.json','utf8'));
if(!/^u963318110_utv[a-f0-9]{7}$/.test(credentials.database)||credentials.user!==credentials.database||credentials.host!=='localhost'||Number(credentials.port)!==3306||credentials.backup_dir!==backupDir)throw Error('Invalid isolated target');
const hash=b=>createHash('sha256').update(b).digest('hex');
const quoteName=s=>'`'+String(s).replaceAll('`','``')+'`';
function run(exe,args,options={}){return execFileSync(exe,args,{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe'],...options});}
const configPaths=[base+'/app-private/production.env',base+'/app-private/data/database-config.enc'];
const originalHashes=configPaths.map(p=>hash(fs.readFileSync(p)));
const result={status:'STARTED',utc:new Date().toISOString(),backup_dir:backupDir,test_database:credentials.database,test_user:credentials.user};
let conn,cnf,restoreDir;
function proof(sql,tables){
 const rows=Object.fromEntries(tables.map(t=>[t,[]])),schema=[];
 for(const line of sql.toString('utf8').split('\n')){
  const m=/^INSERT INTO `((?:``|[^`])+)` \(/.exec(line);
  if(m){const t=m[1].replaceAll('``','`');if(!rows[t])throw Error('Unexpected table in restored dump');rows[t].push(hash(line));}
  else if(!/^\s*(?:\/\*!|SET |LOCK |UNLOCK |--|$|DELIMITER)/.test(line))schema.push(line.replace(/ AUTO_INCREMENT=\d+/g,''));
 }
 return {tables:Object.fromEntries(Object.entries(rows).map(([t,r])=>[t,{rows:r.length,sha256:hash(r.sort().join('\n'))}])),schemaSha256:hash(schema.join('\n'))};
}
try{
 run('/usr/bin/sha256sum',['-c','SHA256SUMS'],{cwd:backupDir});
 run('/usr/bin/unzip',['-tq',backupDir+'/private-files.zip']);
 result.backup_sha256_and_zip_crc=true;
 conn=await mysql.createConnection({host:credentials.host,port:credentials.port,user:credentials.user,password:credentials.password,database:credentials.database,connectTimeout:10000,multipleStatements:false,decimalNumbers:false});
 const [grants]=await conn.query('SHOW GRANTS FOR CURRENT_USER');
 const scopes=[];
 for(const row of grants){
  const m=/^GRANT\s+(.+?)\s+ON\s+(.+?)\s+TO\s/i.exec(String(Object.values(row)[0]));
  if(!m)throw Error('Unrecognized grant; cannot prove isolation');
  const scope=m[2].replaceAll('`','').replaceAll('\\','');
  if(scope==='*.*'){if(m[1]!=='USAGE')throw Error('Global privileges exceed USAGE');}
  else if(scope!==credentials.database+'.*')throw Error('Privileges outside isolated database');
  scopes.push({privileges:m[1],scope:scope==='*.*'?'global USAGE only':'isolated database only'});
 }
 result.grant_scopes=scopes;
 const denial=[];
 for(const sql of ['USE `u963318110_firms`','SELECT 1 FROM `u963318110_firms`.`uts_knex_migrations` LIMIT 1']){
  try{await conn.query(sql);throw Error('PRODUCTION ACCESS WAS NOT DENIED');}
  catch(e){if(!['ER_DBACCESS_DENIED_ERROR','ER_TABLEACCESS_DENIED_ERROR'].includes(e.code))throw e;denial.push(e.code);}
 }
 const [identity]=await conn.query('SELECT DATABASE() AS name,@@event_scheduler AS scheduler');
 if(identity[0].name!==credentials.database||!['OFF','DISABLED'].includes(identity[0].scheduler))throw Error('Isolated connection or scheduler mismatch');
 const [empty]=await conn.query('SELECT (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()) AS n');
 if(Number(empty[0].n)!==0)throw Error('Target must be empty; never retry import into populated database');
 result.production_access_denied_codes=denial;result.target_empty_before_import=true;result.event_scheduler=identity[0].scheduler;
 // Persist the isolation evidence before the only import operation.
 fs.writeFileSync(backupDir+'/isolation-proof.json',JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
 cnf=backupDir+'/isolated-client.cnf';
 const quote=s=>'"'+String(s).replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('\n','\\n').replaceAll('\r','\\r')+'"';
 fs.writeFileSync(cnf,'[client]\nhost=localhost\nport=3306\nprotocol=TCP\nuser='+quote(credentials.user)+'\npassword='+quote(credentials.password)+'\n',{mode:0o600,flag:'wx'});
 const input=fs.openSync(backupDir+'/database.sql','r');
 try{run('/usr/bin/ionice',['-c','3','/usr/bin/mariadb','--defaults-file='+cnf,'--database='+credentials.database,'--binary-mode','--skip-reconnect'],{stdio:[input,'pipe','pipe']});}finally{fs.closeSync(input);}
 result.import_exit=0;
 const [tables]=await conn.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
 if(tables.length!==55||tables.some(t=>t.engine!=='InnoDB'))throw Error('Restored table/engine mismatch');
 const flags=JSON.parse(fs.readFileSync(backupDir+'/backup-result.json','utf8')).dump_flags;
 const redump=backupDir+'/restored-comparison.sql', fd=fs.openSync(redump,'wx',0o600);
 try{run('/usr/bin/ionice',['-c','3','/usr/bin/mariadb-dump','--defaults-file='+cnf,...flags,'--',credentials.database],{stdio:['ignore',fd,'pipe']});}finally{fs.closeSync(fd);}
 fs.unlinkSync(cnf);cnf=undefined;
 const captured=JSON.parse(fs.readFileSync(backupDir+'/database-proof.json','utf8'));
 const restored=proof(fs.readFileSync(redump),tables.map(t=>t.name));
 const mismatches=Object.keys(captured.tables).filter(t=>JSON.stringify(captured.tables[t])!==JSON.stringify(restored.tables[t]));
 if(mismatches.length||captured.schemaSha256!==restored.schemaSha256)throw Error('Restored row or schema hash mismatch');
 result.table_count=tables.length;result.all_table_row_hashes_match=true;result.schema_hash_matches=true;result.row_count=Object.values(restored.tables).reduce((n,t)=>n+t.rows,0);
 const [migrations]=await conn.query('SELECT COUNT(*) AS n FROM uts_knex_migrations');
 const [locks]=await conn.query('SELECT is_locked FROM uts_knex_migrations_lock');
 result.migration_count=Number(migrations[0].n);result.migration_lock_clear=locks.every(r=>Number(r.is_locked)===0);
 if(result.migration_count!==15||!result.migration_lock_clear)throw Error('Restored migration state mismatch');
 // Test every declared FK including composite keys, with SQL NULL semantics.
 const [keys]=await conn.query('SELECT CONSTRAINT_NAME AS constraint_name,TABLE_NAME AS child,COLUMN_NAME AS child_column,REFERENCED_TABLE_NAME AS parent,REFERENCED_COLUMN_NAME AS parent_column FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION');
 const groups=new Map();for(const k of keys){const id=k.child+':'+k.constraint_name;if(!groups.has(id))groups.set(id,[]);groups.get(id).push(k);}
 let fkViolations=0;
 for(const columns of groups.values()){
  const first=columns[0];
  const join=columns.map(k=>'c.'+quoteName(k.child_column)+'=p.'+quoteName(k.parent_column)).join(' AND ');
  const notNull=columns.map(k=>'c.'+quoteName(k.child_column)+' IS NOT NULL').join(' AND ');
  const [r]=await conn.query('SELECT COUNT(*) AS n FROM '+quoteName(first.child)+' c LEFT JOIN '+quoteName(first.parent)+' p ON '+join+' WHERE '+notNull+' AND p.'+quoteName(first.parent_column)+' IS NULL');
  fkViolations+=Number(r[0].n);
 }
 if(fkViolations)throw Error('Restored foreign-key violations');
 result.foreign_keys_checked=groups.size;result.foreign_key_violations=fkViolations;
 result.financial_table_rows=Object.fromEntries(Object.entries(restored.tables).filter(([t])=>/customer|advance|receipt|deduction|allocation|payment|transaction|document|audit|cheque|reversal/.test(t)).map(([t,v])=>[t,v.rows]));
 const zip=await JSZip.loadAsync(fs.readFileSync(backupDir+'/private-files.zip'),{checkCRC32:true});
 const allowedDirectories=['data/uploads/','data/studio-assets/','data/studio-pdfs/'];
 let uncompressed=0;
 for(const [name,entry] of Object.entries(zip.files)){
  const mode=typeof entry.unixPermissions==='number'?entry.unixPermissions:0;
  if(name.startsWith('/')||name.includes('\\')||name.split('/').some(x=>x==='..'||x==='.')||(mode&0o170000)===0o120000)throw Error('Unsafe archive member');
  if(!['production.env','data/database-config.enc','data/'].includes(name)&&!allowedDirectories.some(p=>name.startsWith(p)))throw Error('Unexpected archive member');
  if(!entry.dir){const bytes=await entry.async('nodebuffer');uncompressed+=bytes.length;if(uncompressed>128*1024*1024)throw Error('Private file size limit');}
 }
 restoreDir=fs.mkdtempSync('/home/u963318110/uts-restore-test-');fs.chmodSync(restoreDir,0o700);
 run('/usr/bin/unzip',['-q',backupDir+'/private-files.zip','-d',restoreDir]);
 function harden(p){const s=fs.lstatSync(p);if(s.isSymbolicLink())throw Error('Unexpected extracted link');fs.chmodSync(p,s.isDirectory()?0o700:0o600);if(s.isDirectory())for(const n of fs.readdirSync(p))harden(path.join(p,n));}
 harden(restoreDir);
 run('/usr/bin/sha256sum',['-c',backupDir+'/private-files.sha256'],{cwd:restoreDir});
 const restoredEnv=fs.readFileSync(restoreDir+'/production.env'),restoredConfig=fs.readFileSync(restoreDir+'/data/database-config.enc');
 if(hash(restoredEnv)!==originalHashes[0]||hash(restoredConfig)!==originalHashes[1])throw Error('Configuration bytes differ');
 result.private_file_count=Object.values(zip.files).filter(e=>!e.dir).length;result.restore_dir=restoreDir;result.private_file_hashes_match=true;result.original_application_key_and_encrypted_config_unchanged=true;
 const [refs]=await conn.query("SELECT 'retained_po_files' AS kind,COUNT(*) AS count FROM uts_ocr_extractions WHERE file_path IS NOT NULL AND file_path<>'' UNION ALL SELECT 'studio_assets',COUNT(*) FROM uts_document_template_assets UNION ALL SELECT 'pdf_artifacts',COUNT(*) FROM uts_document_pdf_artifacts");
 result.restored_file_references=refs;
 if(refs.some(r=>Number(r.count)!==0))throw Error('Nonempty file references require individual resolution; do not claim pass');
 const [check]=await conn.query('CHECK TABLE '+tables.map(t=>quoteName(t.name)).join(','));
 if(check.some(r=>r.Msg_type==='error'||(r.Msg_type==='status'&&r.Msg_text!=='OK')))throw Error('Restored table check failed');
 result.check_table_count=check.filter(r=>r.Msg_type==='status'&&r.Msg_text==='OK').length;
 if(configPaths.some((p,i)=>hash(fs.readFileSync(p))!==originalHashes[i]))throw Error('Production configuration changed');
 result.production_configuration_unchanged=true;result.status='PASS';result.completed_utc=new Date().toISOString();
 fs.writeFileSync(backupDir+'/restore-verification.json',JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify(result));
}catch(e){result.status='FAIL';result.code=e.code||e.name;result.message=e.message?.startsWith('Command failed')?'Native command failed; confidential stderr withheld':e.message;result.restore_dir=restoreDir||null;fs.writeFileSync(backupDir+'/restore-failure-'+Date.now()+'.json',JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});console.error(JSON.stringify(result));process.exitCode=1;}
finally{if(cnf&&fs.existsSync(cnf))fs.unlinkSync(cnf);if(conn)await conn.end();}
