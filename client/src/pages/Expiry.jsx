import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarClock, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { Button, Card, DataTable, FilterBar, PageHeader, Pagination, SearchInput, Tabs } from '../components/ui.jsx';
import { ExpiryBadge } from '../components/status.jsx';
import AdjustmentForm from '../components/AdjustmentForm.jsx';
import { num, date, peso } from '../utils/format.js';

export default function Expiry() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'expired' ? 'expired' : 'near_expiry');
  const [f, setF] = useFilters({ search: '', sort: 'expirationDate', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/batches', { ...f, expiry: tab });
  const { data: settings } = useFetch('/settings');
  const counts = {
    near: useFetch('/batches', { expiry: 'near_expiry', limit: 1 }).meta?.total,
    expired: useFetch('/batches', { expiry: 'expired', limit: 1 }).meta?.total,
  };
  const [disposing, setDisposing] = useState(null);

  const columns = [
    { key: 'lotNumber', label: 'Lot No.', className: 'whitespace-nowrap', render: (b) => <div><div className="font-semibold">{b.lotNumber}</div><div className="font-mono text-[11px] text-slate-400">{b.batchCode}</div></div> },
    { key: 'medicine', label: 'Medicine', render: (b) => <Link to={`/medicines/${b.medicine?._id}`} className="font-medium text-brand-700 hover:underline">{b.medicine?.name} {b.medicine?.strength}</Link> },
    { key: 'expirationDate', label: 'Expiration date', sortable: true, render: (b) => date(b.expirationDate) },
    { key: 'days', label: 'Status', render: (b) => <div className="flex items-center gap-2"><ExpiryBadge expiry={b.expiry} />{b.expiry.tier && <span className="text-xs text-slate-500">≤ {b.expiry.tier}-day tier</span>}</div> },
    { key: 'remainingQuantity', label: 'Remaining', sortable: true, align: 'right', render: (b) => <span><b>{num(b.remainingQuantity)}</b> {b.medicine?.baseUnit}s</span> },
    { key: 'value', label: 'Value at cost', align: 'right', render: (b) => peso((b.unitCost || 0) * b.remainingQuantity) },
    { key: 'supplier', label: 'Supplier', render: (b) => b.supplier?.name || '—' },
    ...(can(user, 'adjustment:request') ? [{ key: 'action', label: '', render: (b) => (
      <Button variant={tab === 'expired' ? 'danger' : 'secondary'} size="sm" icon={Trash2} onClick={() => setDisposing(b)}>{tab === 'expired' ? 'Dispose' : 'Report'}</Button>
    ) }] : []),
  ];

  return (
    <div>
      <PageHeader icon={CalendarClock} title="Expiration Monitoring"
        description={`Alert tiers: ${settings?.expiryAlertThresholds?.join(' / ') || '90 / 60 / 30'} days before expiry. Expired batches are automatically blocked from Stock-Out and POS.`} />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
          <Tabs value={tab} onChange={(v) => { setTab(v); setF({ page: 1 }); }} tabs={[
            { value: 'near_expiry', label: 'Near expiry', count: counts.near },
            { value: 'expired', label: 'Expired (blocked)', count: counts.expired },
          ]} />
        </div>
        <FilterBar><SearchInput className="min-w-[260px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search medicine or lot…" /></FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} sort={f.sort} onSort={(sort) => setF({ sort })} />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
      <AdjustmentForm open={Boolean(disposing)} onClose={() => setDisposing(null)} presetBatch={disposing} presetReason={tab === 'expired' ? 'Expired' : 'Damaged'} onSaved={reload} />
    </div>
  );
}
