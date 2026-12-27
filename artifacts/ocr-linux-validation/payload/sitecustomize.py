"""Staged interpreter guard; never installed into the shared Python environment."""
import json
import os
import sys

if os.environ.get('TEST_NETWORK_GUARD') == '1':
    root=os.environ['TEST_ROOT']
    def record(value):
        with open(os.path.join(root,'network-guard.jsonl'),'a',encoding='utf-8') as f:
            f.write(json.dumps(value)+'\n')
    record({'event':'guard-loaded','pid':os.getpid()})
    def audit(event,args):
        if event in ('socket.connect','socket.bind','socket.getaddrinfo'):
            record({'event':'network-blocked','pid':os.getpid(),'operation':event})
            raise RuntimeError('Network disabled for isolated OCR validation')
    sys.addaudithook(audit)
