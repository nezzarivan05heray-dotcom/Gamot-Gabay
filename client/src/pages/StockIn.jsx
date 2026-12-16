import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, Calculator, CheckCircle2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useMedicineOptions, useSupplierOptions } from '../utils/useMeta.js';
import { useFetch } from '../utils/useFetch.js';
import { Button, Card, Input, PageHeader, Select, Textarea, DataTable } from '../components/ui.jsx';
import MedicinePicker from '../components/MedicinePicker.jsx';
import MedicineForm from '../components/MedicineForm.jsx';
import { num, peso, today, dateTime, date } from '../utils/format.js';

const blank = (medicineId = '') => ({ medicineId, supplierId: '', lotNumber: '', manufacturingDate: '', expirationDate: '', dateReceived: today(), quantity: '', unit: '', purchaseCost: '', remarks: '' });

export default function StockIn() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const meds = useMedicineOptions();
  const suppliers = useSupplierOptions();
  const [form, setForm] = useState(blank(params.get('medicine') || ''));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [newMed, setNewMed] = useState(false);
  const recent = useFetch('/stock/transactions', { type: 'STOCK_IN', limit: 8 });

  const med = meds.items.find((m) => m._id === form.medicineId);
  const unit = form.unit || med?.unitConversions.at(-1)?.unit || '';
  const factor = med?.unitConversions.find((c) => c.unit === unit)?.factor || 0;
  const qty = Number(form.quantity);
  const validQty = Number.isInteger(qty) && qty > 0;
  const base = validQty ? qty * factor : 0;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const e = {};
    if (!form.medicineId) e.medicineId = 'Select the medicine received';
    if (!form.supplierId) e.supplierId = 'Select the supplier';
    if (!form.lotNumber.trim()) e.lotNumber = 'Lot number is required';
    else if (!/^[A-Za-z0-9\-/]+$/.test(form.lotNumber.trim())) e.lotNumber = 'Letters, digits, dashes and slashes only';
    if (!form.expirationDate) e.expirationDate = 'Expiration date is required';
    else if (form.expirationDate <= today()) e.expirationDate = 'Cannot receive expired or same-day-expiry stock';
    if (form.manufacturingDate && form.expirationDate && form.manufacturingDate >= form.expirationDate) e.manufacturingDate = 'Must be before the expiration date';
    if (form.manufacturingDate && form.manufacturingDate > form.dateReceived) e.manufacturingDate = 'Cannot be after the date received';
    if (form.dateReceived > today()) e.dateReceived = 'Cannot be in the future';
    if (!validQty) e.quantity = 'Whole number greater than zero';
    if (form.purchaseCost !== '' && Number(form.purchaseCost) < 0) e.purchaseCost = 'Cannot be negative';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = { ...form, unit, quantity: qty, purchaseCost: Number(form.purchaseCost) || 0 };
      if (!payload.manufacturingDate) delete payload.manufacturingDate;
      const res = await api.post('/stock/in', payload);
      toast.success(res.data.message);
      setReceipt({ ...res.data.data, medicine: med, unit, qty });
      setForm(blank());
      meds.reload();
      recent.reload();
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
      <PageHeader icon={ArrowDownToLine} title="Stock-In · Receive Delivery" description="Record incoming deliveries per batch. Quantities are converted to base units automatically, and a transaction, audit record and activity log are created."
        actions={can(user, 'medicine:write') && <Button variant="secondary" icon={Plus} onClick={() => setNewMed(true)}>New medicine record</Button>} />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Delivery details" className="xl:col-span-3">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <MedicinePicker medicines={meds.items} value={form.medicineId} onChange={(v) => setForm((f) => ({ ...f, medicineId: v, unit: '' }))} error={errors.medicineId} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Supplier" required value={form.supplierId} onChange={set('supplierId')} error={errors.supplierId} placeholder="Select supplier" options={suppliers.map((s) => ({ value: s._id, label: s.name }))} />
              <Input label="Lot / batch number" required value={form.lotNumber} onChange={set('lotNumber')} error={errors.lotNumber} placeholder="e.g. PAR26-1234" />
              <Input label="Manufacturing date" type="date" value={form.manufacturingDate} onChange={set('manufacturingDate')} error={errors.manufacturingDate} max={today()} />
              <Input label="Expiration date" type="date" required value={form.expirationDate} onChange={set('expirationDate')} error={errors.expirationDate} min={today()} />
              <Input label="Date received" type="date" required value={form.dateReceived} onChange={set('dateReceived')} error={errors.dateReceived} max={today()} />
              <Input label="Total purchase cost (₱)" type="number" min="0" step="0.01" value={form.purchaseCost} onChange={set('purchaseCost')} error={errors.purchaseCost} placeholder="0.00" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Quantity received" type="number" min="1" step="1" required value={form.quantity} onChange={set('quantity')} error={errors.quantity} />
              <Select label="Packaging unit" required value={unit} onChange={set('unit')} disabled={!med}
                options={(med?.unitConversions || []).map((c) => ({ value: c.unit, label: `${c.unit} (= ${num(c.factor)} ${med.baseUnit}${c.factor > 1 ? 's' : ''})` }))} placeholder={med ? undefined : 'Select medicine first'} />
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
              <Calculator size={20} className="text-brand-700" />
              <div className="text-sm text-brand-900">
                {med && validQty ? (
                  <>
                    <b className="tnum">{num(qty)} {unit}{qty > 1 ? 's' : ''}</b> × {num(factor)} = <b className="tnum text-lg">{num(base)} {med.baseUnit}s</b> will be added
                    {form.purchaseCost > 0 && <span className="text-brand-700"> · unit cost {peso(Number(form.purchaseCost) / base)}</span>}
                  </>
                ) : 'Enter a quantity to see the converted base-unit total.'}
              </div>
            </div>
            <Textarea label="Remarks" value={form.remarks} onChange={set('remarks')} placeholder="Delivery receipt no., condition on arrival…" />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => { setForm(blank()); setErrors({}); }}>Clear</Button>
              <Button type="submit" icon={ArrowDownToLine} loading={saving}>Record stock-in</Button>
            </div>
          </form>
        </Card>

        <div className="space-y-6 xl:col-span-2">
          {receipt && (
            <Card>
              <div className="flex gap-3">
                <CheckCircle2 className="shrink-0 text-emerald-600" size={28} />
                <div className="text-sm">
                  <div className="font-bold text-slate-900">Stock-in recorded · {receipt.referenceNo}</div>
                  <p className="mt-1 text-slate-600">{num(receipt.qty)} {receipt.unit}(s) of <b>{receipt.medicine?.name} {receipt.medicine?.strength}</b> = <b>{num(receipt.baseQuantity)} {receipt.medicine?.baseUnit}s</b> into lot <b>{receipt.batch.lotNumber}</b> (now {num(receipt.batch.remainingQuantity)}).</p>
                  <Link to={`/medicines/${receipt.medicine?._id}`} className="mt-2 inline-block font-semibold text-brand-700 hover:underline">View medicine →</Link>
                </div>
              </div>
            </Card>
          )}
          <Card title="Recent deliveries" bodyClassName="p-0">
            <DataTable dense loading={recent.loading} rows={recent.data} columns={[
              { key: 'd', label: 'Received', render: (t) => <span className="text-xs">{date(t.transactionDate)}</span> },
              { key: 'm', label: 'Medicine', render: (t) => <div><div className="text-sm font-medium">{t.medicine?.name}</div><div className="text-xs text-slate-500">Lot {t.batch?.lotNumber} · {t.supplier?.name}</div></div> },
              { key: 'q', label: 'Qty', align: 'right', render: (t) => <span className="font-semibold text-emerald-700">+{num(t.quantity)}</span> },
            ]} />
            <div className="px-4 py-2 text-xs text-slate-400">Last refreshed {dateTime(new Date())}</div>
          </Card>
        </div>
      </div>
      <MedicineForm open={newMed} onClose={() => setNewMed(false)} onSaved={(m) => { meds.reload(); setForm((f) => ({ ...f, medicineId: m._id })); }} />
    </div>
  );
}
