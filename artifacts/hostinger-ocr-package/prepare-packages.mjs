import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import ts from 'typescript';
const output=path.resolve('artifacts/releases/hostinger-ocr-ipc-20261227');
const evidence=path.resolve('artifacts/hostinger-ocr-package');
fs.mkdirSync(output,{recursive:true});
const baseline=await JSZip.loadAsync(fs.readFileSync(path.join(evidence,'deployed-baseline.zip')));
const sourceManifest=JSON.parse(fs.readFileSync(path.join(evidence,'deployed-baseline-manifest.json'),'utf8').replace(/^\uFEFF/,''));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const original=new Map();
for(const entry of sourceManifest.files){const bytes=await baseline.file(entry.path).async('nodebuffer');assert.equal(sha(bytes),entry.sha256);original.set(entry.path,bytes);}
assert.equal(original.size,505);
const candidate=new Map(original);
const targetSources=['config/env','services/local-ocr.service','services/ocr.service','services/ocr-ipc.service','services/ocr-ipc-protocol'];
for(const name of targetSources){
 const src=`server/src/${name}.ts`;
 const text=fs.readFileSync(src,'utf8');
 const js=`server/dist/${name}.js`;
 const compiled=fs.readFileSync(js);
 const isolated=ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},fileName:src}).outputText;
 // tsc's only extra JS material is its sourceMappingURL trailer.
 const normalized=compiled.toString().replace(/\n\/\/# sourceMappingURL=.*\s*$/,'\n');
 assert.equal(normalized,isolated,`compiled source mismatch: ${name}`);
 candidate.set(src,Buffer.from(text));
 for(const suffix of ['.js','.js.map','.d.ts'])candidate.set(`server/dist/${name}${suffix}`,fs.readFileSync(`server/dist/${name}${suffix}`));
}
candidate.set('BuildTrack_OCR_V2_4_FINAL/stdio_worker.py',fs.readFileSync('BuildTrack_OCR_V2_4_FINAL/stdio_worker.py'));
assert.equal(sha(candidate.get('BuildTrack_OCR_V2_4_FINAL/stdio_worker.py')),'486417d8c4afe74e2417489c8066b9627549fe9c10798fa3f1242ecfd97a2d4a');
assert.equal(sha(candidate.get('server/dist/services/ocr-ipc.service.js')),'42acd7e3eb2473b23629215ad30b1caba148edf89384fa959a2eae5446a62e06');
assert.equal(sha(candidate.get('server/dist/services/ocr-ipc-protocol.js')),'a4e81d613b4ac50a7cb1f92c0cf5a55e12b04803cffea40d76e75d0ba8c4bd97');
const blocked=/(^|\/)(?:\.env(?:\.|$)|node_modules|\.venv|__pycache__|tests?|test_samples|test_outputs|fixtures|uploads|private-data|app-private|ocr-runtime|\.git)(\/|$)|\.(?:log|enc|pyc|sql|zip)$/i;
const secret=/(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:APP_ENCRYPTION_KEY|OCR_API_TOKEN|SMTP_PASSWORD)\s*=\s*['"]?[a-f0-9]{32,})/;
function audit(files){
 for(const [name,data]of files){assert.ok(!blocked.test(name),`blocked file: ${name}`);assert.ok(!name.includes('..')&&!name.startsWith('/'));if(/\.(?:[cm]?js|ts|json|py|html|css|txt)$/.test(name))assert.ok(!secret.test(data.toString()),`secret pattern: ${name}`);}
 for(const name of ['server/hostinger.cjs','server/dist/index.js','server/dist/app.js','server/dist/services/studio-render-worker.js','dist/index.html','package-lock.json','server/package.json','BuildTrack_OCR_V2_4_FINAL/api.py','BuildTrack_OCR_V2_4_FINAL/managed.py'])assert.ok(files.has(name),`required file: ${name}`);
 const index=files.get('dist/index.html').toString();
 for(const match of index.matchAll(/(?:src|href)="(\/[^"?#]+)"/g)){assert.ok(files.has('dist'+match[1]),`frontend reference: ${match[1]}`);}
 const root=JSON.parse(files.get('package.json')),server=JSON.parse(files.get('server/package.json')),lock=JSON.parse(files.get('package-lock.json'));
 assert.deepEqual(root.dependencies,lock.packages[''].dependencies);assert.deepEqual(root.devDependencies,lock.packages[''].devDependencies);
 assert.deepEqual(server.dependencies,lock.packages.server.dependencies);assert.deepEqual(server.devDependencies,lock.packages.server.devDependencies);
 assert.equal(lock.lockfileVersion,3);assert.ok(root.workspaces.includes('server'));assert.equal(server.engines.node,'>=20.19.0');
 for(const [n,entry]of Object.entries(lock.packages))if(entry.resolved?.startsWith('https:'))assert.ok(entry.integrity,`missing lock integrity ${n}`);
 return {files:files.size,total_bytes:[...files.values()].reduce((s,b)=>s+b.length,0),lock_packages:Object.keys(lock.packages).length,required_files:true,frontend_references:true,secret_patterns:0,excluded_paths:0};
}
const changed=[],added=[];
for(const [name,bytes]of candidate){if(!original.has(name))added.push(name);else if(!bytes.equals(original.get(name)))changed.push(name);}
// OCR public error/extraction declarations are unchanged; only 11 existing files differ.
assert.equal(changed.length,11);assert.equal(added.length,9);
const delta={changed:changed.sort(),added:added.sort(),deleted:[],unchanged:original.size-changed.length};
for(const [n,b]of original)if(!changed.includes(n))assert.ok(candidate.get(n).equals(b));
const packages=[];
for(const [label,files]of [['rollback',original],['release',candidate]]){
 const info=audit(files),zip=new JSZip();
 const manifest=[...files].sort(([a],[b])=>a.localeCompare(b)).map(([name,bytes])=>({path:name,bytes:bytes.length,sha256:sha(bytes)}));
 for(const {path:name}of manifest)zip.file(name,files.get(name),{date:new Date('2026-12-27T00:00:00Z'),unixPermissions:0o100644});
 const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6},platform:'UNIX'});
 const filename=`Union_Traders_Hostinger_OCR_IPC_${label}_2026-12-27.zip`;
 fs.writeFileSync(path.join(output,filename),bytes);
 fs.writeFileSync(path.join(output,filename+'.sha256'),`${sha(bytes)}  ${filename}\n`);
 fs.writeFileSync(path.join(output,filename+'.manifest.json'),JSON.stringify({label,source_build:'01a2b681-109e-765a-a50f-db5e79e71763',archive_sha256:sha(bytes),...info,files:manifest},null,2)+'\n');
 const extracted=path.join(output,label);fs.mkdirSync(extracted,{recursive:true});
 const check=await JSZip.loadAsync(bytes);assert.equal(Object.values(check.files).filter(x=>!x.dir).length,files.size);
 for(const entry of manifest){const content=await check.file(entry.path).async('nodebuffer');assert.equal(sha(content),entry.sha256);const target=path.join(extracted,entry.path);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,content);}
 packages.push({label,filename,sha256:sha(bytes),zip_bytes:bytes.length,...info});
}
fs.writeFileSync(path.join(output,'PACKAGE_DELTA.json'),JSON.stringify(delta,null,2)+'\n');
fs.writeFileSync(path.join(output,'PACKAGE_VERIFICATION.json'),JSON.stringify({packages,delta,complete_roundtrip_hash_verification:true,dependencies_unchanged:true,application_files_modified_outside_ocr:0},null,2)+'\n');
console.log(JSON.stringify({output,packages,delta},null,2));
