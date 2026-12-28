from pathlib import Path
import zipfile, hashlib, json
root=Path.cwd()
old=root/'artifacts/releases/hostinger-customer-ntn-20261228/Union_Traders_Customer_NTN_2026-12-28.zip'
assert hashlib.sha256(old.read_bytes()).hexdigest()=='71f2a75878884040ac010bd727caca7f421d930e9ef4f3694ce1adbe78e2b066'
with zipfile.ZipFile(old) as z:
    assert z.testzip() is None
    original={n:z.read(n) for n in z.namelist() if not n.endswith('/')}
files=dict(original)
name='BuildTrack_OCR_V2_4_FINAL/buildtrack_ocr.py'
assert name in files
files[name]=(root/name).read_bytes()
assert [n for n in files if files[n]!=original[n]]==[name]
outdir=root/'artifacts/releases/hostinger-ocr-light-header-20261228'
outdir.mkdir(exist_ok=True)
out=outdir/'Union_Traders_OCR_Light_Header_2026-12-28.zip'
with zipfile.ZipFile(out,'x',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for n,b in sorted(files.items()): z.writestr(n,b)
manifest={'archive_sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'source_build':'01a2bc90-e9f4-7f33-911a-6609db62646d','files':[{'path':n,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()} for n,b in sorted(files.items())]}
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None
    for item in manifest['files']: assert hashlib.sha256(z.read(item['path'])).hexdigest()==item['sha256']
Path(str(out)+'.manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
meta={'package':out.relative_to(root).as_posix(),'sha256':manifest['archive_sha256'],'bytes':out.stat().st_size,'files':len(files),'changed':[name],'added':[],'removed':[],'rollback_package':old.relative_to(root).as_posix(),'rollback_sha256':hashlib.sha256(old.read_bytes()).hexdigest(),'adapter_unchanged':files['server/hostinger.cjs']==original['server/hostinger.cjs']}
(root/'artifacts/ocr-light-header/package.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta,indent=2))
