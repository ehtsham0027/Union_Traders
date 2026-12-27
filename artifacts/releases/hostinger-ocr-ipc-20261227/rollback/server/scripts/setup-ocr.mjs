import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const serverRoot = fileURLToPath(new URL('../', import.meta.url));
const engineRoot = resolve(serverRoot, '../BuildTrack_OCR_V2_4_FINAL');
dotenv.config({ path: resolve(serverRoot, '.env'), quiet: true });
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: engineRoot, stdio: 'inherit', windowsHide: true, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status}).`);
}
try {
  const venvPython = resolve(engineRoot, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (!process.env.OCR_PYTHON && !existsSync(venvPython)) {
    run(process.platform === 'win32' ? 'python' : 'python3', ['-m', 'venv', resolve(engineRoot, '.venv')]);
  }
  const python = process.env.OCR_PYTHON || venvPython;
  run(python, ['-m', 'pip', 'install', '-r', resolve(engineRoot, 'requirements.txt')]);
  const windowsTesseract = resolve(process.env.ProgramFiles || 'C:/Program Files', 'Tesseract-OCR/tesseract.exe');
  const tesseract = process.env.TESSERACT_CMD || (process.platform === 'win32' && existsSync(windowsTesseract) ? windowsTesseract : 'tesseract');
  run(python, ['-c', "import os, shutil, subprocess; from buildtrack_ocr import process_pdf; executable=os.environ['TESSERACT_CMD']; assert shutil.which(executable), 'Install Tesseract or set TESSERACT_CMD'; result=subprocess.run([executable, '--list-langs'], capture_output=True, text=True, check=True, timeout=10); assert 'eng' in result.stdout.split(), 'Install Tesseract English trained data'; print('Bundled OCR dependencies and Tesseract English data are ready.')"], {
    env: { ...process.env, TESSERACT_CMD: tesseract },
  });
  console.log('Run npm run dev at the repository root. Node will start OCR privately.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
