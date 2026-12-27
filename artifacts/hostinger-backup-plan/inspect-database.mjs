// Metadata-only, read-only transaction. Never imports application/bootstrap or migration APIs.
import {readFileSync,statSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createDecipheriv,createHash} from 'node:crypto';
const base='/home/u963318110/domains/firms.mzpospro.com', release=base+'/hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs';
const require=createRequire(release+'/server/hostinger.cjs');
const dotenv=require('dotenv'),mysql=require('mysql2/promise');
const envPath=base+'/app-private/production.env',envRaw=readFileSync(envPath),env=dotenv.parse(envRaw);
const configPath=env.PRIVATE_DATA_DIR+'/database-config.enc',raw=readFileSync(configPath),entry=JSON.parse(raw);
const decipher=createDecipheriv('aes-256-gcm',Buffer.from(env.APP_ENCRYPTION_KEY,'hex'),Buffer.from(entry.iv,'base64'));
decipher.setAuthTag(Buffer.from(entry.authTag,'base64'));
const c=JSON.parse(Buffer.concat([decipher.update(Buffer.from(entry.ciphertext,'base64')),decipher.final()]));
const hash=b=>createHash('sha256').update(b).digest('hex');let conn;
try{
 conn=await mysql.createConnection({...c,connectTimeout:10000,multipleStatements:false,decimalNumbers:false});
 await conn.query('START TRANSACTION READ ONLY');
 const [tables]=await conn.query('SELECT TABLE_TYPE AS type, ENGINE AS engine, COUNT(*) AS count, SUM(COALESCE(DATA_LENGTH,0)) AS data_bytes_estimate,SUM(COALESCE(INDEX_LENGTH,0)) AS index_bytes_estimate FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() GROUP BY TABLE_TYPE,ENGINE');
 const [objects]=await conn.query("SELECT 'routines' AS kind,COUNT(*) AS count FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE() UNION ALL SELECT 'triggers',COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() UNION ALL SELECT 'events',COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()");
 const [settings]=await conn.query('SELECT VERSION() AS version,@@tx_isolation AS isolation_level,@@event_scheduler AS event_scheduler,@@in_transaction AS in_transaction');
 const [refs]=await conn.query("SELECT 'retained_po_files' AS kind,COUNT(*) AS count FROM uts_ocr_extractions WHERE file_path IS NOT NULL AND file_path<>'' UNION ALL SELECT 'studio_assets',COUNT(*) FROM uts_document_template_assets UNION ALL SELECT 'ready_pdf_artifacts',COUNT(*) FROM uts_document_pdf_artifacts WHERE state='ready' UNION ALL SELECT 'nonready_pdf_artifacts',COUNT(*) FROM uts_document_pdf_artifacts WHERE state<>'ready'");
 const [grants]=await conn.query('SHOW GRANTS FOR CURRENT_USER');
 const privilegeClauses=grants.map(x=>String(Object.values(x)[0])).map(x=>x.match(/^GRANT\s+(.+?)\s+ON\s+(.+?)\s+TO\s/i)).filter(Boolean).map(m=>{const scope=m[2].replace(/[`\\]/g,'');return {privileges:m[1],scope:scope.includes('*.*')?'global':scope.includes(c.database)?'application_database':'other_scope_redacted'};});
 const [tls]=await conn.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
 await conn.rollback();
 const result={database:{host:c.host,port:c.port,database:c.database,user:c.user},settings:settings[0],tls_cipher_present:!!tls[0]?.Value,storage_engine_sizes:tables,object_counts_visible:objects,durable_file_references:refs,privilege_clauses:privilegeClauses,
 private_env_file_unchanged:hash(readFileSync(envPath))===hash(envRaw),encrypted_config_unchanged:hash(readFileSync(configPath))===hash(raw),
 key_dependencies:{app_encryption_key_present:!!env.APP_ENCRYPTION_KEY,app_encryption_key_format_valid:/^[a-fA-F0-9]{64}$/.test(env.APP_ENCRYPTION_KEY||''),installation_secret_present:!!env.INSTALLATION_SECRET,SMTP_password_present:!!env.SMTP_PASSWORD,local_mailbox:env.LOCAL_MAILBOX||'default',database_backup_key_override_present:!!env.DATABASE_BACKUP_KEY_FILE,database_backup_directory_override_present:!!env.DATABASE_BACKUP_DIR},
 transaction:'READ ONLY; ROLLBACK'};
 console.log(JSON.stringify(result));
}catch(e){console.error('Metadata inspection failed; code:',e.code||e.name);process.exitCode=1;}finally{if(conn)await conn.end();}
