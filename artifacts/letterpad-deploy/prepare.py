from pathlib import Path
import hashlib,zipfile,json,shutil
root=Path.cwd()
old=root/'artifacts/releases/hostinger-ocr-light-header-20261228/Union_Traders_OCR_Light_Header_2026-12-28.zip'
assert hashlib.sha256(old.read_bytes()).hexdigest()=='c0176b4818919fff050769c3d9ac9516bc2a1d1bc2e21221f5001a1646d29405'
candidate=root/'artifacts/releases/hostinger-letterpad-20261228/candidate'
assert not candidate.exists()
candidate.mkdir(parents=True)
with zipfile.ZipFile(old) as z:
 assert z.testzip() is None
 for item in z.infolist():
  dest=candidate/item.filename
  assert dest.resolve().is_relative_to(candidate.resolve()) and not item.filename.startswith('/')
 z.extractall(candidate)
allowlist=['src/pages/Settings.tsx','src/components/PrintPaperControls.tsx','server/src/routes/settings.routes.ts','server/src/services/document-print.service.ts','server/src/services/studio-render-worker.ts','server/src/services/letterpad-print.service.ts','server/src/services/letterpad-pdf.service.ts','server/src/shared/letterpad.ts']
test_files=['server/tests/letterpad.test.ts','server/tests/print-preservation.test.ts','server/tests/pdf-text.ts','tests/letterpad-acceptance.mts']
for name in allowlist+test_files:
 dest=candidate/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(root/name,dest)
(root/'artifacts/letterpad-deploy/candidate.json').write_text(json.dumps({'candidate':candidate.relative_to(root).as_posix(),'baseline':old.relative_to(root).as_posix(),'source_allowlist':allowlist,'test_files':test_files},indent=2)+'\n')
print(json.dumps({'candidate':str(candidate),'overlaid_sources':len(allowlist),'staged_tests':len(test_files)}))
