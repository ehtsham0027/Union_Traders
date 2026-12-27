import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const input=JSON.parse(Buffer.from('PAYLOAD_BASE64','base64'));
assert.equal(process.versions.node.split('.')[0],'22');
let modules=0,commonjs=0;
for(const file of input.files){
 const source=Buffer.from(file.base64,'base64').toString('utf8');
 if(file.name.endsWith('.cjs')){new vm.Script(source,{filename:file.name});commonjs++;}
 else if(/\.[cm]?js$/.test(file.name)){new vm.SourceTextModule(source,{identifier:file.name});modules++;}
}
const require=createRequire('/home/u963318110/domains/firms.mzpospro.com/hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs/server/hostinger.cjs');
const dependencies=[];
for(const [name,range]of Object.entries({...input.rootPackage.dependencies,...input.serverPackage.dependencies})){
 const entry=require.resolve(name);let dir=entry.slice(0,entry.lastIndexOf('/'));let found;
 while(dir!=='/'){
  try{const pkg=JSON.parse(fs.readFileSync(dir+'/package.json'));if(pkg.name===name){found=pkg;break;}}catch{}
  dir=dir.slice(0,dir.lastIndexOf('/'))||'/';
 }
 assert.ok(found,`package metadata missing ${name}`);
 const locked=Object.entries(input.lock.packages).filter(([key])=>key.endsWith('node_modules/'+name)).map(([,pkg])=>pkg.version);
 assert.ok(locked.includes(found.version),`installed version differs from lock: ${name}`);
 dependencies.push({name,version:found.version,declared:range,resolvable:true,locked:true});
}
const python='/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python';
const pys=input.files.filter(x=>x.name.endsWith('.py'));
const pyCode="import json,base64,sys; files=json.load(sys.stdin); [(compile(base64.b64decode(x['base64']),x['name'],'exec')) for x in files];print(len(files))";
const py=spawnSync(python,['-B','-c',pyCode],{input:JSON.stringify(pys),encoding:'utf8',timeout:15000,maxBuffer:65536,env:{PATH:'/usr/bin:/bin',PYTHONDONTWRITEBYTECODE:'1'}});
assert.equal(py.status,0,py.stderr);assert.equal(Number(py.stdout.trim()),pys.length);
console.log(JSON.stringify({node:process.versions.node,esm_modules_syntax_checked:modules,commonjs_syntax_checked:commonjs,python_files_syntax_checked:pys.length,dependencies,peak_rss_kib:process.resourceUsage().maxRSS,application_modules_executed:false}));
