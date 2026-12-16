import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { DataTable, Modal, KeyValue, Badge } from './ui.jsx';
import { RoleBadge } from './status.jsx';
import { dateTime } from '../utils/format.js';

const fmt = (v) => (v && typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v ?? '—'));

export function ValuesDiff({ previous, next }) {
  const keys = [...new Set([...Object.keys(previous || {}), ...Object.keys(next || {})])];
  if (!keys.length) return <p className="text-sm text-slate-500">No field-level changes recorded for this activity.</p>;
  return (
    <table className="w-full text-sm">
      <thead><tr className="table-head"><th className="px-3 py-2">Field</th><th className="px-3 py-2">Previous value</th><th className="px-3 py-2">New value</th></tr></thead>
      <tbody className="divide-y divide-slate-100">
        {keys.map((k) => (
          <tr key={k} className="align-top">
            <td className="px-3 py-2 font-semibold">{k}</td>
            <td className="px-3 py-2"><pre className="max-w-[260px] overflow-auto rounded bg-rose-50 p-1.5 text-xs whitespace-pre-wrap text-rose-900">{previous && k in previous ? fmt(previous[k]) : '—'}</pre></td>
            <td className="px-3 py-2"><pre className="max-w-[260px] overflow-auto rounded bg-emerald-50 p-1.5 text-xs whitespace-pre-wrap text-emerald-900">{next && k in next ? fmt(next[k]) : '—'}</pre></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function ActivityTable({ rows, loading, error, onRetry, showUser = true }) {
  const [detail, setDetail] = useState(null);
  const columns = [
    { key: 'timestamp', label: 'Date & time', render: (a) => <span className="text-xs whitespace-nowrap">{dateTime(a.timestamp)}</span> },
    ...(showUser ? [{ key: 'user', label: 'User', render: (a) => <div><div className="font-medium text-slate-900">{a.userName}</div><RoleBadge role={a.userRole} /></div> }] : []),
    { key: 'module', label: 'Module', render: (a) => <Badge color="brand">{a.module}</Badge> },
    { key: 'action', label: 'Action', render: (a) => <span className="font-mono text-xs">{a.action}</span> },
    { key: 'description', label: 'Description', render: (a) => <span className="block max-w-md text-sm">{a.description}</span> },
    { key: 'status', label: 'Result', render: (a) => (a.status === 'failure' ? <Badge color="red" icon={XCircle}>Failed</Badge> : <Badge color="green" icon={CheckCircle2}>OK</Badge>) },
    { key: 'ip', label: 'IP', render: (a) => <span className="font-mono text-[11px] text-slate-500">{a.ipAddress || '—'}</span> },
  ];
  return (
    <>
      <DataTable dense columns={columns} rows={rows} loading={loading} error={error} onRetry={onRetry} onRowClick={setDetail} />
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} size="lg" title="Activity details" description={detail?.activityCode}>
        {detail && (
          <div className="space-y-5">
            <KeyValue cols={3} items={[
              ['Date & time', dateTime(detail.timestamp)], ['User', detail.userName], ['Role', <RoleBadge key="r" role={detail.userRole} />],
              ['Module', detail.module], ['Action', detail.action], ['Result', detail.status],
              ['Affected record', detail.targetId ? `${detail.targetModel || ''} ${detail.targetId}` : '—'], ['IP address', detail.ipAddress || '—'], ['User agent', <span key="ua" className="text-xs">{detail.userAgent || '—'}</span>],
            ]} />
            <div><div className="label">Description</div><p className="text-sm text-slate-700">{detail.description}</p></div>
            <div><div className="label">Previous vs new values</div><ValuesDiff previous={detail.previousValues} next={detail.newValues} /></div>
            <p className="text-xs text-slate-400">Activity records are append-only. They cannot be edited or deleted through the application.</p>
          </div>
        )}
      </Modal>
    </>
  );
}
