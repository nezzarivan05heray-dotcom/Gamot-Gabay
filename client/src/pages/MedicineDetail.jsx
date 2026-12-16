import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowUpFromLine, Pencil, Pill, Sparkles, Boxes, CalendarClock, Layers, ShieldAlert } from 'lucide-react';
import { useFetch } from '../utils/useFetch.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { Card, PageHeader, Spinner, ErrorState, KeyValue, Badge, Button, DataTable } from '../components/ui.jsx';
import { StockBadge, RxBadge, ExpiryBadge, TxnBadge } from '../components/status.jsx';
import MedicineForm from '../components/MedicineForm.jsx';
import BatchEditModal from '../components/BatchEditModal.jsx';
import { num, date, dateTime, peso } from '../utils/format.js';

export default function MedicineDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: m, loading, error, reload } = useFetch(`/medicines/${id}`);
  const [editOpen, setEditOpen] = useState(false);
  const [batch, setBatch] = useState(null);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!m || loading && !m) return <Spinner />;
  const rec = m.recommendation;

  const batchCols = [
    { key: 'batchCode', label: 'Batch', render: (b) => <span className="font-mono text-xs">{b.batchCode}</span> },
    { key: 'lotNumber', label: 'Lot No.', render: (b) => <span className="font-semibold">{b.lotNumber}</span> },
    { key: 'expirationDate', label: 'Expiry', render: (b) => <div>{date(b.expirationDate)}<div className="mt-0.5"><ExpiryBadge expiry={b.expiry} status={b.remainingQuantity === 0 ? b.status : 'active'} /></div></div> },
    { key: 'dateReceived', label: 'Received', render: (b) => date(b.dateReceived) },
    { key: 'remainingQuantity', label: 'Remaining', align: 'right', render: (b) => <span className="font-bold">{num(b.remainingQuantity)}<span className="font-normal text-slate-400"> / {num(b.quantityReceived)}</span></span> },
    { key: 'supplier', label: 'Supplier', render: (b) => b.supplier?.name || '—' },
    { key: 'unitCost', label: 'Unit cost', align: 'right', render: (b) => peso(b.unitCost) },
    ...(can(user, 'batch:edit') ? [{ key: 'edit', label: '', render: (b) => <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setBatch(b)}>Edit</Button> }] : []),
  ];

  return (
    <div>
      <PageHeader icon={Pill} breadcrumb={<Link to="/medicines" className="hover:underline">Medicines</Link>} title={`${m.name} ${m.strength}`}
        description={`${m.medicineCode} · ${m.genericName}${m.brandName ? ` (${m.brandName})` : ''} · ${m.dosageForm}`}
        actions={<>
          {can(user, 'stock:move') && !m.is_archived && <>
            <Link to={`/stock-in?medicine=${m._id}`}><Button variant="secondary" icon={ArrowDownToLine}>Stock-In</Button></Link>
            <Link to={`/stock-out?medicine=${m._id}`}><Button variant="secondary" icon={ArrowUpFromLine}>Stock-Out</Button></Link>
          </>}
          {can(user, 'medicine:write') && !m.is_archived && <Button icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>}
        </>} />

      {m.is_archived && <div className="mb-4 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700">This medicine is <b>archived</b> ({date(m.archivedAt)}). Its history is preserved; it cannot be used in new transactions.</div>}

      <div className="grid gap-4 md:grid-cols-4">
        <div className="card p-4"><div className="text-xs font-semibold text-slate-500">Available (sellable)</div><div className="tnum mt-1 text-2xl font-extrabold">{num(m.availableQuantity)} <span className="text-sm font-medium text-slate-500">{m.baseUnit}s</span></div><div className="mt-1 text-xs text-slate-500">{m.quantityBreakdown}</div></div>
        <div className="card p-4"><div className="text-xs font-semibold text-slate-500">Stock status</div><div className="mt-2"><StockBadge status={m.stockStatus} /></div><div className="mt-2 text-xs text-slate-500">Minimum level {num(m.minimumStockLevel)} {m.baseUnit}s</div></div>
        <div className="card p-4"><div className="text-xs font-semibold text-slate-500">Nearest expiry</div><div className="mt-1 text-lg font-bold">{date(m.nearestExpiry)}</div>{m.expiredQuantity > 0 && <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-rose-700"><ShieldAlert size={13} />{num(m.expiredQuantity)} expired units blocked</div>}</div>
        <div className="card p-4"><div className="text-xs font-semibold text-slate-500">Active batches</div><div className="tnum mt-1 text-2xl font-extrabold">{m.activeBatches}</div><div className="mt-1 text-xs text-slate-500">{m.batches.length} batch record(s) in total</div></div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Medicine information" className="lg:col-span-2">
          <KeyValue cols={3} items={[
            ['Category', m.category], ['Dosage form', m.dosageForm], ['Strength', m.strength],
            ['Prescription class', <RxBadge key="rx" value={m.prescriptionClass} />], ['Manufacturer', m.manufacturer || '—'], ['Barcode', m.barcode || '—'],
            ['Selling price', `${peso(m.unitPrice)} / ${m.baseUnit}`], ['Created', dateTime(m.createdAt)], ['Last updated', dateTime(m.updatedAt)],
          ]} />
          {m.description && <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{m.description}</p>}
          <div className="mt-5">
            <div className="label flex items-center gap-1"><Layers size={13} /> Unit conversions</div>
            <div className="flex flex-wrap gap-2">
              {m.unitConversions.map((c) => <Badge key={c.unit} color={c.factor === 1 ? 'brand' : 'gray'}>1 {c.unit} = {num(c.factor)} {m.baseUnit}{c.factor > 1 ? 's' : ''}</Badge>)}
            </div>
          </div>
        </Card>
        <Card title={<span className="flex items-center gap-2"><Sparkles size={16} className="text-amber-500" /> Recommended next batch</span>} subtitle={rec ? `Rotation method: ${rec.method}` : ''}>
          {rec?.batch ? (
            <div>
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
                <div className="text-xs font-semibold text-brand-700">Release first</div>
                <div className="mt-1 text-xl font-extrabold text-brand-900">Lot {rec.batch.lotNumber}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                  <div><div className="text-xs text-slate-500">Expires</div><b>{date(rec.batch.expirationDate)}</b></div>
                  <div><div className="text-xs text-slate-500">Remaining</div><b className="tnum">{num(rec.batch.remainingQuantity)} {m.baseUnit}s</b></div>
                  <div><div className="text-xs text-slate-500">Received</div><b>{date(rec.batch.dateReceived)}</b></div>
                  <div><div className="text-xs text-slate-500">Supplier</div><b>{rec.batch.supplier?.name || '—'}</b></div>
                </div>
              </div>
              {rec.expiredBatchesBlocked > 0 && <p className="mt-3 text-xs text-rose-700">{rec.expiredBatchesBlocked} expired batch(es) are excluded from dispensing.</p>}
            </div>
          ) : <p className="text-sm text-slate-500">No sellable batch. Record a Stock-In to replenish.</p>}
          {m.suppliers.length > 0 && (
            <div className="mt-5"><div className="label">Suppliers</div>
              <ul className="space-y-1 text-sm">{m.suppliers.map((s) => <li key={s._id}><Link to={`/suppliers/${s._id}`} className="font-medium text-brand-700 hover:underline">{s.name}</Link></li>)}</ul>
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-6" title={<span className="flex items-center gap-2"><Boxes size={16} /> Batches & expiration</span>} subtitle="Sorted by expiration date (FEFO order)" bodyClassName="p-0">
        <DataTable columns={batchCols} rows={m.batches} />
      </Card>

      <Card className="mt-6" title={<span className="flex items-center gap-2"><CalendarClock size={16} /> Recent transactions</span>} bodyClassName="p-0"
        actions={<Link to={`/transactions?medicine=${m._id}`} className="text-xs font-semibold text-brand-700 hover:underline">Full history</Link>}>
        <DataTable rows={m.recentTransactions} columns={[
          { key: 'transactionDate', label: 'Date', render: (t) => dateTime(t.transactionDate) },
          { key: 'type', label: 'Type', render: (t) => <TxnBadge type={t.type} /> },
          { key: 'referenceNo', label: 'Reference', render: (t) => <span className="font-mono text-xs">{t.referenceNo}</span> },
          { key: 'lot', label: 'Lot', render: (t) => t.batch?.lotNumber },
          { key: 'quantity', label: 'Qty', align: 'right', render: (t) => num(t.quantity) },
          { key: 'balance', label: 'Before → After', align: 'right', render: (t) => `${num(t.previousQuantity)} → ${num(t.newQuantity)}` },
          { key: 'by', label: 'By', render: (t) => t.performedBy?.fullName },
        ]} />
      </Card>

      <MedicineForm open={editOpen} onClose={() => setEditOpen(false)} medicine={m} onSaved={reload} />
      <BatchEditModal batch={batch} onClose={() => setBatch(null)} onSaved={reload} />
    </div>
  );
}
