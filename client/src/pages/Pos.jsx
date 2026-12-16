import { useMemo, useState } from 'react';
import { ShoppingCart, Trash2, Plus, Minus, Receipt, Search, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../api/client.js';
import { useMedicineOptions } from '../utils/useMeta.js';
import { useFetch } from '../utils/useFetch.js';
import { Button, Card, Input, PageHeader, DataTable, cx } from '../components/ui.jsx';
import { RxBadge } from '../components/status.jsx';
import { num, peso, dateTime } from '../utils/format.js';

const newRequestId = () => `POS-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

export default function Pos() {
  const meds = useMedicineOptions();
  const history = useFetch('/pos/transactions', { limit: 6 });
  const [q, setQ] = useState('');
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState('');
  const [rx, setRx] = useState('');
  const [requestId, setRequestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const list = useMemo(() => {
    const s = q.toLowerCase();
    return meds.items.filter((m) => m.availableQuantity > 0 && (!s || `${m.name} ${m.genericName} ${m.brandName} ${m.barcode}`.toLowerCase().includes(s))).slice(0, 30);
  }, [q, meds.items]);

  const add = (m) => setCart((c) => {
    const i = c.findIndex((x) => x.medicine._id === m._id);
    if (i >= 0) return c.map((x, j) => (j === i ? { ...x, quantity: x.quantity + 1 } : x));
    return [...c, { medicine: m, quantity: 1, unit: m.baseUnit }];
  });
  const update = (i, patch) => setCart((c) => c.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const lineBase = (l) => l.quantity * (l.medicine.unitConversions.find((u) => u.unit === l.unit)?.factor || 1);
  const total = cart.reduce((s, l) => s + lineBase(l) * (l.medicine.unitPrice || 0), 0);
  const invalid = cart.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1 || lineBase(l) > l.medicine.availableQuantity);

  const checkout = async () => {
    setBusy(true);
    try {
      const res = await api.post('/pos/checkout', {
        requestId, customerName: customer, prescriptionRef: rx,
        items: cart.map((l) => ({ medicineId: l.medicine._id, quantity: l.quantity, unit: l.unit })),
      });
      if (res.data.duplicate) toast(res.data.message, { icon: 'ℹ️' }); else toast.success(res.data.message);
      setReceipt(res.data.data);
      setCart([]); setCustomer(''); setRx(''); setRequestId(newRequestId());
      meds.reload(); history.reload();
      window.dispatchEvent(new Event('gg:notifications'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader icon={ShoppingCart} title="POS Checkout (Simulation)"
        description="Simulated point-of-sale that calls the same secure inventory-deduction service an external POS/EHR would use. Each checkout carries an idempotency key so a retried request is never deducted twice." />
      <div className="mb-4 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
        <Info size={16} className="shrink-0" />This is an in-app simulator. No third-party POS or EHR product is connected; external systems can integrate through <code className="font-mono">POST /api/integrations/inventory/deduct</code> using an API key.
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Products" className="xl:col-span-3" bodyClassName="p-0">
          <div className="border-b border-slate-100 p-4">
            <div className="relative"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
              <input className="input pl-9" placeholder="Search or scan barcode…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" /></div>
          </div>
          <ul className="grid max-h-[560px] gap-2 overflow-y-auto p-4 sm:grid-cols-2">
            {list.map((m) => (
              <li key={m._id}>
                <button type="button" onClick={() => add(m)} className="w-full rounded-xl border border-slate-200 p-3 text-left transition hover:border-brand-400 hover:bg-brand-50/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900">{m.name} <span className="font-normal text-slate-500">{m.strength}</span></span>
                    <RxBadge value={m.prescriptionClass} />
                  </div>
                  <div className="mt-1 flex justify-between text-xs text-slate-500"><span>{peso(m.unitPrice)} / {m.baseUnit}</span><span className="tnum">{num(m.availableQuantity)} in stock</span></div>
                </button>
              </li>
            ))}
            {!list.length && <li className="col-span-2 py-10 text-center text-sm text-slate-500">No in-stock product matches.</li>}
          </ul>
        </Card>

        <div className="space-y-6 xl:col-span-2">
          <Card title={`Cart (${cart.length})`} subtitle={<span className="font-mono">{requestId}</span>}>
            {cart.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Tap a product to add it.</p> : (
              <ul className="divide-y divide-slate-100">
                {cart.map((l, i) => {
                  const over = lineBase(l) > l.medicine.availableQuantity;
                  return (
                    <li key={l.medicine._id} className="py-3">
                      <div className="flex justify-between gap-2 text-sm"><b>{l.medicine.name} {l.medicine.strength}</b><span className="tnum font-semibold">{peso(lineBase(l) * l.medicine.unitPrice)}</span></div>
                      <div className="mt-2 flex items-center gap-2">
                        <Button variant="secondary" size="sm" icon={Minus} aria-label="Decrease" onClick={() => update(i, { quantity: Math.max(1, l.quantity - 1) })} />
                        <input type="number" min="1" value={l.quantity} onChange={(e) => update(i, { quantity: Number(e.target.value) })} className="input w-16 py-1 text-center" aria-label="Quantity" />
                        <Button variant="secondary" size="sm" icon={Plus} aria-label="Increase" onClick={() => update(i, { quantity: l.quantity + 1 })} />
                        <select value={l.unit} onChange={(e) => update(i, { unit: e.target.value })} className="input w-28 py-1" aria-label="Unit">
                          {l.medicine.unitConversions.map((u) => <option key={u.unit} value={u.unit}>{u.unit}</option>)}
                        </select>
                        <button type="button" onClick={() => setCart((c) => c.filter((_, j) => j !== i))} className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove"><Trash2 size={16} /></button>
                      </div>
                      <div className={cx('mt-1 text-xs', over ? 'font-semibold text-rose-600' : 'text-slate-500')}>{num(lineBase(l))} {l.medicine.baseUnit}s{over ? ` — only ${num(l.medicine.availableQuantity)} available` : ''}</div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Input label="Customer" value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Walk-in" />
              <Input label="Prescription ref." value={rx} onChange={(e) => setRx(e.target.value)} placeholder="Optional" />
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
              <span className="text-sm text-slate-500">Total</span><span className="tnum text-2xl font-extrabold text-ink">{peso(total)}</span>
            </div>
            <Button className="mt-4 w-full" size="lg" icon={Receipt} disabled={!cart.length || invalid} loading={busy} onClick={checkout}>Complete checkout</Button>
          </Card>
          {receipt && (
            <Card title={`Receipt ${receipt.receiptNo}`} subtitle={dateTime(receipt.createdAt)}>
              <ul className="space-y-2 text-sm">
                {receipt.items.map((it) => (
                  <li key={it.medicine}>
                    <div className="flex justify-between"><span>{it.medicineName} × {it.quantity} {it.unit}</span><b className="tnum">{peso(it.lineTotal)}</b></div>
                    <div className="text-xs text-slate-500">FEFO: {it.allocations.map((a) => `lot ${a.lotNumber} (${a.quantity})`).join(', ')}</div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex justify-between border-t border-slate-100 pt-3 font-bold"><span>Total</span><span className="tnum">{peso(receipt.totalAmount)}</span></div>
            </Card>
          )}
          <Card title="Recent POS transactions" bodyClassName="p-0">
            <DataTable dense rows={history.data} loading={history.loading} columns={[
              { key: 'r', label: 'Receipt', render: (p) => <span className="font-mono text-xs">{p.receiptNo}</span> },
              { key: 's', label: 'Source', render: (p) => <span className="text-xs">{p.source}</span> },
              { key: 'i', label: 'Items', align: 'right', render: (p) => p.items.length },
              { key: 't', label: 'Total', align: 'right', render: (p) => peso(p.totalAmount) },
            ]} />
          </Card>
        </div>
      </div>
    </div>
  );
}
