from pathlib import Path
import zipfile,hashlib,json
root=Path.cwd()
old=root/'artifacts/releases/hostinger-login-20261227/Union_Traders_Login_Viewport_Fix_2026-12-27.zip'
assert hashlib.sha256(old.read_bytes()).hexdigest()=='040a28539e98b9ce2361c86d7c473eec7d8e65bbca58cfe62722210022a1fad5'
candidate=root/'artifacts/releases/hostinger-ocr-timeout-20261227/candidate'
outdir=root/'artifacts/releases/hostinger-customer-ntn-20261228'
outdir.mkdir(exist_ok=True)
out=outdir/'Union_Traders_Customer_NTN_2026-12-28.zip'
with zipfile.ZipFile(old) as z:
 assert z.testzip() is None
 original={n:z.read(n) for n in z.namelist() if not n.endswith('/')}
files={n:b for n,b in original.items() if not n.startswith('dist/')}
files['src/pages/MasterData.tsx']=(root/'src/pages/MasterData.tsx').read_bytes()
for p in (candidate/'dist').rglob('*'):
 if p.is_file():files[p.relative_to(candidate).as_posix()]=p.read_bytes()
changed=[n for n,b in files.items() if n in original and b!=original[n]]
assert all(n=='src/pages/MasterData.tsx' or n.startswith('dist/') for n in changed)
with zipfile.ZipFile(out,'x',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for n,b in sorted(files.items()):z.writestr(n,b)
manifest={'archive_sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'source_build':'01a2b742-c727-7ee5-b1c7-f5aa6851b58c','files':[{'path':n,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()} for n,b in sorted(files.items())]}
with zipfile.ZipFile(out) as z:
 assert z.testzip() is None
 for f in manifest['files']:assert hashlib.sha256(z.read(f['path'])).hexdigest()==f['sha256']
Path(str(out)+'.manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
meta={'package':out.relative_to(root).as_posix(),'sha256':manifest['archive_sha256'],'bytes':out.stat().st_size,'files':len(files),'changed':changed,'added':sorted(set(files)-set(original)),'removed':sorted(set(original)-set(files)),'rollback_package':old.relative_to(root).as_posix(),'rollback_sha256':hashlib.sha256(old.read_bytes()).hexdigest(),'backend_unchanged':all(files[n]==b for n,b in original.items() if n.startswith('server/'))}
assert meta['backend_unchanged']
(root/'artifacts/customer-ntn/package.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta,indent=2))
