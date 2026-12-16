import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Pill, Plus, Archive, RotateCcw, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { useMeta } from '../utils/useMeta.js';
import { Button, Card, DataTable, FilterBar, PageHeader, Pagination, SearchInput, Select, Tabs, ConfirmDialog, Input, EmptyState } from '../components/ui.jsx';
import { StockBadge, RxBadge } from '../components/status.jsx';
import MedicineForm from '../components/MedicineForm.jsx';
import { num, date } from '../utils/format.js';

export default function Medicines() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const meta = useMeta();
  const [params] = useSearchParams();
  const [f, setF] = useFilters({ search: '', category: '', stockStatus: params.get('stockStatus') || '', prescriptionClass: '', archived: 'false', sort: 'name', page: 1 });
  const { data, meta: pageMeta, loading, error, reload } = useFetch('/medicines', f);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [archiving, setArchiving] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const writable = can(user, 'medicine:write');

  const doArchive = async () => {
    setBusy(true);
    try {
      const res = await api.patch(`/medicines/${archiving._id}/${archiving.is_archived ? 'restore' : 'archive'}`, { reason: reason || undefined });
      toast.success(res.data.message);
      setArchiving(null);
      setReason('');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'medicineCode', label: 'Code', sortable: true, render: (m) => <span className="font-mono text-xs whitespace-nowrap text-slate-500">{m.medicineCode}</span> },
    { key: 'name', label: 'Medicine', sortable: true, className: 'min-w-[230px]', render: (m) => (
      <div>
        <div className="font-semibold text-slate-900">{m.name} <span className="font-medium text-slate-500">{m.strength}</span></div>
        <div className="text-xs text-slate-500">{m.genericName}{m.brandName ? ` · ${m.brandName}` : ''} · {m.dosageForm}</div>
      </div>
    ) },
    { key: 'category', label: 'Category', sortable: true },
    { key: 'prescriptionClass', label: 'Class', render: (m) => <RxBadge value={m.prescriptionClass} /> },
    { key: 'stock', label: 'Available', sortable: true, align: 'right', render: (m) => (
      <div><span className="font-bold text-slate-900">{num(m.availableQuantity)}</span> <span className="text-xs text-slate-500">{m.baseUnit}s</span>
        <div className="text-[11px] text-slate-400">min {num(m.minimumStockLevel)}{m.expiredQuantity ? ` · ${num(m.expiredQuantity)} expired` : ''}</div></div>
    ) },
    { key: 'status', label: 'Status', render: (m) => <StockBadge status={m.stockStatus} /> },
    { key: 'expiry', label: 'Nearest expiry', sortable: true, render: (m) => date(m.nearestExpiry) },
    ...(writable ? [{ key: 'actions', label: '', className: 'w-1', render: (m) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {!m.is_archived && <Button variant="ghost" size="sm" icon={Pencil} onClick={() => { setEditing(m); setFormOpen(true); }} aria-label={`Edit ${m.name}`} title="Edit" />}
        <Button variant="ghost" size="sm" icon={m.is_archived ? RotateCcw : Archive} onClick={() => setArchiving(m)} aria-label={`${m.is_archived ? 'Restore' : 'Archive'} ${m.name}`} title={m.is_archived ? 'Restore' : 'Archive'} />
      </div>
    ) }] : []),
  ];

  return (
    <div>
      <PageHeader icon={Pill} title="Medicine Inventory" description="All medicine records with live stock computed from their batches. Click a row to see batches and history."
        actions={writable && <Button icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }}>Add medicine</Button>} />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-4"><Tabs value={f.archived} onChange={(v) => setF({ archived: v })} tabs={[{ value: 'false', label: 'Active' }, { value: 'true', label: 'Archived' }]} /></div>
        <FilterBar>
          <SearchInput className="min-w-[240px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name, generic, brand, code, barcode…" />
          <Select className="w-48" value={f.category} onChange={(e) => setF({ category: e.target.value })} options={meta.categories} placeholder="All categories" aria-label="Category" />
          <Select className="w-40" value={f.stockStatus} onChange={(e) => setF({ stockStatus: e.target.value })} placeholder="All stock levels" aria-label="Stock status"
            options={[{ value: 'in_stock', label: 'In stock' }, { value: 'low_stock', label: 'Low stock' }, { value: 'out_of_stock', label: 'Out of stock' }]} />
          <Select className="w-36" value={f.prescriptionClass} onChange={(e) => setF({ prescriptionClass: e.target.value })} placeholder="All classes" aria-label="Prescription class" options={meta.prescriptionClasses} />
        </FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} sort={f.sort} onSort={(sort) => setF({ sort })}
          onRowClick={(m) => navigate(`/medicines/${m._id}`)}
          empty={<EmptyState icon={Pill} title="No medicines match" message="Change the filters, or add a new medicine record." />} />
        <Pagination meta={pageMeta} onPage={(page) => setF({ page })} />
      </Card>

      <MedicineForm open={formOpen} onClose={() => setFormOpen(false)} medicine={editing} onSaved={reload} />
      <ConfirmDialog open={Boolean(archiving)} onClose={() => setArchiving(null)} onConfirm={doArchive} loading={busy}
        variant={archiving?.is_archived ? 'warning' : 'danger'} confirmLabel={archiving?.is_archived ? 'Restore' : 'Archive'}
        title={archiving?.is_archived ? 'Restore medicine?' : 'Archive medicine?'}
        message={archiving?.is_archived
          ? `${archiving?.name} will become active again and available for transactions.`
          : `${archiving?.name} ${archiving?.strength} will be hidden from active lists and blocked from new transactions. Records are never permanently deleted — batches and history stay intact.`}>
        {!archiving?.is_archived && <Input className="mt-3" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Discontinued by manufacturer" />}
      </ConfirmDialog>
    </div>
  );
}
