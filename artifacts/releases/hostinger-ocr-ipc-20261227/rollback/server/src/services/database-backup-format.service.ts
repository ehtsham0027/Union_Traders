import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto';
import {gzipSync, gunzipSync} from 'node:zlib';
import {readFile, stat, open, rename, rm} from 'node:fs/promises';
import JSZip from 'jszip';

// Deliberate resource envelope for this installation. Fail closed, never truncate.
export const MAX_BACKUP_BYTES = 256 * 1024 * 1024;
export const backupHash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
export const externalFilesWarning = 'Database only: uploaded PDFs, images, Studio assets, preserved PDFs, application source, configuration and recovery keys are NOT included. Existing file references require separate file recovery.';
export type TableProof = {rows: number; sha256: string};
export type DatabaseManifest = {
  format: 'uts-database-v1'; id: string; createdAt: string; databaseVersion: string; databaseName: string;
  sqlBytes: number; sqlSha256: string; tables: Record<string, TableProof>;
  schemaSha256: string; objects: {type: string; name: string}[]; migrations: string[];
  scope: 'database-only'; warning: string;
};
export type BackupHeader = {format: 'uts-database-zip-v1'; keyId: string; iv: string; tag: string; ciphertextSha256: string};

// --complete-insert --skip-extended-insert emits one escaped SQL line per row.
// Hash sorted row hashes, avoiding collation/order-dependent comparison. Schema
// hash deliberately ignores AUTO_INCREMENT counters and dump connection settings.
export function sqlProof(sql: Buffer, tableNames: string[]) {
  if (sql.length > MAX_BACKUP_BYTES) throw new Error('Database dump exceeds the 256 MiB safety limit.');
  const rows: Record<string, string[]> = Object.fromEntries(tableNames.map(name => [name, []]));
  const schema: string[] = [];
  for (const line of sql.toString('utf8').split('\n')) {
    const match = /^INSERT INTO `((?:``|[^`])+)` \(/.exec(line);
    if (match) {
      const name = match[1].replaceAll('``', '`');
      if (!rows[name]) throw new Error('Dump contains an undeclared table.');
      rows[name].push(backupHash(line));
    } else if (!/^\s*(?:\/\*!|SET |LOCK |UNLOCK |--|$|DELIMITER)/.test(line)) {
      schema.push(line.replace(/ AUTO_INCREMENT=\d+/g, ''));
    }
  }
  return {tables: Object.fromEntries(Object.entries(rows).map(([name, hashes]) => [name, {rows: hashes.length, sha256: backupHash(hashes.sort().join('\n'))}])), schemaSha256: backupHash(schema.join('\n'))};
}

export async function packDatabase(sql: Buffer, manifest: DatabaseManifest, key: Buffer, keyId: string) {
  const iv = randomBytes(12);
  const aad = Buffer.from(JSON.stringify({format: 'uts-database-zip-v1', keyId}));
  const cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(aad);
  // All sensitive metadata, including schema/table/record identities, is encrypted.
  const payload = gzipSync(Buffer.from(JSON.stringify({manifest, sql: sql.toString('base64')})));
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  const header: BackupHeader = {format: 'uts-database-zip-v1', keyId, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertextSha256: backupHash(ciphertext)};
  const zip = new JSZip();
  zip.file('header.json', JSON.stringify(header)); zip.file('database.gcm', ciphertext);
  return zip.generateAsync({type: 'nodebuffer', compression: 'STORE'});
}

export async function unpackDatabase(bytes: Buffer, key: Buffer, keyId: string) {
  if (bytes.length > MAX_BACKUP_BYTES || bytes.readUInt32LE(0) !== 0x04034b50) throw new Error('Unsupported or oversized database ZIP.');
  // Our format has exactly two STORE entries. Validate central-directory sizes
  // before asking the ZIP library to allocate/decompress anything.
  const eocd = bytes.length - 22;
  if (eocd < 0 || bytes.readUInt32LE(eocd) !== 0x06054b50 || bytes.readUInt16LE(eocd + 10) !== 2 || bytes.readUInt16LE(eocd + 20) !== 0) throw new Error('Invalid database ZIP directory.');
  let at = bytes.readUInt32LE(eocd + 16); const names = new Set<string>();
  for (let i = 0; i < 2; i++) {
    if (at + 46 > eocd || bytes.readUInt32LE(at) !== 0x02014b50 || bytes.readUInt16LE(at + 10) !== 0) throw new Error('Unexpected ZIP encoding.');
    const size = bytes.readUInt32LE(at + 24), compressed = bytes.readUInt32LE(at + 20), n = bytes.readUInt16LE(at + 28);
    const name = bytes.subarray(at + 46, at + 46 + n).toString('utf8');
    if (names.has(name) || !['header.json', 'database.gcm'].includes(name) || size !== compressed || size > MAX_BACKUP_BYTES || (name === 'header.json' && size > 2048)) throw new Error('Unexpected ZIP entry.');
    names.add(name); at += 46 + n + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  if (at !== eocd) throw new Error('Invalid ZIP directory length.');
  const zip = await JSZip.loadAsync(bytes, {checkCRC32: true});
  if (Object.keys(zip.files).length !== 2 || !zip.file('header.json') || !zip.file('database.gcm')) throw new Error('Invalid ZIP entries.');
  const header = JSON.parse(await zip.file('header.json')!.async('string')) as BackupHeader;
  if (header.format !== 'uts-database-zip-v1' || header.keyId !== keyId) throw new Error('Recovery key does not match this backup.');
  const ciphertext = await zip.file('database.gcm')!.async('nodebuffer');
  if (backupHash(ciphertext) !== header.ciphertextSha256) throw new Error('Encrypted payload checksum failed.');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(header.iv, 'base64'));
  decipher.setAAD(Buffer.from(JSON.stringify({format: header.format, keyId: header.keyId})));
  decipher.setAuthTag(Buffer.from(header.tag, 'base64'));
  // Authentication completes before decompression, parsing or importing SQL.
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const decoded = JSON.parse(gunzipSync(plain, {maxOutputLength: MAX_BACKUP_BYTES * 1.5}).toString('utf8'));
  const manifest = decoded.manifest as DatabaseManifest;
  const sql = Buffer.from(decoded.sql, 'base64');
  if (manifest.format !== 'uts-database-v1' || manifest.scope !== 'database-only' || !/^[a-f0-9]{32}$/.test(manifest.id) || manifest.sqlBytes !== sql.length || manifest.sqlSha256 !== backupHash(sql)) throw new Error('Database manifest integrity failed.');
  const proof = sqlProof(sql, Object.keys(manifest.tables));
  if (JSON.stringify(proof.tables) !== JSON.stringify(manifest.tables) || proof.schemaSha256 !== manifest.schemaSha256) throw new Error('Database row/schema manifest failed.');
  return {manifest, sql};
}

export async function boundedBackupRead(path: string) {
  if ((await stat(path)).size > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 256 MiB safety limit.');
  return readFile(path);
}

export async function atomicBackupWrite(path: string, bytes: Buffer | string) {
  const partial = path + '.' + randomBytes(6).toString('hex') + '.partial';
  try {
    const fd = await open(partial, 'wx', 0o600);
    try { await fd.writeFile(bytes); await fd.sync(); } finally { await fd.close(); }
    await rename(partial, path);
  } finally { await rm(partial, {force: true}); }
}
