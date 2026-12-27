import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { env } from "../config/env.js";

export interface DatabaseCredentials {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

interface EncryptedConfigFile {
  version: 1;
  algorithm: "aes-256-gcm";
  iv: string;
  authTag: string;
  ciphertext: string;
}

function encryptionKey(): Buffer {
  if (!env.APP_ENCRYPTION_KEY) {
    throw new Error("APP_ENCRYPTION_KEY is not configured on the server.");
  }
  return Buffer.from(env.APP_ENCRYPTION_KEY, "hex");
}

export function privateDataDirectory(): string {
  const directory = isAbsolute(env.PRIVATE_DATA_DIR)
    ? resolve(env.PRIVATE_DATA_DIR)
    : resolve(process.cwd(), env.PRIVATE_DATA_DIR);
  if (env.PUBLIC_WEB_ROOT) {
    const publicRoot = resolve(env.PUBLIC_WEB_ROOT);
    const pathFromPublicRoot = relative(publicRoot, directory);
    if (pathFromPublicRoot === "" || (!pathFromPublicRoot.startsWith(`..${sep}`) && pathFromPublicRoot !== ".." && !isAbsolute(pathFromPublicRoot))) {
      throw new Error("PRIVATE_DATA_DIR must be outside PUBLIC_WEB_ROOT.");
    }
  }
  return directory;
}

export function databaseConfigPath(): string {
  return resolve(privateDataDirectory(), "database-config.enc");
}

export async function installationExists(): Promise<boolean> {
  try {
    await readFile(databaseConfigPath());
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function saveDatabaseCredentials(credentials: DatabaseCredentials): Promise<void> {
  const key = encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(credentials), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const payload: EncryptedConfigFile = {
    version: 1,
    algorithm: "aes-256-gcm",
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };

  const directory = privateDataDirectory();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700).catch(() => undefined);
  const target = databaseConfigPath();
  const temporary = `${target}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(temporary, JSON.stringify(payload), { encoding: "utf8", mode: 0o600, flag: "wx" });
  await chmod(temporary, 0o600).catch(() => undefined);
  await rename(temporary, target);
  await chmod(target, 0o600).catch(() => undefined);
}

export async function loadDatabaseCredentials(): Promise<DatabaseCredentials> {
  const raw = await readFile(databaseConfigPath(), "utf8");
  const payload = JSON.parse(raw) as EncryptedConfigFile;
  if (payload.version !== 1 || payload.algorithm !== "aes-256-gcm") {
    throw new Error("Unsupported encrypted database configuration format.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  const parsed = JSON.parse(plaintext) as DatabaseCredentials;
  return parsed;
}

