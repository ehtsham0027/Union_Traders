import {mkdirSync,copyFileSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import ts from 'typescript';
const base=resolve('artifacts/ocr-linux-validation'),out=join(base,'payload');
mkdirSync(join(out,'server/dist/services'),{recursive:true});mkdirSync(join(out,'server/tests/fixtures'),{recursive:true});
for(const file of ['ocr-ipc.service.js','ocr-ipc-protocol.js'])copyFileSync('server/dist/services/'+file,join(out,'server/dist/services',file));
for(const file of ['stdio_worker.py','buildtrack_ocr.py','purchase_postprocess.py','native_financial_docs.py','test_stdio_worker.py'])copyFileSync('BuildTrack_OCR_V2_4_FINAL/'+file,join(out,file));
for(const file of ['generate.py','tesseract-observer.py','guard.py','linux-harness.mjs','sitecustomize.py'])copyFileSync(join(base,file),join(out,file));
copyFileSync('server/tests/fixtures/ocr-ipc-worker.mjs',join(out,'server/tests/fixtures/ocr-ipc-worker.mjs'));
const original=readFileSync('server/tests/ocr-ipc.test.ts','utf8');
const transformed=ts.transpileModule(original.replaceAll('../src/services/','../dist/services/'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
writeFileSync(join(out,'server/tests/ocr-ipc.test.mjs'),transformed);
writeFileSync(join(out,'package.json'),JSON.stringify({type:'module',private:true}));
const files=[];
function visit(dir,prefix=''){for(const e of readdirSync(dir,{withFileTypes:true})){const name=prefix+e.name;if(e.isDirectory())visit(join(dir,e.name),name+'/');else files.push({path:name,bytes:readFileSync(join(out,name)).length,sha256:createHash('sha256').update(readFileSync(join(out,name))).digest('hex')});}}
visit(out);writeFileSync(join(base,'manifest.json'),JSON.stringify(files,null,2));
console.log(JSON.stringify({files:files.length,bytes:files.reduce((s,x)=>s+x.bytes,0),only_transport_and_synthetic_harness:true}));
