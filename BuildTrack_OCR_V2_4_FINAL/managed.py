"""Private app-managed runtime. A closed parent pipe shuts down this worker."""
import asyncio
import json
import os
import shutil
import socket
import subprocess
import sys
import threading

import uvicorn
from api import app
from buildtrack_ocr import TESSERACT


class ManagedServer(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if self.started:
            print('BUILDTRACK_READY:' + json.dumps({'port': sockets[0].getsockname()[1]}), flush=True)


async def main():
    if not os.environ.get('OCR_API_TOKEN'):
        raise RuntimeError('The application must supply a private OCR token')
    if not shutil.which(TESSERACT):
        raise RuntimeError('Tesseract is unavailable; install it or set TESSERACT_CMD')
    languages = subprocess.run([TESSERACT, '--list-langs'], capture_output=True, text=True, check=True, timeout=10)
    if 'eng' not in languages.stdout.split():
        raise RuntimeError('Install the Tesseract English trained data')
    # Let the OS allocate a free loopback port, including when multiple apps run.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(('127.0.0.1', 0))
        listener.listen(128)
        server = ManagedServer(uvicorn.Config(app, log_level='warning', access_log=False, timeout_graceful_shutdown=5))
        loop = asyncio.get_running_loop()

        def watch_parent():
            sys.stdin.buffer.read()
            loop.call_soon_threadsafe(setattr, server, 'should_exit', True)

        threading.Thread(target=watch_parent, daemon=True).start()
        await server.serve(sockets=[listener])


if __name__ == '__main__':
    asyncio.run(main())
