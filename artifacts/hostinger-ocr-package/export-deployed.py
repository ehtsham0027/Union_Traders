"""Read-only export of allowlisted deployed application code; writes only stdout."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import zipfile

os.nice(15)
root=Path('/home/u963318110/domains/firms.mzpospro.com/hbuilds/versions/01a2b681-109e-765a-a50f-db5e79e71763/nodejs')
trees=['dist','public','src','server/dist','server/src','server/scripts','server/migrations']
files=['package.json','package-lock.json','index.html','vite.config.ts','tsconfig.json','tsconfig.app.json','tsconfig.node.json',
       'server/package.json','server/tsconfig.json','server/app.cjs','server/hostinger.cjs']
files += ['BuildTrack_OCR_V2_4_FINAL/'+n for n in ['buildtrack_ocr.py','purchase_postprocess.py','native_financial_docs.py','managed.py','api.py','requirements.txt']]
for tree in trees:
    files += [str(p.relative_to(root)) for p in (root/tree).rglob('*') if p.is_file() and not p.is_symlink()]
files=sorted(set(files))
blocked={'node_modules','__pycache__','.venv','tests','test_samples','test_outputs','uploads','private-data','app-private','ocr-runtime','.git'}
out=io.BytesIO(); manifest=[]
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for name in files:
        p=root/name
        assert not p.is_symlink() and not blocked.intersection(p.relative_to(root).parts)
        assert not p.name.startswith('.env') and p.suffix not in ['.log','.enc','.pyc','.zip','.sql']
        before=p.stat();data=p.read_bytes();after=p.stat()
        assert (before.st_size,before.st_mtime_ns)==(after.st_size,after.st_mtime_ns)
        assert len(data)<16*1024*1024
        info=zipfile.ZipInfo(name,(2026,12,27,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o100644<<16
        z.writestr(info,data)
        manifest.append({'path':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
blob=out.getvalue()
print(json.dumps({'source_root':str(root),'files':manifest,'archive_bytes':len(blob),'sha256':hashlib.sha256(blob).hexdigest(),'archive_base64':base64.b64encode(blob).decode('ascii')}))
