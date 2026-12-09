import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { privateDataDirectory } from "./database-config.service.js";
export function localMailboxEnabled() { return env.NODE_ENV === "development" && env.LOCAL_MAILBOX === "true"; }
export async function saveLocalEmail(to: string, subject: string, text: string) {
  const directory = resolve(privateDataDirectory(), "local-mail"); await mkdir(directory, { recursive: true, mode: 0o700 });
  const message = { id: randomBytes(12).toString("hex"), to, subject, text, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString() };
  await writeFile(resolve(directory, `${message.id}.json`), JSON.stringify(message), { flag: "wx", mode: 0o600 });
}
export async function localMessages() {
  const directory = resolve(privateDataDirectory(), "local-mail");
  let files: string[]; try { files = await readdir(directory); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
  const messages = [];
  for (const file of files.filter(name => /^[a-f0-9]{24}\.json$/.test(name))) {
    const path = resolve(directory, file), message = JSON.parse(await readFile(path, "utf8"));
    if (new Date(message.expiresAt).getTime() <= Date.now()) await unlink(path).catch(() => undefined);
    else messages.push(message);
  }
  return messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
}
