import {formatDateTime} from '../../server/src/shared/date-display';
import {useEffect, useRef, useState} from 'react';
import {businessRequest} from '../business';
import {DataTable, StatusPill} from '../components/DataTable';
import {Check, Download, Database} from 'lucide-react';
type Job = {id: string; operation: string; state: string; verificationState?: string; createdAt: string; completedAt?: string; bytes?: number; verifiedAt?: string; error?: string; retentionError?: string; checksum?: string; databaseVersion?: string; deletedAt?: string};
type Status = {configured: boolean; nextScheduledBackup: string; schedulerActivation: string; warning: string; lastSuccessfulBackup: Job | null; jobs: Job[]; total: number};
export function DatabaseBackups({onToast}: {onToast: (message: string) => void}) {
  const [status, setStatus] = useState<Status | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(25), requestNumber = useRef(0);
  const [selected, setSelected] = useState(''), [target, setTarget] = useState(''), [password, setPassword] = useState(''), [preflight, setPreflight] = useState(''), [confirmation, setConfirmation] = useState('');
  const refresh = async () => { const request = ++requestNumber.current; try { const result = await businessRequest(`database-backups?page=${page}&pageSize=${pageSize}`, undefined, 'GET'); if (request === requestNumber.current) setStatus(result); } catch (e) { if (request === requestNumber.current) setError((e as Error).message); } };
  useEffect(() => { void refresh(); const timer = setInterval(() => void refresh(), 5000); return () => {clearInterval(timer); requestNumber.current++;}; }, [page, pageSize]);
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action(); } catch (e) { setError((e as Error).message); } finally { await refresh(); setBusy(false); } };
  const time = (value?: string) => value ? formatDateTime(value) + ' PKT' : 'None';
  const download = async (job: Job) => {
    const response = await fetch(`/api/v1/business/database-backups/${job.id}/download`, {credentials: 'same-origin'});
    if (!response.ok) throw new Error('Download denied or encrypted archive verification failed.');
    const url = URL.createObjectURL(await response.blob()), a = document.createElement('a'); a.href = url; a.download = `database-${job.id}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="page-stack">
    <div className="page-title-row"><p>Encrypted database recovery points and isolated restore validation.</p><button className="btn btn-primary" disabled={busy || !status?.configured} onClick={() => void run(async () => { await businessRequest('database-backups/run', {}); onToast('Database backup completed and verified.'); })}>{busy ? 'Operation in progress…' : 'Back up database now'}</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="panel report-chart"><div className="panel-heading"><h2>Database Backup &amp; Recovery</h2></div><div className="form-grid">
      <p><strong>Last successful backup</strong><br/>{time(status?.lastSuccessfulBackup?.completedAt)}</p>
      <p><strong>Next scheduled backup</strong><br/>{time(status?.nextScheduledBackup)}<br/>Daily 02:00 Asia/Karachi</p>
      <p><strong>Retention</strong><br/>180 days; the last verified recovery point is preserved.</p>
      <p><strong>Recovery key</strong><br/>{status?.configured ? 'Available to this Windows identity' : 'Operator key provisioning required'}</p>
    </div><p>{status?.schedulerActivation}</p><p role="note">{status?.warning || 'Database only. External files and configuration are not backed up.'}</p></section>
    <section className="panel report-chart"><div className="panel-heading"><h2>Backup history</h2></div>
      <DataTable rows={status?.jobs || []} pagination={{page, pageSize, total: status?.total || 0, onChange: (p, s) => {setPage(p); setPageSize(s);}}} columns={[
        {sortable: false, key: 'createdAt', label: 'Created', render: j => time(j.createdAt)}, {sortable: false, key: 'operation', label: 'Operation'},
        {sortable: false, key: 'state', label: 'Status', render: j => <><StatusPill value={j.deletedAt ? 'Expired' : j.verificationState === 'failed' ? 'Verification failed' : j.state}/>{j.error && <p>{j.error}</p>}{j.retentionError && <p>{j.retentionError}</p>}</>},
        {sortable: false, key: 'bytes', label: 'Size', render: j => j.bytes == null ? '—' : `${(j.bytes / 1024).toFixed(1)} KiB`},
        {sortable: false, key: 'verifiedAt', label: 'Verified', render: j => time(j.verifiedAt)}, {sortable: false, key: 'databaseVersion', label: 'MariaDB version'},
        {sortable: false, key: 'checksum', label: 'SHA-256', render: j => j.checksum ? <span title={j.checksum}>{j.checksum.slice(0, 16)}…</span> : '—'},
      ]} actions={j => j.operation === 'backup' && j.state === 'succeeded' && !j.deletedAt ? <>
        <button className="row-action" title="Verify" aria-label="Verify" disabled={busy} onClick={() => void run(async () => { await businessRequest(`database-backups/${j.id}/verify`, {}); onToast('Encrypted database archive verified.'); })}><Check size={14}/></button>
        <button className="row-action" title="Download ZIP" aria-label="Download ZIP" disabled={busy} onClick={() => void run(() => download(j))}><Download size={14}/></button>
        <button className="row-action" title="Restore / preflight" aria-label="Restore / preflight" disabled={busy} onClick={() => { setSelected(j.id); setPreflight(''); setConfirmation(''); }}><Database size={14}/></button>
      </> : null}/><p>Showing latest {status?.jobs.length || 0} of {status?.total || 0} operations.</p>
    </section>
    {selected && <section className="panel report-chart"><div className="panel-heading"><h2>Restore into a separate empty database</h2></div>
      <p>The active database is never switched or overwritten. External files require separate recovery. A failed import leaves an isolated partial target that must not be used.</p>
      <form onSubmit={e => { e.preventDefault(); void run(async () => { const r = await businessRequest(`database-backups/${selected}/preflight`, {target, password}); setPreflight(r.instruction); }); }}>
        <div className="form-grid"><label className="field">Existing empty database<input className="input" required value={target} onChange={e => {setTarget(e.target.value); setPreflight('');}} pattern="[a-zA-Z0-9_]{1,64}"/></label>
        <label className="field">Current Super Admin password<input className="input" required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label></div>
        <button className="btn btn-outline" disabled={busy}>Check restore target</button>
      </form>
      {preflight && <><p role="status">{preflight}</p><label className="field">Type RESTORE INTO EMPTY DATABASE<input className="input" value={confirmation} onChange={e => setConfirmation(e.target.value)}/></label><button className="btn btn-primary" disabled={busy || confirmation !== 'RESTORE INTO EMPTY DATABASE'} onClick={() => void run(async () => { await businessRequest(`database-backups/${selected}/restore`, {target, password, confirmation}); setPassword(''); setPreflight(''); setConfirmation(''); onToast('Isolated database restored and validated. Active installation unchanged.'); })}>Restore and validate isolated database</button></>}
      <p>Before maintenance cutover: match application/migrations, verify CAB/OBB and payments, revoke copied sessions/reset tokens, validate external files and rehearse rollback. Do not start a mismatched release against the restored database.</p>
    </section>}
  </div>;
}
