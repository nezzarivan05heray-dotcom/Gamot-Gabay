import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useSupplierOptions } from '../utils/useMeta.js';
import { Button, Input, Modal, Select, Textarea } from './ui.jsx';
import { toInputDate } from '../utils/format.js';

/** Admin-only correction of batch metadata. Quantities change only through transactions. */
export default function BatchEditModal({ batch, onClose, onSaved }) {
  const suppliers = useSupplierOptions();
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (batch) {
      setErrors({});
      setForm({
        lotNumber: batch.lotNumber, manufacturingDate: toInputDate(batch.manufacturingDate), expirationDate: toInputDate(batch.expirationDate),
        supplierId: batch.supplier?._id || batch.supplier || '', purchaseCost: batch.purchaseCost ?? 0, notes: batch.notes || '', reason: '',
      });
    }
  }, [batch]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (!form.reason?.trim() || form.reason.trim().length < 3) return setErrors({ reason: 'Explain why this batch is being corrected' });
    setSaving(true);
    try {
      const res = await api.put(`/batches/${batch._id}`, {
        ...form, manufacturingDate: form.manufacturingDate || null, supplierId: form.supplierId || null, purchaseCost: Number(form.purchaseCost),
      });
      toast.success(res.data.message);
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
    <Modal open={Boolean(batch)} onClose={onClose} title={`Edit batch ${batch?.lotNumber || ''}`} description="Corrects batch details. Quantities can only change through Stock-In, Stock-Out or approved adjustments."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="batch-form" loading={saving}>Save batch</Button></>}>
      <form id="batch-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Input label="Lot / batch number" value={form.lotNumber || ''} onChange={set('lotNumber')} error={errors.lotNumber} required />
        <Select label="Supplier" value={form.supplierId || ''} onChange={set('supplierId')} placeholder="None" options={suppliers.map((s) => ({ value: s._id, label: s.name }))} />
        <Input label="Manufacturing date" type="date" value={form.manufacturingDate || ''} onChange={set('manufacturingDate')} error={errors.manufacturingDate} />
        <Input label="Expiration date" type="date" value={form.expirationDate || ''} onChange={set('expirationDate')} error={errors.expirationDate} required />
        <Input label="Total purchase cost (₱)" type="number" min="0" step="0.01" value={form.purchaseCost} onChange={set('purchaseCost')} error={errors.purchaseCost} />
        <Input label="Notes" value={form.notes || ''} onChange={set('notes')} />
        <Textarea className="sm:col-span-2" label="Reason for change" required value={form.reason || ''} onChange={set('reason')} error={errors.reason} placeholder="e.g. Expiry date mis-typed during receiving; corrected from delivery receipt" />
      </form>
    </Modal>
  );
}
