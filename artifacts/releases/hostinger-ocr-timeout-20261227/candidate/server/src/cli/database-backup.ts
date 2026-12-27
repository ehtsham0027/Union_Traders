import {writeFile} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDatabaseBackup, databaseBackupStatus, defaultBackupContext, runScheduledDatabaseBackup, verifyDatabaseBackup, preflightDatabaseRestore, importDatabaseBackupArchive} from '../services/database-backup.service.js';
import {provisionDatabaseBackupKey} from '../services/database-backup-key.service.js';
import {getDatabase, closeDatabase} from '../database/knex.js';
import {audit} from '../services/workflow-policy.service.js';
import {databaseBackupTaskXml} from '../services/database-backup-task.service.js';

const [command, value, target] = process.argv.slice(2);
const context = {...defaultBackupContext(), event: async (action: string, job: any) => { await audit(await getDatabase(), null, action, job.id, {module: 'system-backups', operation: job.operation, state: job.state, slot: job.slot}); }};
try {
  if (command === 'key-init' && value) console.log(JSON.stringify(await provisionDatabaseBackupKey(resolve(value))));
  else if (command === 'key-import' && value) console.log(JSON.stringify(await provisionDatabaseBackupKey(resolve(value), true)));
  else if (command === 'run') console.log(JSON.stringify(await createDatabaseBackup(context)));
  else if (command === 'scheduled') console.log(JSON.stringify(await runScheduledDatabaseBackup(context)));
  else if (command === 'status') console.log(JSON.stringify(await databaseBackupStatus(context)));
  else if (command === 'verify' && value) console.log(JSON.stringify(await verifyDatabaseBackup(value, context)));
  else if (command === 'import' && value) console.log(JSON.stringify(await importDatabaseBackupArchive(resolve(value), context)));
  else if (command === 'preflight' && value && target) console.log(JSON.stringify(await preflightDatabaseRestore(value, target, context)));
  else if (command === 'task-xml' && value) {
    const runner = fileURLToPath(import.meta.url); if (!runner.endsWith('.js')) throw new Error('Build the server and generate task XML with the compiled JavaScript runner.');
    await writeFile(resolve(value), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(databaseBackupTaskXml(process.execPath, runner, resolve(dirname(runner), '../..')), 'utf16le')]), {flag: 'wx'});
    console.log(JSON.stringify({taskXmlWritten: true, installed: false, activated: false}));
  } else throw new Error('Use key-init <offline-escrow-file>, key-import <escrow-file>, run, scheduled, status, verify <id>, import <zip>, preflight <id> <empty-db>, or compiled task-xml <output.xml>. Restore requires the authenticated Super Admin API.');
} catch { console.error('Database backup command failed. Check arguments, configured key/tool paths, runner permissions, database availability and job history. No production task was installed.'); process.exitCode = 1; }
finally { await closeDatabase(); }
