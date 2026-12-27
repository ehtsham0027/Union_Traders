import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {isBuiltin} from 'node:module';
const base=path.resolve('artifacts/releases/hostinger-ocr-ipc-20261227');
const results=[];
for(const label of ['rollback','release']){
 const root=path.join(base,label);let jsCount=0,relativeCount=0;
 const paths=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else paths.push(p);}}walk(root);
 for(const p of paths.filter(p=>p.endsWith('.js')||p.endsWith('.mjs')||p.endsWith('.cjs'))){
  const text=fs.readFileSync(p,'utf8');jsCount++;
  const ast=ts.createSourceFile(p,text,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
  const check=n=>{
   if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)){
    const spec=n.moduleSpecifier.text;
    if(spec.startsWith('.')){assert.ok(fs.existsSync(path.resolve(path.dirname(p),spec)),`Missing ${spec} in ${p}`);relativeCount++;}
   }
   if(ts.isNewExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==='URL'&&n.arguments?.length===2&&ts.isStringLiteral(n.arguments[0])&&n.arguments[1].getText(ast)==='import.meta.url'){
    const spec=n.arguments[0].text;
    if(!/\.ts$/.test(spec)){const target=spec.startsWith('/')&&p.startsWith(path.join(root,'dist')+path.sep)?path.join(root,'dist',spec):path.resolve(path.dirname(p),spec);if(spec.includes('/node_modules/')){assert.ok(JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'))).packages['node_modules/typescript']);}else assert.ok(fs.existsSync(target),`Missing URL path ${spec} in ${p}`);relativeCount++;}
   }
   ts.forEachChild(n,check);
  };check(ast);
 }
 const rootPackage=JSON.parse(fs.readFileSync(path.join(root,'package.json'))),server=JSON.parse(fs.readFileSync(path.join(root,'server/package.json')));
 const bare=new Set();
 for(const p of paths.filter(p=>p.includes(path.sep+'server'+path.sep+'dist'+path.sep)&&p.endsWith('.js'))){
  const ast=ts.createSourceFile(p,fs.readFileSync(p,'utf8'),ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
  function scan(n){if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)){const s=n.moduleSpecifier.text;if(!s.startsWith('.')&&!isBuiltin(s))bare.add(s.startsWith('@')?s.split('/').slice(0,2).join('/'):s.split('/')[0]);}ts.forEachChild(n,scan);}scan(ast);
 }
 for(const dep of bare)assert.ok(server.dependencies[dep]||rootPackage.dependencies[dep],`Undeclared dependency ${dep}`);
 results.push({label,javascript_files:jsCount,relative_import_and_worker_paths_checked:relativeCount,undeclared_runtime_dependencies:0,bare_runtime_dependencies:[...bare].sort()});
}
fs.writeFileSync(path.join(base,'LOCAL_PATH_VERIFICATION.json'),JSON.stringify(results,null,2)+'\n');
const manifest=JSON.parse(fs.readFileSync(path.join(base,'Union_Traders_Hostinger_OCR_IPC_release_2026-12-27.zip.manifest.json')));
const payload={files:[],rootPackage:JSON.parse(fs.readFileSync(path.join(base,'release/package.json'))),serverPackage:JSON.parse(fs.readFileSync(path.join(base,'release/server/package.json'))),lock:JSON.parse(fs.readFileSync(path.join(base,'release/package-lock.json')))};
for(const f of manifest.files.filter(f=>/\.(?:[cm]?js|py)$/.test(f.path)))payload.files.push({name:f.path,base64:fs.readFileSync(path.join(base,'release',f.path)).toString('base64')});
fs.writeFileSync('artifacts/hostinger-ocr-package/syntax-payload.json',JSON.stringify(payload));
console.log(JSON.stringify(results,null,2));
