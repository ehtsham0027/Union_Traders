import {Router, type Request, type Response, type NextFunction} from 'express';
import {rateLimit} from 'express-rate-limit';
import {getDatabase} from '../database/knex.js';
import {admin, audit, WorkflowError} from '../services/workflow-policy.service.js';
import {verifyPassword} from '../services/password.service.js';
import {createDatabaseBackup, databaseBackupStatus, defaultBackupContext, downloadDatabaseBackup, preflightDatabaseRestore, restoreDatabaseBackup, verifyDatabaseBackup, type BackupContext} from '../services/database-backup.service.js';

const router = Router();
const handle = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(error => {
  if (error instanceof WorkflowError) { next(error); return; }
  res.status(400).json({error: 'Database backup operation could not be completed. Check key/tool availability, free space, job history and the separate empty restore target.'});
}); };
router.use((_req, res, next) => { try { admin(res.locals.actor); next(); } catch (e) { next(e); } });
router.use(rateLimit({windowMs: 60000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false}));
router.use((req, res, next) => {
  // Reuse same-origin session/JSON controls; explicitly reject cross-site
  // mutations, including clients not subject to browser CORS response checks.
  if (req.method !== 'GET' && (!req.is('application/json') || req.headers['sec-fetch-site'] === 'cross-site')) { next(new WorkflowError('Use a same-origin JSON request.', 403)); return; }
  next();
});
const context = (): BackupContext => ({...defaultBackupContext(), event: async (action, job) => {
  const db = await getDatabase();
  const actor = job.actorId ? await db('uts_users').where({id: job.actorId, role: 'super_admin', active: true}).first() : null;
  await audit(db, actor || null, action, job.id, {module: 'system-backups', operation: job.operation, state: job.state, backupId: job.backupId, bytes: job.bytes, checksum: job.checksum});
}});
const id = (req: Request) => { const value = String(req.params.id || ''); if (!/^[a-f0-9]{32}$/.test(value)) throw new WorkflowError('Invalid backup identity.'); return value; };
const target = (req: Request) => { const value = req.body?.target; if (typeof value !== 'string' || !/^[a-zA-Z0-9_]{1,64}$/.test(value)) throw new WorkflowError('Enter an existing separate empty database name.'); return value; };
async function reauthenticate(req: Request, res: Response) {
  const user = await (await getDatabase())('uts_users').where({id: res.locals.actor.id, role: 'super_admin', active: true}).first();
  if (!user || typeof req.body?.password !== 'string' || req.body.password.length > 256 || !await verifyPassword(req.body.password, user.password_hash)) throw new WorkflowError('Confirm your current Super Admin password.', 403);
}
router.get('/', handle(async (req, res) => { res.json(await databaseBackupStatus(context(), new Date(), Number(req.query.page || 1), Number(req.query.pageSize || 25))); }));
router.post('/run', handle(async (_req, res) => { res.status(201).json(await createDatabaseBackup(context(), {actorId: res.locals.actor.id})); }));
router.post('/:id/verify', handle(async (req, res) => { res.json(await verifyDatabaseBackup(id(req), context(), res.locals.actor.id)); }));
router.get('/:id/download', handle(async (req, res) => {
  const backupId = id(req), bytes = await downloadDatabaseBackup(backupId, context());
  // Session authorization is rechecked after potentially slow verification.
  const {findSession} = await import('./auth.routes.js'); const session = await findSession(req);
  if (!session) throw new WorkflowError('Please sign in again.', 401); admin(session.user);
  await audit(await getDatabase(), session.user, 'database-backup.downloaded', backupId, {module: 'system-backups'});
  res.type('application/zip').setHeader('Content-Disposition', `attachment; filename="database-${backupId}.zip"`); res.send(bytes);
}));
router.post('/:id/preflight', rateLimit({windowMs: 15 * 60000, limit: 20, legacyHeaders: false}), handle(async (req, res) => { await reauthenticate(req, res); const result = await preflightDatabaseRestore(id(req), target(req), context()); await audit(await getDatabase(), res.locals.actor, 'database-backup.restore.preflight', id(req), {module: 'system-backups'}); res.json(result); }));
router.post('/:id/restore', rateLimit({windowMs: 15 * 60000, limit: 5, legacyHeaders: false}), handle(async (req, res) => {
  await reauthenticate(req, res);
  if (req.body.confirmation !== 'RESTORE INTO EMPTY DATABASE') throw new WorkflowError('Confirm RESTORE INTO EMPTY DATABASE.');
  res.json(await restoreDatabaseBackup(id(req), target(req), context(), res.locals.actor.id));
}));
export default router;
