#!/home/u963318110/domains/firms.mzpospro.com/ocr-runtime/python-env/bin/python
"""Test-only fault injector; delegates startup checks, stops only its own real child."""
import json
import os
import signal
import subprocess
import sys

real = os.environ['TEST_REAL_TESSERACT']
if '--list-langs' in sys.argv or '--version' in sys.argv:
    os.execv(real, [real, *sys.argv[1:]])
child = subprocess.Popen([real, *sys.argv[1:]])
os.kill(child.pid, signal.SIGSTOP)
event = {'pid': child.pid, 'wrapper': os.getpid(), 'pgid': os.getpgid(child.pid)}
with open(os.environ['TEST_OBSERVER_FILE'], 'x', encoding='utf-8') as f:
    json.dump(event, f)
child.wait()
