import { useState } from 'react';
import { ShieldCheck, Download, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { downloadFile, errorMessage } from '../api/client.js';
import { Button, Card, DataTable, FilterBar, Input, PageHeader, Pagination, SearchInput, Select, Modal, KeyValue, Badge, cx } from '../components/ui.jsx';
import { RoleBadge } from '../components/status.jsx';
import { num, dateTime } from '../utils/format.js';

const ACTION_COLORS = { STOCK_IN: 'green', STOCK_OUT: 'blue', POS_DEDUCTION: 'violet', DISPOSE: 'red', ARCHIVE: 'gray', ADD: 'brand', EDIT: 'amber', APPROVE_ADJUSTMENT: 'green', REJECT_ADJUSTMENT: 'red', ADJUSTMENT_REQUEST: 'amber', RESTORE: 'brand' };

export default function AuditLogs() {
  const [f, setF] = useFilters({ search: '', action: '', from: '', to: '', sort: 'newest', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/audit-logs', f);
  const [detail, setDetail] = useState(null);

  const exportCsv = async () => {
    try { await downloadFile('/reports/audit', { search: f.search, action: f.action, from: f.from, to: f.to, format: 'csv' }); } catch (err) { toast.error(errorMessage(err)); }
  };

  const columns = [
    { key: 'timestamp', label: 'Timestamp', render: (a) => <span className="text-xs whitespace-nowrap">{dateTime(a.timestamp)}</span> },
    { key: 'user', label: 'User', className: 'min-w-[150px]', render: (a) => <div><div className="font-medium">{a.userName}</div><RoleBadge role={a.userRole} /></div> },
    { key: 'action', label: 'Action', className: 'whitespace-nowrap', render: (a) => <Badge color={ACTION_COLORS[a.action] || 'gray'}>{a.action.replace(/_/g, ' ')}</Badge> },
    { key: 'medicine', label: 'Medicine / lot', className: 'min-w-[170px]', render: (a) => <div><div className="font-medium text-slate-900">{a.medicineName || '—'}</div>{a.lotNumber && <div className="text-xs whitespace-nowrap text-slate-500">Lot {a.lotNumber}</div>}</div> },
    { key: 'qty', label: 'Change', align: 'right', className: 'whitespace-nowrap', render: (a) => (
      <div><b className={cx(a.quantityChanged > 0 && 'text-emerald-700', a.quantityChanged < 0 && 'text-rose-700')}>{a.quantityChanged > 0 ? '+' : ''}{num(a.quantityChanged)}</b>
        {!(a.previousQuantity == null && a.newQuantity == null) && <div className="text-xs text-slate-500">{num(a.previousQuantity)} → {num(a.newQuantity)}</div>}</div>
    ) },
    { key: 'reason', label: 'Reason', className: 'min-w-[200px]', render: (a) => <span className="block max-w-xs text-xs">{a.reason || '—'}</span> },
    { key: 'ref', label: 'Reference', className: 'whitespace-nowrap', render: (a) => <span className="font-mono text-xs">{a.referenceNo}</span> },
  ];

  return (
    <div>
      <PageHeader icon={ShieldCheck} title="Inventory Audit Trail"
        description="Separate, append-only record of every inventory operation: who changed what quantity, on which batch, when, and why."
        actions={<Button variant="secondary" icon={Download} onClick={exportCsv}>Export CSV</Button>} />
      <div className="mb-4 flex items-center gap-2 text-xs text-slate-500"><Lock size={14} />Audit records cannot be modified or deleted by any user, including administrators.</div>
      <Card bodyClassName="p-0">
        <FilterBar>
          <SearchInput className="min-w-[220px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search medicine, lot, user, reason, reference…" />
          <Select className="w-52" value={f.action} onChange={(e) => setF({ action: e.target.value })} placeholder="All actions" aria-label="Action" options={(meta?.actions || []).map((a) => ({ value: a, label: a.replace(/_/g, ' ') }))} />
          <Input className="w-40" type="date" label="From" value={f.from} onChange={(e) => setF({ from: e.target.value })} />
          <Input className="w-40" type="date" label="To" value={f.to} onChange={(e) => setF({ to: e.target.value })} />
          <Select className="w-36" value={f.sort} onChange={(e) => setF({ sort: e.target.value })} aria-label="Sort" options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
        </FilterBar>
        <DataTable dense columns={columns} rows={data} loading={loading} error={error} onRetry={reload} onRowClick={setDetail} />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} size="lg" title="Audit record" description={detail?._id}>
        {detail && (
          <div className="space-y-4">
            <KeyValue cols={3} items={[
              ['Timestamp', dateTime(detail.timestamp)], ['User', `${detail.userName} (${detail.userRole})`], ['User ID', <span key="u" className="font-mono text-xs">{detail.user}</span>],
              ['Action', detail.action], ['Medicine', detail.medicineName || '—'], ['Medicine ID', <span key="m" className="font-mono text-xs">{detail.medicine || '—'}</span>],
              ['Lot number', detail.lotNumber || '—'], ['Batch ID', <span key="b" className="font-mono text-xs">{detail.batch || '—'}</span>], ['Reference', detail.referenceNo || '—'],
              ['Quantity changed', num(detail.quantityChanged)], ['Previous quantity', num(detail.previousQuantity)], ['New quantity', num(detail.newQuantity)],
            ]} />
            <div><div className="label">Reason</div><p className="text-sm">{detail.reason || '—'}</p></div>
            {detail.details && <div><div className="label">Additional details</div><pre className="overflow-auto rounded-lg bg-slate-50 p-3 text-xs">{JSON.stringify(detail.details, null, 2)}</pre></div>}
          </div>
        )}
      </Modal>
    </div>
  );
}
