import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, Pencil } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { useSupplierOptions } from '../utils/useMeta.js';
import { Button, Card, DataTable, FilterBar, PageHeader, Pagination, SearchInput, Select } from '../components/ui.jsx';
import { ExpiryBadge } from '../components/status.jsx';
import BatchEditModal from '../components/BatchEditModal.jsx';
import { num, date, peso } from '../utils/format.js';

export default function Batches() {
  const { user } = useAuth();
  const suppliers = useSupplierOptions();
  const [f, setF] = useFilters({ search: '', status: 'active', expiry: '', supplier: '', sort: 'expirationDate', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/batches', f);
  const [editing, setEditing] = useState(null);

  const columns = [
    { key: 'batchCode', label: 'Batch', render: (b) => <span className="font-mono text-xs">{b.batchCode}</span> },
    { key: 'lotNumber', label: 'Lot No.', sortable: true, className: 'whitespace-nowrap', render: (b) => <span className="font-semibold text-slate-900">{b.lotNumber}</span> },
    { key: 'medicine', label: 'Medicine', render: (b) => <Link to={`/medicines/${b.medicine?._id}`} className="font-medium text-brand-700 hover:underline">{b.medicine?.name} {b.medicine?.strength}</Link> },
    { key: 'manufacturingDate', label: 'Mfg. date', render: (b) => date(b.manufacturingDate) },
    { key: 'expirationDate', label: 'Expiry', sortable: true, render: (b) => <div className="flex flex-col items-start gap-1">{date(b.expirationDate)}<ExpiryBadge expiry={b.expiry} status={b.status} /></div> },
    { key: 'dateReceived', label: 'Received', sortable: true, render: (b) => date(b.dateReceived) },
    { key: 'remainingQuantity', label: 'Remaining / Received', sortable: true, align: 'right', render: (b) => <span><b>{num(b.remainingQuantity)}</b> <span className="text-slate-400">/ {num(b.quantityReceived)} {b.medicine?.baseUnit}s</span></span> },
    { key: 'supplier', label: 'Supplier', render: (b) => b.supplier?.name || '—' },
    { key: 'purchaseCost', label: 'Purchase cost', align: 'right', render: (b) => peso(b.purchaseCost) },
    ...(can(user, 'batch:edit') ? [{ key: 'edit', label: '', render: (b) => <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setEditing(b)}>Edit</Button> }] : []),
  ];

  return (
    <div>
      <PageHeader icon={Boxes} title="Batch Management" description="Each delivery is tracked as its own batch with lot number, expiry, supplier, cost and remaining quantity. New batches are created through Stock-In." />
      <Card bodyClassName="p-0">
        <FilterBar>
          <SearchInput className="min-w-[240px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search lot, batch code or medicine…" />
          <Select className="w-36" value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="Any status" aria-label="Status"
            options={[{ value: 'active', label: 'Active' }, { value: 'depleted', label: 'Depleted' }, { value: 'disposed', label: 'Disposed' }]} />
          <Select className="w-40" value={f.expiry} onChange={(e) => setF({ expiry: e.target.value })} placeholder="Any expiry" aria-label="Expiry"
            options={[{ value: 'near_expiry', label: 'Near expiry' }, { value: 'expired', label: 'Expired' }, { value: 'good', label: 'Good (> window)' }]} />
          <Select className="w-52" value={f.supplier} onChange={(e) => setF({ supplier: e.target.value })} placeholder="All suppliers" aria-label="Supplier" options={suppliers.map((s) => ({ value: s._id, label: s.name }))} />
        </FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} sort={f.sort} onSort={(sort) => setF({ sort })} />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
      <BatchEditModal batch={editing} onClose={() => setEditing(null)} onSaved={reload} />
    </div>
  );
}
