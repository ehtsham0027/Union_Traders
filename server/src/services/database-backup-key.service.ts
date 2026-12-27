import {spawn, execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {dirname, resolve, relative, isAbsolute, sep} from 'node:path';
import {privateDataDirectory} from './database-config.service.js';
import {backupHash} from './database-backup-format.service.js';

const execute = promisify(execFile);
export const databaseBackupDirectory = () => {
  const path = resolve(process.env.DATABASE_BACKUP_DIR || resolve(privateDataDirectory(), 'database-backups'));
  for (const root of [process.env.PUBLIC_WEB_ROOT, resolve(process.cwd(), '../dist'), resolve(process.cwd(), '../public')].filter(Boolean) as string[]) {
    const rel = relative(resolve(root), path);
    if (!rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep))) throw new Error('Backup storage must be outside all public web roots.');
  }
  return path;
};
export const databaseBackupKeyPath = () => resolve(process.env.DATABASE_BACKUP_KEY_FILE || resolve(privateDataDirectory(), 'database-backup-key.dpapi'));
export function assertSeparateKey(path: string) {
  const rel = relative(databaseBackupDirectory(), resolve(path));
  if (!rel || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel))) throw new Error('Recovery key must be outside the backup destination.');
}

export async function restrictBackupPath(path: string, directory = false) {
  if (process.platform !== 'win32') return;
  // Replace the complete DACL: /inheritance:r and /grant:r alone leave grants
  // to unrelated explicit trustees in place. The executing identity is the
  // dedicated application/task identity; SYSTEM is the only additional grant.
  const script = `$ErrorActionPreference='Stop';
    $p='${resolve(path).replaceAll("'", "''")}';
    $item=Get-Item -LiteralPath $p -Force;
    if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Reparse point rejected'};
    $user=[Security.Principal.WindowsIdentity]::GetCurrent().User;
    $system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18');
    $acl=[Security.AccessControl.${directory ? 'DirectorySecurity' : 'FileSecurity'}]::new();
    $acl.SetAccessRuleProtection($true,$false);
    $inherit=[Security.AccessControl.InheritanceFlags]::${directory ? 'ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit' : 'None'};
    foreach($sid in @($user,$system)){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::FullControl,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow))};
    $item.SetAccessControl($acl);
    $check=Get-Acl -LiteralPath $p;
    if(!$check.AreAccessRulesProtected){throw 'Unprotected DACL'};
    $seen=@{};
    foreach($rule in $check.Access){
      $sid=$rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value;
      if(($sid -ne $user.Value -and $sid -ne $system.Value) -or $rule.IsInherited -or $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or $rule.InheritanceFlags -ne $inherit -or $rule.PropagationFlags -ne 'None'){throw 'Unexpected access rule'};
      $seen[$sid]=$true
    };
    if(!$seen[$user.Value] -or !$seen[$system.Value]){throw 'Required identity missing'};`;
  try { await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {windowsHide: true, timeout: 30000}); }
  catch { throw new Error('Secure backup ACL enforcement could not be confirmed.'); }
}

async function dpapi(bytes: Buffer, protect: boolean) {
  if (process.platform !== 'win32') throw new Error('DPAPI key provisioning requires Windows.');
  const script = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $v=[Security.Cryptography.ProtectedData]::${protect ? 'Protect' : 'Unprotect'}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($v))`;
  return new Promise<Buffer>((done, fail) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
    let output = ''; child.stdout.on('data', b => { output += b.toString(); }); child.stderr.resume();
    const timer = setTimeout(() => { child.kill(); fail(new Error('Windows key protection timed out.')); }, 30000);
    child.on('error', () => { clearTimeout(timer); fail(new Error('Windows key protection failed.')); });
    child.on('close', code => { clearTimeout(timer); code === 0 ? done(Buffer.from(output.trim(), 'base64')) : fail(new Error('Windows recovery key could not be unlocked by this identity.')); });
    child.stdin.on('error', () => {}); child.stdin.end(bytes.toString('base64'));
  });
}

export async function provisionDatabaseBackupKey(escrowFile: string, importExisting = false) {
  const keyFile = databaseBackupKeyPath(); assertSeparateKey(keyFile); assertSeparateKey(escrowFile);
  if (resolve(escrowFile) === keyFile) throw new Error('Escrow must be separate from its DPAPI wrapper.');
  const key = importExisting ? Buffer.from((await readFile(escrowFile, 'utf8')).trim(), 'hex') : randomBytes(32);
  if (key.length !== 32) throw new Error('Invalid recovery key file.');
  const wrapped = await dpapi(key, true);
  await mkdir(dirname(keyFile), {recursive: true, mode: 0o700});
  // Exclusive creation preserves existing keys. Escrow must be moved offline.
  if (!importExisting) { await writeFile(escrowFile, key.toString('hex'), {flag: 'wx', mode: 0o600}); await restrictBackupPath(escrowFile); }
  await writeFile(keyFile, JSON.stringify({format: 'uts-dpapi-key-v1', keyId: backupHash(key).slice(0, 24), wrapped: wrapped.toString('base64')}), {flag: 'wx', mode: 0o600});
  await restrictBackupPath(keyFile);
  return {keyId: backupHash(key).slice(0, 24), offlineEscrowRequired: true};
}

export async function loadDatabaseBackupKey() {
  assertSeparateKey(databaseBackupKeyPath());
  const data = JSON.parse(await readFile(databaseBackupKeyPath(), 'utf8'));
  if (data.format !== 'uts-dpapi-key-v1') throw new Error('Unsupported key protection.');
  const key = await dpapi(Buffer.from(data.wrapped, 'base64'), false);
  if (key.length !== 32 || backupHash(key).slice(0, 24) !== data.keyId) throw new Error('Invalid recovery key.');
  return {key, keyId: String(data.keyId)};
}
