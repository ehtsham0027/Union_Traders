import os,sys,subprocess,signal,time,json,resource
from pathlib import Path
root=Path(__file__).resolve().parent
assert root.parent==Path('/home/u963318110') and root.name.startswith('uts-ocr-light-check-')
os.umask(0o077);os.nice(15)
runtime='/home/u963318110/domains/firms.mzpospro.com/ocr-runtime'
env={'PATH':'/usr/bin:/bin','HOME':str(root),'TMPDIR':str(root),'PYTHONDONTWRITEBYTECODE':'1','OMP_THREAD_LIMIT':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','OPENCV_FOR_THREADS_NUM':'1','TESSERACT_CMD':runtime+'/tesseract/bin/tesseract'}
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(45,45))
 resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024*1024,32*1024*1024))
 resource.setrlimit(resource.RLIMIT_NOFILE,(128,128))
child=subprocess.Popen(['/opt/alt/alt-nodejs22/root/usr/bin/node','--max-old-space-size=192',str(root/'linux-acceptance.mjs'),sys.argv[1]],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,preexec_fn=limits)
try:
 out,err=child.communicate(timeout=100)
 if child.returncode:print(json.dumps({'status':'FAIL','exit':child.returncode,'diagnostics':err.decode(errors='replace')[-1500:]}));sys.exit(1)
 print(out.decode(),end='')
finally:
 if child.poll() is None:
  os.killpg(child.pid,signal.SIGKILL);child.wait()
