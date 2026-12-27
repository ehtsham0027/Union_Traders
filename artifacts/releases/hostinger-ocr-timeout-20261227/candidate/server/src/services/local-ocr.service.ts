import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { OcrIpcWorker } from './ocr-ipc.service.js';
import { OcrIpcError } from './ocr-ipc-protocol.js';

const engineDirectory = fileURLToPath(new URL("../../../BuildTrack_OCR_V2_4_FINAL/", import.meta.url));
let worker: ChildProcess | undefined;
let restart: ReturnType<typeof setTimeout> | undefined;
let ready = false;
let stopping = false;
let shutdown: Promise<void> | undefined;
let ipc: OcrIpcWorker | undefined;

export function ocrAvailable(): boolean {
  return env.OCR_MODE === "external" ? !!env.OCR_API_TOKEN : env.OCR_LOCAL_TRANSPORT === 'stdio' ? !!ipc?.available : ready;
}

export function extractLocalOcr(pdf: Buffer, fileName: string): Promise<Record<string, unknown>> {
  return ipc ? ipc.extract(pdf, fileName) : Promise.reject(new OcrIpcError(503));
}

export function startLocalOcr(): void {
  if (env.OCR_MODE !== "local" || worker || ipc || restart || stopping) return;
  ready = false;
  // Ignore any legacy external URL/token when local mode is selected.
  env.OCR_API_TOKEN = randomBytes(32).toString("hex");
  env.OCR_URL = "http://127.0.0.1:1/ocr";
  const bundledPython = resolve(engineDirectory, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  const python = env.OCR_PYTHON || (existsSync(bundledPython) ? bundledPython : process.platform === "win32" ? "python" : "python3");
  const windowsTesseract = resolve(process.env.ProgramFiles || "C:/Program Files", "Tesseract-OCR/tesseract.exe");
  const tesseract = env.TESSERACT_CMD || (process.platform === "win32" && existsSync(windowsTesseract) ? windowsTesseract : "tesseract");
  if (env.OCR_LOCAL_TRANSPORT === 'stdio') {
    ipc = new OcrIpcWorker({ executable: python, args: ['-u', 'stdio_worker.py'], cwd: engineDirectory,
      environment: { ...process.env, TESSERACT_CMD: tesseract }, log: message => console.log(message) });
    ipc.start(); return;
  }
  const child = spawn(python, ["-u", "managed.py"], {
    cwd: engineDirectory, windowsHide: true,
    env: { ...process.env, OCR_API_TOKEN: env.OCR_API_TOKEN, TESSERACT_CMD: tesseract, PYTHONUNBUFFERED: "1" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  worker = child;
  // Closing stdin also stops the Python worker if the parent crashes.
  child.stdin?.on("error", () => {});
  const startupTimeout = setTimeout(() => {
    console.error("Local OCR startup timed out. Check Python dependencies and Tesseract.");
    child.kill();
  }, 30000);
  startupTimeout.unref();
  const output = createInterface({ input: child.stdout! });
  output.on("line", (line: string) => {
    if (!line.startsWith("BUILDTRACK_READY:") || stopping) return;
    try {
      const { port } = JSON.parse(line.slice("BUILDTRACK_READY:".length));
      if (!Number.isInteger(port) || port < 1 || port > 65535) return;
      env.OCR_URL = `http://127.0.0.1:${port}/ocr`;
      ready = true;
      clearTimeout(startupTimeout);
      console.log("Bundled BuildTrack OCR ready (private local service).");
    } catch { /* Ignore non-protocol output. */ }
  });
  // Diagnostics contain runtime paths/errors, never the environment/token.
  const errors = createInterface({ input: child.stderr! });
  errors.on("line", (line: string) => console.error(`[OCR] ${line}`));
  child.on("error", () => console.error("Could not start local OCR. Run npm run ocr:setup; check OCR_PYTHON and TESSERACT_CMD."));
  child.on("close", () => {
    clearTimeout(startupTimeout);
    output.close(); errors.close();
    ready = false;
    worker = undefined;
    if (!stopping) {
      console.error("Local OCR stopped. Retrying in 15 seconds; manual entry remains available.");
      restart = setTimeout(() => { restart = undefined; startLocalOcr(); }, 15000);
      restart.unref();
    }
  });
}

export function stopLocalOcr(): Promise<void> {
  if (shutdown) return shutdown;
  stopping = true;
  if (ipc) { shutdown = ipc.stop(); return shutdown; }
  ready = false;
  if (restart) { clearTimeout(restart); restart = undefined; }
  const child = worker;
  shutdown = child ? new Promise<void>((done) => {
    const force = setTimeout(() => { child.kill(); }, 7000);
    force.unref();
    child.once("close", () => { clearTimeout(force); done(); });
    child.stdin?.end();
  }) : Promise.resolve();
  return shutdown;
}
