"""Bounded sequential runner. Inspect/signal only descendants started by this runner."""
import json
import os
import pathlib
import resource
import signal
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent
NODE = '/opt/alt/alt-nodejs22/root/usr/bin/node'
PYTHON = '/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python'
TESSERACT = '/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/tesseract/bin/tesseract'
assert ROOT.parent == pathlib.Path('/home/u963318110') and ROOT.name.startswith('uts-ocr-ipc-linux-')
os.umask(0o077)
os.nice(15)
resource.setrlimit(resource.RLIMIT_AS, (1536*1024*1024, 1536*1024*1024))
resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
resource.setrlimit(resource.RLIMIT_FSIZE, (16*1024*1024, 16*1024*1024))
resource.setrlimit(resource.RLIMIT_NOFILE, (128, 128))
env = {'PATH':'/usr/bin:/bin', 'HOME':str(ROOT), 'TMPDIR':str(ROOT/'tmp'),
       'PYTHONDONTWRITEBYTECODE':'1', 'PYTHONUNBUFFERED':'1',
       'OPENBLAS_NUM_THREADS':'1','OMP_NUM_THREADS':'1','OMP_THREAD_LIMIT':'1','OPENCV_FOR_THREADS_NUM':'1',
       'TESSERACT_CMD':TESSERACT,'TEST_PYTHON':PYTHON,'TEST_REAL_TESSERACT':TESSERACT,
       'PYTHONPATH':str(ROOT),'TEST_NETWORK_GUARD':'1','TEST_ROOT':str(ROOT)}
(ROOT/'tmp').mkdir(mode=0o700, exist_ok=True)

def info(pid):
    try:
        p=pathlib.Path('/proc')/str(pid)
        fields=(p/'stat').read_text().split(') ',1)[1].split()
        status=(p/'status').read_text().splitlines()
        rss=next((int(x.split()[1]) for x in status if x.startswith('VmRSS:')),0)
        children=[int(x) for x in (p/'task'/str(pid)/'children').read_text().split()]
        return {'start':fields[19], 'state':fields[0], 'rss':rss, 'children':children}
    except (FileNotFoundError, ProcessLookupError):
        return None

def run(label, command, budget=100):
    started=time.monotonic(); seen={}; peak=0; peak_count=0; reason=None
    with open(ROOT/(label+'.log'),'w',encoding='utf-8') as log:
        child=subprocess.Popen(command, cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        while True:
            queue=[child.pid]; total=0; active=0; visited=set()
            while queue:
                pid=queue.pop()
                if pid in visited: continue
                visited.add(pid); data=info(pid)
                if data:
                    seen[pid]=data['start']; queue+=data['children']
            for pid,start in list(seen.items()):
                data=info(pid)
                if data and data['start']==start and data['state']!='Z':
                    total+=data['rss']; active+=1
            peak=max(peak,total); peak_count=max(peak_count,active)
            if total>512*1024: reason='aggregate RSS exceeded 512 MiB'
            if time.monotonic()-started>budget: reason='wall deadline exceeded'
            if reason:
                for pid,start in list(seen.items()):
                    data=info(pid)
                    if data and data['start']==start and data['state']!='Z':
                        try: os.kill(pid,signal.SIGKILL)
                        except ProcessLookupError: pass
                break
            if child.poll() is not None: break
            time.sleep(.05)
        exit_code=child.wait()
    leftovers=[]; zombies=[]
    time.sleep(.3)
    for pid,start in seen.items():
        data=info(pid)
        if data and data['start']==start:
            if data['state']=='Z': zombies.append(pid)
            else:
                leftovers.append(pid)
                try: os.kill(pid,signal.SIGKILL)
                except ProcessLookupError: pass
    result={'label':label,'command':command,'exit_code':exit_code,'seconds':round(time.monotonic()-started,3),
            'peak_tree_rss_kib':peak,'peak_active_processes':peak_count,'guard_abort':reason,
            'active_leftovers':leftovers,'zombies_after_runner':zombies}
    with open(ROOT/'runs.jsonl','a',encoding='utf-8') as f: f.write(json.dumps(result)+'\n')
    print(json.dumps(result),flush=True)
    if reason or leftovers: sys.exit(2)
    return exit_code

if sys.argv[1]=='generate':
    sys.exit(run('generate',[PYTHON,'-B','generate.py'],30))
elif sys.argv[1]=='protocol':
    sys.exit(run('protocol',[NODE,'--max-old-space-size=192','--test','--test-concurrency=1','server/tests/ocr-ipc.test.mjs'],45))
elif sys.argv[1]=='native':
    sys.exit(run('native',[NODE,'--max-old-space-size=192','linux-harness.mjs'],100))
elif sys.argv[1]=='direct':
    sys.exit(run('direct',[PYTHON,'-B','direct-diagnostic.py'],30))
elif sys.argv[1]=='python-protocol':
    sys.exit(run('python-protocol',[PYTHON,'-B','-m','unittest','-v','test_stdio_worker.ProtocolTests'],30))
else:
    raise ValueError('Unknown test selection')
