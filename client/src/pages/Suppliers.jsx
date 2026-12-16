import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, Plus, Pencil, Archive, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { Button, Card, DataTable, FilterBar, PageHeader, Pagination, SearchInput, Tabs, ConfirmDialog } from '../components/ui.jsx';
import SupplierForm from '../components/SupplierForm.jsx';
import { num, date, peso } from '../utils/format.js';

export default function Suppliers() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useFilters({ search: '', archived: 'false', sort: 'name', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/suppliers', f);
  const [form, setForm] = useState({ open: false, supplier: null });
  const [archiving, setArchiving] = useState(null);
  const [busy, setBusy] = useState(false);
  const writable = can(user, 'supplier:write');

  const toggleArchive = async () => {
    setBusy(true);
    try {
      const res = await api.patch(`/suppliers/${archiving._id}/${archiving.is_archived ? 'restore' : 'archive'}`);
      toast.success(res.data.message); setArchiving(null); reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const columns = [
    { key: 'supplierCode', label: 'Code', sortable: true, render: (s) => <span className="font-mono text-xs text-slate-500">{s.supplierCode}</span> },
    { key: 'name', label: 'Supplier', sortable: true, render: (s) => <div><div className="font-semibold text-slate-900">{s.name}</div><div className="max-w-xs truncate text-xs text-slate-500">{s.address}</div></div> },
    { key: 'contactPerson', label: 'Contact', sortable: true, render: (s) => <div><div>{s.contactPerson}</div><div className="text-xs text-slate-500">{s.phone} · {s.email}</div></div> },
    { key: 'medicineCount', label: 'Medicines', align: 'right', render: (s) => num(s.medicineCount) },
    { key: 'deliveries', label: 'Deliveries', align: 'right', render: (s) => num(s.deliveries) },
    { key: 'totalPurchases', label: 'Purchases', align: 'right', render: (s) => peso(s.totalPurchases) },
    { key: 'lastDelivery', label: 'Last delivery', render: (s) => date(s.lastDelivery) },
    ...(writable ? [{ key: 'a', label: '', render: (s) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {!s.is_archived && <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setForm({ open: true, supplier: s })}>Edit</Button>}
        <Button variant="ghost" size="sm" icon={s.is_archived ? RotateCcw : Archive} onClick={() => setArchiving(s)}>{s.is_archived ? 'Restore' : 'Archive'}</Button>
      </div>
    ) }] : []),
  ];

  return (
    <div>
      <PageHeader icon={Truck} title="Supplier Management" description="Distributors and their delivery history. Archived suppliers keep their history but cannot be used for new deliveries."
        actions={writable && <Button icon={Plus} onClick={() => setForm({ open: true, supplier: null })}>Add supplier</Button>} />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-4"><Tabs value={f.archived} onChange={(v) => setF({ archived: v })} tabs={[{ value: 'false', label: 'Active' }, { value: 'true', label: 'Archived' }]} /></div>
        <FilterBar><SearchInput className="min-w-[260px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name, contact, email, code…" /></FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} sort={f.sort} onSort={(sort) => setF({ sort })} onRowClick={(s) => navigate(`/suppliers/${s._id}`)} />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
      <SupplierForm open={form.open} supplier={form.supplier} onClose={() => setForm({ open: false, supplier: null })} onSaved={reload} />
      <ConfirmDialog open={Boolean(archiving)} onClose={() => setArchiving(null)} onConfirm={toggleArchive} loading={busy}
        variant={archiving?.is_archived ? 'warning' : 'danger'} confirmLabel={archiving?.is_archived ? 'Restore' : 'Archive'} title={archiving?.is_archived ? 'Restore supplier?' : 'Archive supplier?'}
        message={archiving?.is_archived ? `${archiving?.name} can be selected for deliveries again.` : `${archiving?.name} will no longer be selectable for new deliveries. Its transaction history is kept.`} />
    </div>
  );
}
