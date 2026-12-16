import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar, Cell, LabelList,
} from 'recharts';
import {
  Pill, Boxes, AlertTriangle, PackageX, CalendarClock, XCircle, Truck, ArrowLeftRight, RefreshCw, Table2, LineChart as LineIcon,
  ArrowDownToLine, ArrowUpFromLine, Hourglass, ArrowRight,
} from 'lucide-react';
import { useFetch } from '../utils/useFetch.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Card, PageHeader, Spinner, ErrorState, Button, cx, EmptyState, Tabs } from '../components/ui.jsx';
import { StockBadge, TxnBadge } from '../components/status.jsx';
import { num, date, timeAgo, dateTime } from '../utils/format.js';

// Validated categorical slots (dataviz reference palette) + reserved status colors.
const SERIES = { in: '#257de0', out: '#f47230' };
const STATUS = { good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#dc3c3d' };
const INK2 = '#666666';
const GRID = '#e7e7e7';

function StatTile({ icon: Icon, label, value, hint, tone = 'brand', to }) {
  const tones = {
    brand: 'bg-brand-600/10 text-brand-700', blue: 'bg-sky-100 text-sky-700', amber: 'bg-amber-100 text-amber-700',
    red: 'bg-rose-100 text-rose-700', orange: 'bg-orange-100 text-orange-700', violet: 'bg-violet-100 text-violet-700', slate: 'bg-slate-100 text-slate-700',
  };
  const body = (
    <div className="card group flex h-full items-start gap-4 p-4 transition hover:border-brand-200 hover:shadow-md">
      <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', tones[tone])}><Icon size={21} /></span>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-500">{label}</div>
        <div className="tnum mt-0.5 text-2xl font-extrabold tracking-tight text-ink">{value}</div>
        {hint && <div className="mt-0.5 truncate text-xs text-slate-500">{hint}</div>}
      </div>
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

function ChartCard({ title, subtitle, table, children, actions }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card
      title={title} subtitle={subtitle}
      actions={<>{actions}<Button variant="ghost" size="sm" icon={asTable ? LineIcon : Table2} onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>{asTable ? 'Chart' : 'Table'}</Button></>}
    >
      {asTable ? <div className="max-h-72 overflow-auto">{table}</div> : children}
    </Card>
  );
}

const SimpleTable = ({ head, rows }) => (
  <table className="w-full text-sm">
    <thead><tr className="table-head">{head.map((h, i) => <th key={h} className={cx('px-3 py-2', i > 0 && 'text-right')}>{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-slate-100">{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={cx('px-3 py-1.5', i > 0 && 'tnum text-right')}>{c}</td>)}</tr>)}</tbody>
  </table>
);

function TooltipBox({ active, payload, label, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-semibold text-slate-900">{labelFormatter ? labelFormatter(label) : label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.payload.fill }} />{p.name}: <b className="tnum text-slate-900">{num(p.value)}</b>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [days, setDays] = useState(30);
  const { data, loading, error, reload } = useFetch('/dashboard', { days });

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Spinner label="Loading dashboard…" />;
  const s = data.summary;
  const short = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  const expiryColor = [STATUS.critical, STATUS.serious, STATUS.warning, STATUS.warning, STATUS.good];
  const totalIn = data.movement.reduce((a, m) => a + m.stockIn, 0);
  const totalOut = data.movement.reduce((a, m) => a + m.stockOut, 0);

  return (
    <div>
      <PageHeader
        title={`Magandang araw, ${user.fullName.split(' ')[0]}!`}
        description={`Live inventory overview · updated ${dateTime(data.generatedAt)}`}
        actions={<Button variant="secondary" icon={RefreshCw} onClick={reload} loading={loading}>Refresh</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon={Pill} label="Total Medicines" value={num(s.totalMedicines)} hint="Active medicine records" to="/medicines" />
        <StatTile icon={Boxes} label="Total Available Stock" value={num(s.totalAvailableStock)} hint="Sellable base units (non-expired)" tone="blue" to="/batches" />
        <StatTile icon={AlertTriangle} label="Low-Stock Medicines" value={num(s.lowStock)} hint="At or below minimum level" tone="amber" to="/medicines?stockStatus=low_stock" />
        <StatTile icon={PackageX} label="Out-of-Stock Medicines" value={num(s.outOfStock)} hint="No sellable stock" tone="red" to="/medicines?stockStatus=out_of_stock" />
        <StatTile icon={CalendarClock} label="Near-Expiry Batches" value={num(s.nearExpiryBatches)} hint={`Within ${Math.max(...data.expiryThresholds)} days`} tone="orange" to="/expiry" />
        <StatTile icon={XCircle} label="Expired Batches" value={num(s.expiredBatches)} hint="Blocked · awaiting disposal" tone="red" to="/expiry?tab=expired" />
        <StatTile icon={Truck} label="Total Suppliers" value={num(s.totalSuppliers)} hint="Active suppliers" tone="violet" to="/suppliers" />
        <StatTile icon={ArrowLeftRight} label="Inventory Transactions" value={num(s.totalTransactions)} hint="All recorded movements" tone="slate" to="/transactions" />
      </div>

      {s.pendingAdjustments > 0 && (
        <Link to="/adjustments" className="mt-4 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          <Hourglass size={18} /> <span><b>{s.pendingAdjustments}</b> stock adjustment{s.pendingAdjustments > 1 ? 's are' : ' is'} awaiting administrator approval.</span>
          <ArrowRight size={16} className="ml-auto" />
        </Link>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <ChartCard
            title="Inventory movement" subtitle="Base units received vs released (stock-out + POS) per day"
            actions={<Tabs value={days} onChange={setDays} tabs={[{ value: 7, label: '7d' }, { value: 30, label: '30d' }, { value: 90, label: '90d' }]} />}
            table={<SimpleTable head={['Date', 'Stock-In', 'Stock-Out']} rows={[...data.movement].reverse().map((m) => [short(m.date), num(m.stockIn), num(m.stockOut)])} />}
          >
            <div className="mb-3 flex flex-wrap gap-5 text-sm">
              <span className="flex items-center gap-2 text-slate-600"><span className="h-0.5 w-4 rounded" style={{ background: SERIES.in }} />Stock-In <b className="tnum text-slate-900">{num(totalIn)}</b></span>
              <span className="flex items-center gap-2 text-slate-600"><span className="h-0.5 w-4 rounded" style={{ background: SERIES.out }} />Stock-Out <b className="tnum text-slate-900">{num(totalOut)}</b></span>
            </div>
            <div className="h-72">
              <ResponsiveContainer>
                <LineChart data={data.movement} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="date" tickFormatter={short} tick={{ fill: INK2, fontSize: 11 }} axisLine={{ stroke: '#c2c2c2' }} tickLine={false} minTickGap={24} />
                  <YAxis tick={{ fill: INK2, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => num(v)} />
                  <Tooltip content={<TooltipBox labelFormatter={short} />} cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }} />
                  <Line type="linear" dataKey="stockIn" name="Stock-In" stroke={SERIES.in} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                  <Line type="linear" dataKey="stockOut" name="Stock-Out" stroke={SERIES.out} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>

        <ChartCard
          title="Expiration monitoring" subtitle="Batches with stock, by time to expiry"
          table={<SimpleTable head={['Window', 'Batches', 'Units']} rows={data.expiry.map((e) => [e.label, num(e.batches), num(e.quantity)])} />}
        >
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={data.expiry} layout="vertical" margin={{ top: 4, right: 36, left: 8, bottom: 0 }} barCategoryGap={8}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="label" width={86} tick={{ fill: '#334155', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip content={<TooltipBox />} cursor={{ fill: '#f1f5f9' }} />
                <Bar dataKey="batches" name="Batches" radius={[0, 4, 4, 0]} maxBarSize={28}>
                  {data.expiry.map((e, i) => <Cell key={e.label} fill={expiryColor[i]} />)}
                  <LabelList dataKey="batches" position="right" style={{ fill: '#191919', fontSize: 12, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-500">Alert tiers: {data.expiryThresholds.join(' / ')} days. Expired batches cannot be dispensed.</p>
        </ChartCard>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <ChartCard
          title="Medicine category distribution" subtitle="Number of active medicines per category"
          table={<SimpleTable head={['Category', 'Medicines', 'Units']} rows={data.categories.map((c) => [c.category, num(c.medicines), num(c.quantity)])} />}
        >
          <div className="h-80">
            <ResponsiveContainer>
              <BarChart data={data.categories} layout="vertical" margin={{ top: 0, right: 28, left: 8, bottom: 0 }} barCategoryGap={4}>
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis type="category" dataKey="category" width={128} tick={{ fill: '#334155', fontSize: 11.5 }} axisLine={false} tickLine={false} interval={0} />
                <Tooltip content={<TooltipBox />} cursor={{ fill: '#f1f5f9' }} />
                <Bar dataKey="medicines" name="Medicines" fill={SERIES.in} radius={[0, 4, 4, 0]} maxBarSize={18}>
                  <LabelList dataKey="medicines" position="right" style={{ fill: '#191919', fontSize: 11, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <Card title="Low-stock overview" subtitle="Medicines needing replenishment" bodyClassName="p-0"
          actions={<Link to="/medicines?stockStatus=low_stock" className="text-xs font-semibold text-brand-700 hover:underline">View all</Link>}>
          {data.lowStockItems.length === 0 ? <EmptyState title="All stocked up" message="No medicine is at or below its minimum level." /> : (
            <ul className="divide-y divide-slate-100">
              {data.lowStockItems.map((m) => {
                const pct = Math.min(100, Math.round((m.availableQuantity / Math.max(1, m.minimumStockLevel)) * 100));
                return (
                  <li key={m._id}>
                    <Link to={`/medicines/${m._id}`} className="block px-5 py-3 hover:bg-slate-50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">{m.name} <span className="font-normal text-slate-500">{m.strength}</span></span>
                        <StockBadge status={m.stockStatus} />
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100"><div className="h-1.5 rounded-full" style={{ width: `${pct}%`, background: pct === 0 ? STATUS.critical : STATUS.warning }} /></div>
                        <span className="tnum text-xs text-slate-600">{num(m.availableQuantity)} / {num(m.minimumStockLevel)} {m.baseUnit}s</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Top dispensed" subtitle={`Most released medicines · last ${data.rangeDays} days`} bodyClassName="p-0">
          {data.topDispensed.length === 0 ? <EmptyState title="No releases yet" /> : (
            <ol className="divide-y divide-slate-100">
              {data.topDispensed.map((t, i) => (
                <li key={t._id} className="flex items-center gap-3 px-5 py-3">
                  <span className="tnum flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{i + 1}</span>
                  <span className="flex-1 truncate text-sm font-medium text-slate-800">{t.name} <span className="text-slate-500">{t.strength}</span></span>
                  <span className="tnum text-sm font-bold text-slate-900">{num(t.quantity)} <span className="text-xs font-normal text-slate-500">{t.baseUnit}s</span></span>
                </li>
              ))}
            </ol>
          )}
          <div className="grid grid-cols-2 border-t border-slate-100 text-center">
            <div className="border-r border-slate-100 px-3 py-3"><div className="flex items-center justify-center gap-1 text-xs text-slate-500"><ArrowDownToLine size={13} />Received this month</div><div className="tnum font-bold text-slate-900">{num(data.thisMonth.stockIn.quantity)}</div></div>
            <div className="px-3 py-3"><div className="flex items-center justify-center gap-1 text-xs text-slate-500"><ArrowUpFromLine size={13} />Released this month</div><div className="tnum font-bold text-slate-900">{num(data.thisMonth.stockOut.quantity)}</div></div>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Recent inventory transactions" bodyClassName="p-0" actions={<Link to="/transactions" className="text-xs font-semibold text-brand-700 hover:underline">View all</Link>}>
          <ul className="divide-y divide-slate-100">
            {data.recentTransactions.map((t) => (
              <li key={t._id} className="flex items-center gap-3 px-5 py-3">
                <TxnBadge type={t.type} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">{t.medicine?.name} {t.medicine?.strength}</div>
                  <div className="text-xs text-slate-500">Lot {t.batch?.lotNumber} · {t.referenceNo} · {t.performedBy?.fullName}</div>
                </div>
                <div className="text-right">
                  <div className={cx('tnum text-sm font-bold', ['STOCK_IN', 'ADJUSTMENT_IN'].includes(t.type) ? 'text-emerald-700' : 'text-slate-900')}>{['STOCK_IN', 'ADJUSTMENT_IN'].includes(t.type) ? '+' : '−'}{num(t.quantity)}</div>
                  <div className="text-[11px] text-slate-500">{timeAgo(t.transactionDate)}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={user.role === 'admin' ? 'Recent user activities' : 'Recent activities'} bodyClassName="p-0" actions={<Link to="/activity" className="text-xs font-semibold text-brand-700 hover:underline">View all</Link>}>
          <ul className="divide-y divide-slate-100">
            {data.recentActivities.map((a) => (
              <li key={a._id} className="flex gap-3 px-5 py-3">
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', a.status === 'failure' ? 'bg-rose-500' : 'bg-brand-500')} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-slate-800"><b>{a.userName}</b> · {a.description}</div>
                  <div className="text-xs text-slate-500">{a.module} · {a.action} · {date(a.timestamp)} · {timeAgo(a.timestamp)}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
