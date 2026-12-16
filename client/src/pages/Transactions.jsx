import { Link, useSearchParams } from 'react-router-dom';
import { History, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { downloadFile, errorMessage } from '../api/client.js';
import { Button, Card, DataTable, FilterBar, Input, PageHeader, Pagination, SearchInput, Select } from '../components/ui.jsx';
import { TxnBadge } from '../components/status.jsx';
import { num, dateTime, TXN_LABELS } from '../utils/format.js';

export default function Transactions() {
  const [params] = useSearchParams();
  const [f, setF] = useFilters({ search: '', type: '', medicine: params.get('medicine') || '', from: '', to: '', sort: 'newest', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/stock/transactions', f);

  const exportCsv = async () => {
    const report = f.type === 'STOCK_IN' ? 'stock-in' : 'stock-out';
    try { await downloadFile(`/reports/${report}`, { format: 'csv', from: f.from, to: f.to, search: f.search }); } catch (err) { toast.error(errorMessage(err)); }
  };

  const columns = [
    { key: 'transactionDate', label: 'Date & time', render: (t) => <span className="text-xs whitespace-nowrap">{dateTime(t.transactionDate)}</span> },
    { key: 'referenceNo', label: 'Reference', className: 'whitespace-nowrap', render: (t) => <div><span className="font-mono text-xs">{t.referenceNo}</span><div className="mt-1"><TxnBadge type={t.type} /></div></div> },
    { key: 'medicine', label: 'Medicine / lot', className: 'min-w-[180px]', render: (t) => (
      <div><Link to={`/medicines/${t.medicine?._id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-brand-700 hover:underline">{t.medicine?.name} {t.medicine?.strength}</Link>
        {t.batch?.lotNumber && <div className="text-xs whitespace-nowrap text-slate-500">Lot {t.batch.lotNumber}</div>}</div>
    ) },
    { key: 'quantity', label: 'Quantity', align: 'right', className: 'whitespace-nowrap', render: (t) => {
      const isIn = ['STOCK_IN', 'ADJUSTMENT_IN'].includes(t.type);
      return (
        <div><b className={isIn ? 'text-emerald-700' : 'text-rose-700'}>{isIn ? '+' : '−'}{num(t.quantity)}</b>
          <div className="text-xs text-slate-500">{t.unitQuantity ? `${num(t.unitQuantity)} ${t.unit}${t.unitQuantity > 1 ? 's' : ''} · ` : ''}{num(t.previousQuantity)} → {num(t.newQuantity)}</div></div>
      );
    } },
    { key: 'details', label: 'Details', className: 'min-w-[200px]', render: (t) => <span className="text-xs text-slate-500">{[t.rotationMethod, t.supplier?.name, t.recipient, t.remarks].filter(Boolean).join(' · ') || '—'}</span> },
    { key: 'by', label: 'Performed by', className: 'min-w-[130px]', render: (t) => t.performedBy?.fullName },
  ];

  return (
    <div>
      <PageHeader icon={History} title="Transaction History" description="Every stock movement, traceable to the user, medicine, batch and supplier. Transactions are permanent and cannot be edited."
        actions={<Button variant="secondary" icon={Download} onClick={exportCsv}>Export CSV</Button>} />
      <Card bodyClassName="p-0">
        <FilterBar>
          <SearchInput className="min-w-[220px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search reference, medicine, recipient…" />
          <Select className="w-44" value={f.type} onChange={(e) => setF({ type: e.target.value })} placeholder="All types" aria-label="Type" options={Object.entries(TXN_LABELS).map(([value, label]) => ({ value, label }))} />
          <Input className="w-40" type="date" label="From" value={f.from} onChange={(e) => setF({ from: e.target.value })} />
          <Input className="w-40" type="date" label="To" value={f.to} onChange={(e) => setF({ to: e.target.value })} />
          <Select className="w-36" value={f.sort} onChange={(e) => setF({ sort: e.target.value })} aria-label="Sort" options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
          {f.medicine && <Button variant="ghost" size="sm" onClick={() => setF({ medicine: '' })}>Clear medicine filter</Button>}
        </FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} dense />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
    </div>
  );
}
