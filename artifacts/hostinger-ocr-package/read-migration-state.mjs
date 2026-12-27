// Read-only metadata transaction. No application bootstrap, migration API or business rows.
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createDecipheriv,createHash} from 'node:crypto';
const base='/home/u963318110/domains/firms.mzpospro.com';
const release=base+'/hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs';
const require=createRequire(release+'/server/hostinger.cjs');
const dotenv=require('dotenv'),mysql=require('mysql2/promise');
const config=dotenv.parse(readFileSync(base+'/app-private/production.env'));
const privateDir=resolve(config.PRIVATE_DATA_DIR);
if(privateDir!==base+'/app-private/data')throw new Error('Unexpected private data location');
const protectedPath=join(privateDir,'database-config.enc');
const fingerprint=()=>createHash('sha256').update(readFileSync(protectedPath)).digest('hex');
const before=fingerprint();
const envelope=JSON.parse(readFileSync(protectedPath,'utf8'));
if(envelope.version!==1||envelope.algorithm!=='aes-256-gcm')throw new Error('Unsupported saved configuration');
const decipher=createDecipheriv('aes-256-gcm',Buffer.from(config.APP_ENCRYPTION_KEY,'hex'),Buffer.from(envelope.iv,'base64'));
decipher.setAuthTag(Buffer.from(envelope.authTag,'base64'));
const credentials=JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,'base64')),decipher.final()]).toString('utf8'));
let connection;
try{
 connection=await mysql.createConnection({...credentials,connectTimeout:10000,multipleStatements:false,decimalNumbers:false});
 await connection.query('START TRANSACTION READ ONLY');
 const [mode]=await connection.query('SELECT @@in_transaction AS in_transaction, VERSION() AS version');
 const [migrations]=await connection.query('SELECT name, batch FROM uts_knex_migrations ORDER BY id');
 const [locks]=await connection.query('SELECT is_locked FROM uts_knex_migrations_lock');
 const [tables]=await connection.query("SELECT COUNT(*) AS tables_count FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'");
 await connection.rollback();
 const files=readdirSync(release+'/server/migrations').filter(n=>n.endsWith('.cjs')).sort();
 const applied=migrations.map(x=>x.name);
 const after=fingerprint();
 if(before!==after)throw new Error('Saved database configuration changed during inspection');
 const backupMetadata=[];
 for(const path of [join(privateDir,'database-backups'),base+'/app-private/backups']){
  try{const s=statSync(path);backupMetadata.push({path,present:true,directory:s.isDirectory(),entries:s.isDirectory()?readdirSync(path).length:null});}
  catch(e){if(e.code!=='ENOENT')throw e;backupMetadata.push({path,present:false});}
 }
 console.log(JSON.stringify({transaction:'READ ONLY; rolled back',server_version:mode[0].version,transaction_confirmed:mode[0].in_transaction===1,
  base_tables:tables[0].tables_count,applied_migrations:migrations,pending:files.filter(n=>!applied.includes(n)),unknown_applied:applied.filter(n=>!files.includes(n)),migration_lock:locks,
  saved_database_config_unchanged:true,backup_metadata:backupMetadata,
  future_selector_present:Object.hasOwn(config,'OCR_LOCAL_TRANSPORT'),opencv_cap_present:Object.hasOwn(config,'OPENCV_FOR_THREADS_NUM')}));
}catch(e){console.error('Read-only migration inspection failed; code:',e.code||e.name);process.exitCode=1;}
finally{if(connection)await connection.end();}
