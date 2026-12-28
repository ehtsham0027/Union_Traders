import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const script=`import fs from 'node:fs';import {createRequire} from 'node:module';import {createDecipheriv,createHash} from 'node:crypto';
const base='/home/u963318110/domains/firms.mzpospro.com';
const current=fs.realpathSync(base+'/hbuilds/current');
const release=current+'/nodejs';
const require=createRequire(release+'/server/hostinger.cjs'),dotenv=require('dotenv'),mysql=require('mysql2/promise');
const env=dotenv.parse(fs.readFileSync(base+'/app-private/production.env'));
const entry=JSON.parse(fs.readFileSync(base+'/app-private/data/database-config.enc'));
const decoder=createDecipheriv('aes-256-gcm',Buffer.from(env.APP_ENCRYPTION_KEY,'hex'),Buffer.from(entry.iv,'base64'));decoder.setAuthTag(Buffer.from(entry.authTag,'base64'));
const config=JSON.parse(Buffer.concat([decoder.update(Buffer.from(entry.ciphertext,'base64')),decoder.final()]));
if(config.database!=='u963318110_firms')throw Error('Unexpected database');
const conn=await mysql.createConnection({...config,decimalNumbers:false,multipleStatements:false});
try{
await conn.query('START TRANSACTION READ ONLY');
const [firms]=await conn.query("SELECT id,data FROM uts_business_records WHERE kind='firms' AND deleted_at IS NULL ORDER BY id");
const [assignments]=await conn.query("SELECT * FROM uts_document_template_assignments WHERE document_kind='bills'");
const [templates]=await conn.query("SELECT id,owner_firm_id,name,archived_at FROM uts_document_templates WHERE document_kind='bills'");
const [settings]=await conn.query('SELECT firm_id,data FROM uts_firm_settings');
const [migrations]=await conn.query('SELECT name FROM uts_knex_migrations ORDER BY id');
console.log(JSON.stringify({build:current.split('/').pop(),firms:firms.map(f=>({id:f.id,name:JSON.parse(f.data).name,billAssignment:assignments.find(a=>a.owner_firm_id===f.id)||null,billPaper:JSON.parse(settings.find(s=>s.firm_id===f.id)?.data||'{}').templates?.bills?.printMedium||'designed'})),templates,migrations:migrations.length}));
await conn.rollback();
}finally{await conn.end();}
`;
try{
 const output=execFileSync('ssh',['-o','BatchMode=yes','-p','65002','u963318110@157.173.208.249','/opt/alt/alt-nodejs22/root/usr/bin/node --input-type=module'],{input:script,encoding:'utf8',timeout:25000,stdio:['pipe','pipe','pipe']});
 const result=JSON.parse(output);fs.writeFileSync('artifacts/live-bill-templates/live-inspection.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(output);
}catch(e){console.error(JSON.stringify({status:'FAIL',exit:e.status,diagnostics:'Private inspection failed; confidential diagnostics withheld'}));process.exitCode=1;}
