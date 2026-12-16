import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpFromLine, CheckCircle2, Sparkles, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useMedicineOptions } from '../utils/useMeta.js';
import { useFetch } from '../utils/useFetch.js';
import { Button, Card, Input, PageHeader, Select, Textarea, Tabs, Badge, cx } from '../components/ui.jsx';
import MedicinePicker from '../components/MedicinePicker.jsx';
import { num, date } from '../utils/format.js';

export default function StockOut() {
  const [params] = useSearchParams();
  const meds = useMedicineOptions();
  const { data: settings } = useFetch('/settings');
  const [form, setForm] = useState({ medicineId: params.get('medicine') || '', quantity: '', unit: '', method: '', batchId: '', recipient: '', remarks: '' });
  const [rec, setRec] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  const med = meds.items.find((m) => m._id === form.medicineId);
  const method = form.method || settings?.defaultRotationMethod || 'FEFO';
  const unit = form.unit || med?.baseUnit || '';
  const qty = Number(form.quantity);
  const validQty = Number.isInteger(qty) && qty > 0;

  useEffect(() => {
    if (!form.medicineId) { setRec(null); return undefined; }
    const t = setTimeout(() => {
      api.get(`/medicines/${form.medicineId}/recommendation`, { params: { method, ...(validQty && unit ? { quantity: qty, unit } : {}) } })
        .then((r) => setRec(r.data.data)).catch((err) => setRec({ error: errorMessage(err) }));
    }, 250);
    return () => clearTimeout(t);
  }, [form.medicineId, method, qty, unit, validQty, result]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const factor = med?.unitConversions.find((c) => c.unit === unit)?.factor || 1;
  const base = validQty ? qty * factor : 0;
  const selectedBatch = rec?.batches?.find((b) => b._id === form.batchId);
  const short = form.batchId ? (selectedBatch && base > selectedBatch.remainingQuantity) : rec?.allocation?.shortfall > 0;

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!form.medicineId) e.medicineId = 'Select a medicine';
    if (!validQty) e.quantity = 'Whole number greater than zero';
    else if (short) e.quantity = `Not enough non-expired stock (available: ${num(form.batchId ? selectedBatch?.remainingQuantity : rec?.availableQuantity)} ${med?.baseUnit}s)`;
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const payload = { medicineId: form.medicineId, quantity: qty, unit, recipient: form.recipient, remarks: form.remarks };
      if (form.batchId) payload.batchId = form.batchId;
      else payload.method = method;
      const res = await api.post('/stock/out', payload);
      toast.success(res.data.message);
      setResult({ ...res.data.data, medicine: med });
      setForm((f) => ({ ...f, quantity: '', batchId: '', recipient: '', remarks: '' }));
      meds.reload();
      window.dispatchEvent(new Event('gg:notifications'));
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader icon={ArrowUpFromLine} title="Stock-Out · Release / Dispense" description="Batches are allocated automatically by FEFO (first expired, first out) or FIFO (first in, first out). Expired batches and over-dispensing are blocked." />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Release details" className="xl:col-span-3">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <MedicinePicker medicines={meds.items} value={form.medicineId} onChange={(v) => setForm((f) => ({ ...f, medicineId: v, unit: '', batchId: '' }))} error={errors.medicineId} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Quantity to release" type="number" min="1" step="1" required value={form.quantity} onChange={set('quantity')} error={errors.quantity} />
              <Select label="Unit" value={unit} onChange={set('unit')} disabled={!med} options={(med?.unitConversions || []).map((c) => ({ value: c.unit, label: `${c.unit} (= ${num(c.factor)})` }))} />
            </div>
            <div>
              <div className="label">Batch selection</div>
              <Tabs value={form.batchId ? 'MANUAL' : method} onChange={(v) => setForm((f) => ({ ...f, method: v === 'MANUAL' ? f.method : v, batchId: v === 'MANUAL' ? (rec?.recommended?._id || '') : '' }))}
                tabs={[{ value: 'FEFO', label: 'FEFO · nearest expiry' }, { value: 'FIFO', label: 'FIFO · oldest received' }, { value: 'MANUAL', label: 'Choose batch' }]} />
              {form.batchId !== '' && (
                <Select className="mt-3" label="Batch" value={form.batchId} onChange={set('batchId')}
                  options={(rec?.batches || []).map((b) => ({ value: b._id, label: `Lot ${b.lotNumber} · exp ${date(b.expirationDate)} · ${num(b.remainingQuantity)} left${b._id === rec?.recommended?._id ? ' (recommended)' : ''}` }))} />
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Recipient / released to" value={form.recipient} onChange={set('recipient')} placeholder="e.g. Ward 2, walk-in customer" />
              <Textarea label="Remarks" rows={1} value={form.remarks} onChange={set('remarks')} placeholder="Prescription no., notes" />
            </div>
            <div className="flex justify-end"><Button type="submit" icon={ArrowUpFromLine} loading={saving} disabled={!med}>Record stock-out</Button></div>
          </form>
        </Card>

        <div className="space-y-6 xl:col-span-2">
          <Card title={<span className="flex items-center gap-2"><Sparkles size={16} className="text-amber-500" />Batch recommendation</span>} subtitle={med ? `${med.name} ${med.strength} · ${form.batchId ? 'manual selection' : method}` : 'Select a medicine'}>
            {!med ? <p className="text-sm text-slate-500">The recommended batch and allocation preview appear here.</p> : rec?.error ? <p className="text-sm text-rose-600">{rec.error}</p> : !rec ? <p className="text-sm text-slate-500">Loading…</p> : (
              <div className="space-y-3">
                <div className="flex justify-between text-sm"><span className="text-slate-500">Available (non-expired)</span><b className="tnum">{num(rec.availableQuantity)} {med.baseUnit}s</b></div>
                {rec.expiredBatchesBlocked > 0 && <div className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800"><ShieldAlert size={14} />{rec.expiredBatchesBlocked} expired batch(es) blocked from release</div>}
                {rec.batches.length === 0 && <p className="text-sm font-semibold text-rose-700">No dispensable batch. This medicine is out of stock.</p>}
                <ol className="space-y-2">
                  {rec.batches.slice(0, 6).map((b, i) => {
                    const line = form.batchId ? (b._id === form.batchId && base ? { quantity: Math.min(base, b.remainingQuantity) } : null) : rec.allocation?.lines.find((l) => l.batchId === b._id);
                    return (
                      <li key={b._id} className={cx('rounded-xl border px-3 py-2.5 text-sm', line ? 'border-brand-300 bg-brand-50' : 'border-slate-200')}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">#{i + 1} Lot {b.lotNumber}</span>
                          {i === 0 && !form.batchId && <Badge color="brand">Release first</Badge>}
                        </div>
                        <div className="mt-0.5 flex justify-between text-xs text-slate-500">
                          <span>Exp {date(b.expirationDate)} · rcvd {date(b.dateReceived)}</span>
                          <span className="tnum">{num(b.remainingQuantity)} left</span>
                        </div>
                        {line && <div className="mt-1 text-xs font-bold text-brand-800">Will take {num(line.quantity)} {med.baseUnit}s</div>}
                      </li>
                    );
                  })}
                </ol>
                {short && <p className="text-sm font-semibold text-rose-700">Requested {num(base)} exceeds what can be released.</p>}
              </div>
            )}
          </Card>
          {result && (
            <Card>
              <div className="flex gap-3">
                <CheckCircle2 className="shrink-0 text-emerald-600" size={28} />
                <div className="text-sm">
                  <div className="font-bold">Released · {result.referenceNo}</div>
                  <p className="mt-1 text-slate-600">{num(result.baseQuantity)} {result.medicine?.baseUnit}s via {result.method}:</p>
                  <ul className="mt-1 list-inside list-disc text-slate-600">{result.lines.map((l) => <li key={l.batchId}>Lot {l.lotNumber}: {num(l.quantity)} (remaining {num(l.remaining)})</li>)}</ul>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
