import { useEffect, useState } from 'react';
import { BarChart3, Download, Printer, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import { downloadFile, errorMessage } from '../api/client.js';
import { useFetch } from '../utils/useFetch.js';
import { useMeta, useSupplierOptions } from '../utils/useMeta.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Button, Card, DataTable, Input, PageHeader, SearchInput, Select, cx } from '../components/ui.jsx';
import { Logo } from '../components/Logo.jsx';
import { num, dateTime } from '../utils/format.js';

const DESCRIPTIONS = {
  inventory: 'Every active medicine with sellable quantity, status and nearest expiry.',
  'stock-in': 'Deliveries received, with lot, supplier and cost.',
  'stock-out': 'Released, dispensed and POS-sold quantities.',
  'low-stock': 'Medicines at or below their minimum level.',
  'out-of-stock': 'Medicines with no sellable stock.',
  'near-expiry': 'Batches expiring within the alert window.',
  expired: 'Expired batches still on hand (blocked).',
  'slow-moving': 'Stock with little or no release in the period.',
  adjustments: 'Adjustment and disposal requests and outcomes.',
  suppliers: 'Supplier deliveries, units and purchase value.',
  'user-activity': 'Who did what, and when.',
  audit: 'Inventory audit trail with before/after quantities.',
};

export default function Reports() {
  const { user } = useAuth();
  const meta = useMeta();
  const suppliers = useSupplierOptions();
  const { data: catalog } = useFetch('/reports');
  const { data: users } = useFetch(user.role === 'admin' ? '/users' : null, { limit: 100 });
  const [key, setKey] = useState('inventory');
  const [filters, setFilters] = useState({});
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const { data: report, loading, error, reload } = useFetch(`/reports/${key}`, params);
  const def = catalog?.find((r) => r.key === key);

  useEffect(() => { setFilters({}); }, [key]);
  const set = (k) => (v) => setFilters((f) => ({ ...f, [k]: v?.target ? v.target.value : v }));
  const has = (f) => def?.filters.includes(f);

  const exportCsv = async () => {
    try { await downloadFile(`/reports/${key}`, { ...params, format: 'csv' }); toast.success('CSV downloaded'); } catch (err) { toast.error(errorMessage(err)); }
  };

  const columns = (report?.columns || []).map((c) => ({
    key: c.key, label: c.label, sortable: true, align: c.numeric ? 'right' : undefined,
    render: (r) => (c.numeric ? num(r[c.key]) : <span className={c.key === 'description' || c.key === 'reason' ? 'block max-w-xs text-xs' : ''}>{r[c.key] === '' || r[c.key] == null ? '—' : String(r[c.key])}</span>),
  }));

  return (
    <div>
      <PageHeader icon={BarChart3} title="Reports & Analytics" description="Generated live from the database. Filter, sort, export to CSV, or print."
        actions={<><Button variant="secondary" icon={Printer} onClick={() => window.print()} disabled={!report}>Print</Button><Button icon={Download} onClick={exportCsv} disabled={!report}>Export CSV</Button></>} />
      <div className="grid gap-6 xl:grid-cols-[280px_1fr]">
        <nav className="no-print space-y-1.5" aria-label="Reports">
          {(catalog || []).map((r, i) => (
            <button key={r.key} type="button" onClick={() => setKey(r.key)}
              className={cx('flex w-full gap-3 rounded-xl border px-3 py-2.5 text-left transition', key === r.key ? 'border-brand-300 bg-brand-50' : 'border-transparent hover:bg-white')}>
              <span className={cx('tnum mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold', key === r.key ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-600')}>{i + 1}</span>
              <span><span className="block text-sm font-semibold text-slate-900">{r.title}</span><span className="block text-xs text-slate-500">{DESCRIPTIONS[r.key]}</span></span>
            </button>
          ))}
        </nav>

        <Card className="print-area min-w-0" bodyClassName="p-0">
          <div className="hidden border-b border-slate-200 p-5 print:block">
            <Logo />
            <div className="mt-3 text-lg font-bold">{report?.title}</div>
            <div className="text-xs text-slate-500">Generated {dateTime(report?.generatedAt)} by {user.fullName} · Filters: {Object.entries(params).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}</div>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
            <FileText size={18} className="text-brand-600" />
            <h2 className="text-[15px] font-bold text-slate-900">{report?.title || def?.title || 'Report'}</h2>
            {report && <span className="tnum text-xs text-slate-500">· {num(report.count)} row(s) · generated {dateTime(report.generatedAt)}{report.truncated ? ' · limited to 5,000 rows' : ''}</span>}
          </div>
          <div className="no-print flex flex-wrap items-end gap-3 border-b border-slate-100 px-4 py-3">
            {has('search') && <SearchInput className="min-w-[200px] flex-1" value={filters.search} onChange={set('search')} placeholder="Search…" />}
            {has('from') && <Input className="w-40" type="date" label="From" value={filters.from || ''} onChange={set('from')} />}
            {has('to') && <Input className="w-40" type="date" label="To" value={filters.to || ''} onChange={set('to')} />}
            {has('category') && <Select className="w-44" value={filters.category || ''} onChange={set('category')} placeholder="All categories" options={meta.categories} aria-label="Category" />}
            {has('supplier') && <Select className="w-48" value={filters.supplier || ''} onChange={set('supplier')} placeholder="All suppliers" options={suppliers.map((s) => ({ value: s._id, label: s.name }))} aria-label="Supplier" />}
            {has('user') && users && <Select className="w-44" value={filters.user || ''} onChange={set('user')} placeholder="All users" options={users.map((u) => ({ value: u._id, label: u.fullName }))} aria-label="User" />}
            {has('role') && <Select className="w-36" value={filters.role || ''} onChange={set('role')} placeholder="All roles" options={[{ value: 'admin', label: 'Admin' }, { value: 'staff', label: 'Staff' }, { value: 'viewer', label: 'Viewer' }]} aria-label="Role" />}
            {has('status') && <Select className="w-36" value={filters.status || ''} onChange={set('status')} placeholder="Any status" options={['pending', 'approved', 'rejected']} aria-label="Status" />}
            {has('days') && <Input className="w-32" type="number" min="1" label="Window (days)" value={filters.days || ''} onChange={set('days')} placeholder="default" />}
            {Object.keys(params).length > 0 && <Button variant="ghost" size="sm" onClick={() => setFilters({})}>Reset filters</Button>}
          </div>
          <DataTable dense columns={columns} rows={report?.rows} loading={loading} error={error} onRetry={reload} rowKey={(r) => r._id || JSON.stringify(r).slice(0, 120)}
            sort={filters.sort} onSort={set('sort')} />
          {report && Object.keys(report.totals).length > 0 && report.rows.length > 0 && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-slate-200 bg-slate-50 px-5 py-3 text-sm">
              <b>Totals</b>
              {Object.entries(report.totals).map(([k, v]) => <span key={k} className="tnum text-slate-600">{report.columns.find((c) => c.key === k)?.label}: <b className="text-slate-900">{num(Math.round(v * 100) / 100)}</b></span>)}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
