import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const dir='artifacts/letterpad-deploy';
const mode=process.argv[2];
const output=process.argv[3]||mode;
if(!['preflight','postflight','final-preservation','predeploy'].includes(output))throw Error('Unsupported evidence destination');
if (!['preflight','postflight'].includes(mode)) throw Error('Unsupported operation');
const metadata=mode==='postflight'?JSON.parse(fs.readFileSync(dir+'/package.json','utf8')):null;
const expected=JSON.parse(fs.readFileSync(metadata?metadata.package+'.manifest.json':'artifacts/releases/hostinger-ocr-light-header-20261228/Union_Traders_OCR_Light_Header_2026-12-28.zip.manifest.json','utf8'));
const build=mode==='postflight'?JSON.parse(fs.readFileSync(dir+'/start-build.json','utf8')).uuid:'01a2bd08-8b84-728b-8ffc-86fafb4ca390';
let script=fs.readFileSync('artifacts/customer-ntn/remote-postflight.mjs','utf8').replaceAll('01a2bc90-e9f4-7f33-911a-6609db62646d',build);
script='const expected='+JSON.stringify(expected)+';\nconst operationDir="/home/u963318110/uts-ocr-final-eNfqrO";\n'+script;
try {
 const output=execFileSync('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=15','-p','65002','u963318110@157.173.208.249','/opt/alt/alt-nodejs22/root/usr/bin/node --input-type=module'],{input:script,encoding:'utf8',timeout:150000,maxBuffer:1024*1024,stdio:['pipe','pipe','pipe']});
 const result=JSON.parse(output);fs.writeFileSync(dir+'/'+(process.argv[3]||mode)+'.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({status:result.status,build:result.build,files:result.deployed_release_files_verified,tables:result.base_tables,migrations:result.migrations.length,pending_migrations:result.pending_migrations,backup_integrity:result.backup_checksums_and_zip_pass,transport:result.effective_transport,durable_files:result.durable_files,database_sha256:result.database_sql_sha256}));
} catch(e) {
 const safe=e.stderr?.toString().trim();
 console.error(safe?.startsWith('{')?safe:JSON.stringify({status:'FAIL',error:'Remote verification failed; confidential diagnostics withheld',exit:e.status}));process.exitCode=1;
}
