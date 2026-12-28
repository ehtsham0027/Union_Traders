import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const root=fs.readFileSync('artifacts/ocr-light-header/linux-stage.txt','utf8').trim();
if(!/^\/home\/u963318110\/uts-ocr-light-check-[A-Za-z0-9]+$/.test(root))throw Error('Unexpected scratch root');
const script=`from pathlib import Path
import json
p=Path(${JSON.stringify(root)})
assert p.resolve()==p and p.parent==Path('/home/u963318110') and p.name.startswith('uts-ocr-light-check-')
assert {x.name for x in p.iterdir()}=={'linux-acceptance.mjs','linux-guard.py','synthetic-light-header.pdf','scratch'}
scratch=p/'scratch'
assert scratch.is_dir() and not scratch.is_symlink() and not list(scratch.iterdir())
for name in ['linux-acceptance.mjs','linux-guard.py','synthetic-light-header.pdf']:
 f=p/name
 assert f.is_file() and not f.is_symlink()
 f.unlink()
scratch.rmdir()
p.rmdir()
print(json.dumps({'status':'PASS','owned_private_test_directory_removed':not p.exists()}))
`;
const result=execFileSync('ssh',['-o','BatchMode=yes','-p','65002','u963318110@157.173.208.249','/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python -B -'],{input:script,encoding:'utf8',timeout:15000});
fs.writeFileSync('artifacts/ocr-light-header/linux-cleanup.json',result);console.log(result.trim());
