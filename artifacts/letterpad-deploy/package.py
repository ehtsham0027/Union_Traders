from pathlib import Path
import hashlib,zipfile,json
root=Path.cwd()
info=json.loads((root/'artifacts/letterpad-deploy/candidate.json').read_text())
candidate=root/info['candidate'];old=root/info['baseline']
assert hashlib.sha256(old.read_bytes()).hexdigest()=='c0176b4818919fff050769c3d9ac9516bc2a1d1bc2e21221f5001a1646d29405'
with zipfile.ZipFile(old) as z:
 assert z.testzip() is None
 original={n:z.read(n) for n in z.namelist() if not n.endswith('/')}
files={n:b for n,b in original.items() if not n.startswith(('dist/','server/dist/'))}
for name in info['source_allowlist']:files[name]=(candidate/name).read_bytes()
for directory in ['dist','server/dist']:
 for p in (candidate/directory).rglob('*'):
  if p.is_file():files[p.relative_to(candidate).as_posix()]=p.read_bytes()
allowed_compiled=set()
for name in info['source_allowlist']:
 if name.startswith('server/src/'):
  stem=name.replace('server/src/','server/dist/')[:-3]
  allowed_compiled.update(stem+ext for ext in ['.js','.js.map','.d.ts'])
changed=[n for n in files if n in original and files[n]!=original[n]]
added=sorted(set(files)-set(original));removed=sorted(set(original)-set(files))
assert all(n.startswith('dist/') or n in info['source_allowlist'] or n in allowed_compiled for n in changed+added+removed),(changed,added,removed)
assert files['server/hostinger.cjs']==original['server/hostinger.cjs']
assert files['BuildTrack_OCR_V2_4_FINAL/buildtrack_ocr.py']==original['BuildTrack_OCR_V2_4_FINAL/buildtrack_ocr.py']
assert files['server/src/shared/document-studio/print-contract.ts']==original['server/src/shared/document-studio/print-contract.ts'],'Unrelated GST schema must be excluded'
assert files['src/pages/MasterData.tsx']==original['src/pages/MasterData.tsx'],'Unrelated firm UI must be excluded'
out=candidate.parent/'Union_Traders_Letterpad_2026-12-28.zip'
with zipfile.ZipFile(out,'x',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for n,b in sorted(files.items()):z.writestr(n,b)
manifest={'archive_sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'source_build':'01a2bd08-8b84-728b-8ffc-86fafb4ca390','files':[{'path':n,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()} for n,b in sorted(files.items())]}
with zipfile.ZipFile(out) as z:
 assert z.testzip() is None
 for f in manifest['files']:assert hashlib.sha256(z.read(f['path'])).hexdigest()==f['sha256']
Path(str(out)+'.manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
meta={'package':out.relative_to(root).as_posix(),'sha256':manifest['archive_sha256'],'bytes':out.stat().st_size,'files':len(files),'changed':changed,'added':added,'removed':removed,'rollback_package':old.relative_to(root).as_posix(),'rollback_sha256':hashlib.sha256(old.read_bytes()).hexdigest(),'adapter_unchanged':True,'ocr_unchanged':True,'firm_tax_changes_excluded':True}
(root/'artifacts/letterpad-deploy/package.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta,indent=2))
