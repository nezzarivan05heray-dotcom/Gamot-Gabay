import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMedicineOptions } from '../utils/useMeta.js';
import { Button, Input, Modal, Select, Textarea } from './ui.jsx';
import MedicinePicker from './MedicinePicker.jsx';
import { num, date } from '../utils/format.js';

const REASONS = ['Damaged', 'Expired', 'Counting Error', 'Lost or Missing', 'Other'];
const NEEDS_EXPLANATION = ['Counting Error', 'Lost or Missing', 'Other'];

export default function AdjustmentForm({ open, onClose, presetBatch, presetReason, onSaved }) {
  const { user } = useAuth();
  const { items: medicines } = useMedicineOptions();
  const [medicineId, setMedicineId] = useState('');
  const [batches, setBatches] = useState([]);
  const [form, setForm] = useState({ batchId: '', direction: 'decrease', quantity: '', unit: '', reason: '', explanation: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    const medId = presetBatch ? (presetBatch.medicine?._id || presetBatch.medicine) : '';
    setMedicineId(medId);
    setForm({ batchId: presetBatch?._id || '', direction: 'decrease', quantity: presetReason === 'Expired' && presetBatch ? presetBatch.remainingQuantity : '', unit: presetBatch?.medicine?.baseUnit || '', reason: presetReason || '', explanation: '' });
  }, [open, presetBatch, presetReason]);

  useEffect(() => {
    if (!medicineId) { setBatches([]); return; }
    api.get('/batches', { params: { medicine: medicineId, limit: 100, sort: 'expirationDate' } })
      .then((r) => setBatches(r.data.data.filter((b) => b.status !== 'disposed'))).catch(() => setBatches([]));
  }, [medicineId]);

  const medicine = medicines.find((m) => m._id === medicineId) || presetBatch?.medicine;
  const batch = batches.find((b) => b._id === form.batchId) || (presetBatch?._id === form.batchId ? presetBatch : null);
  const units = medicine?.unitConversions || [];
  const factor = units.find((u) => u.unit === (form.unit || medicine?.baseUnit))?.factor || 1;
  const baseQty = (Number(form.quantity) || 0) * factor;
  const after = batch ? batch.remainingQuantity + (form.direction === 'decrease' ? -baseQty : baseQty) : null;
  const disposal = form.direction === 'decrease' && ['Damaged', 'Expired'].includes(form.reason);
  const needsApproval = user.role !== 'admin';
  const reasonOptions = useMemo(() => (form.direction === 'increase' ? ['Counting Error', 'Other'] : REASONS), [form.direction]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.batchId) errs.batchId = 'Select the batch to adjust';
    if (!Number.isInteger(Number(form.quantity)) || Number(form.quantity) < 1) errs.quantity = 'Enter a whole number greater than zero';
    if (!form.reason) errs.reason = 'A reason is required for every adjustment';
    if (NEEDS_EXPLANATION.includes(form.reason) && form.explanation.trim().length < 5) errs.explanation = 'Please explain (at least 5 characters)';
    if (after !== null && after < 0) errs.quantity = `Only ${num(batch.remainingQuantity)} ${medicine?.baseUnit}s remain in this batch`;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const res = await api.post('/adjustments', { ...form, quantity: Number(form.quantity), unit: form.unit || medicine?.baseUnit });
      toast.success(res.data.message);
      window.dispatchEvent(new Event('gg:notifications'));
      onSaved?.();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={disposal ? 'Record disposal' : 'Inventory adjustment'}
      description={needsApproval ? 'Your request will be sent to an administrator for approval before stock changes.' : 'As an administrator your adjustment is applied immediately (configurable in Settings).'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="adj-form" variant={disposal ? 'danger' : 'primary'} loading={saving}>{needsApproval ? 'Submit for approval' : disposal ? 'Dispose stock' : 'Apply adjustment'}</Button></>}>
      <form id="adj-form" onSubmit={submit} className="space-y-4" noValidate>
        {!presetBatch && <MedicinePicker medicines={medicines} value={medicineId} onChange={(v) => { setMedicineId(v); setForm((f) => ({ ...f, batchId: '', unit: '' })); }} />}
        <Select label="Batch" required value={form.batchId} onChange={set('batchId')} error={errors.batchId} placeholder={medicineId ? 'Select batch' : 'Select a medicine first'}
          disabled={Boolean(presetBatch)}
          options={(presetBatch && !batches.length ? [presetBatch] : batches).map((b) => ({ value: b._id, label: `Lot ${b.lotNumber} · exp ${date(b.expirationDate)} · ${num(b.remainingQuantity)} left${b.expiry?.status === 'expired' ? ' · EXPIRED' : ''}` }))} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Direction" required value={form.direction} onChange={(e) => setForm((f) => ({ ...f, direction: e.target.value, reason: '' }))}
            options={[{ value: 'decrease', label: 'Decrease (remove)' }, { value: 'increase', label: 'Increase (add back)' }]} />
          <Input label="Quantity" type="number" min="1" step="1" required value={form.quantity} onChange={set('quantity')} error={errors.quantity} />
          <Select label="Unit" value={form.unit || medicine?.baseUnit || ''} onChange={set('unit')} options={units.map((u) => ({ value: u.unit, label: `${u.unit} (${u.factor})` }))} />
        </div>
        <Select label="Reason" required value={form.reason} onChange={set('reason')} error={errors.reason} placeholder="Select a reason" options={reasonOptions} />
        <Textarea label={`Explanation${NEEDS_EXPLANATION.includes(form.reason) ? '' : ' (optional)'}`} required={NEEDS_EXPLANATION.includes(form.reason)} value={form.explanation} onChange={set('explanation')} error={errors.explanation}
          placeholder="What happened? e.g. carton crushed during delivery; count verified by two staff" />
        {batch && baseQty > 0 && (
          <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm ${after < 0 ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
            <span>Lot {batch.lotNumber}:</span><b className="tnum">{num(batch.remainingQuantity)}</b><ArrowRight size={14} /><b className="tnum">{num(after)}</b><span>{medicine?.baseUnit}s</span>
            <span className="text-xs text-slate-500">({form.direction === 'decrease' ? '−' : '+'}{num(baseQty)} base units)</span>
          </div>
        )}
        {disposal && <p className="flex items-center gap-2 text-xs text-rose-700"><AlertTriangle size={14} />This is recorded as a disposal transaction. Dispose through your licensed pharmaceutical waste handler.</p>}
      </form>
    </Modal>
  );
}
