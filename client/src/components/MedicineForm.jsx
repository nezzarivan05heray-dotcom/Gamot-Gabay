import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useMeta } from '../utils/useMeta.js';
import { Button, Input, Modal, Select, Textarea } from './ui.jsx';

const EMPTY = {
  name: '', genericName: '', brandName: '', category: '', dosageForm: '', strength: '', manufacturer: '', barcode: '',
  prescriptionClass: 'OTC', baseUnit: 'tablet', unitConversions: [{ unit: 'strip', factor: 10 }, { unit: 'box', factor: 100 }],
  minimumStockLevel: 0, unitPrice: 0, description: '',
};

export default function MedicineForm({ open, onClose, medicine, onSaved }) {
  const meta = useMeta();
  const editing = Boolean(medicine);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(medicine ? {
      ...EMPTY, ...medicine, barcode: medicine.barcode || '',
      unitConversions: (medicine.unitConversions || []).filter((c) => c.unit !== medicine.baseUnit).map((c) => ({ unit: c.unit, factor: c.factor })),
    } : EMPTY);
  }, [open, medicine]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setConv = (i, k, v) => setForm((f) => ({ ...f, unitConversions: f.unitConversions.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));

  const validate = () => {
    const e = {};
    for (const k of ['name', 'genericName', 'category', 'dosageForm', 'strength', 'prescriptionClass', 'baseUnit']) if (!String(form[k]).trim()) e[k] = 'Required';
    if (Number(form.minimumStockLevel) < 0 || !Number.isInteger(Number(form.minimumStockLevel))) e.minimumStockLevel = 'Whole number, 0 or more';
    if (Number(form.unitPrice) < 0) e.unitPrice = 'Cannot be negative';
    const seen = new Set([form.baseUnit]);
    form.unitConversions.forEach((c, i) => {
      const f = Number(c.factor);
      if (!c.unit) e[`conv${i}`] = 'Choose a unit';
      else if (seen.has(c.unit)) e[`conv${i}`] = 'Duplicate unit';
      else if (!Number.isInteger(f) || f < 2) e[`conv${i}`] = `Must hold 2 or more ${form.baseUnit}s (whole number)`;
      seen.add(c.unit);
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    setSaving(true);
    const payload = {
      name: form.name, genericName: form.genericName, brandName: form.brandName, category: form.category, dosageForm: form.dosageForm,
      strength: form.strength, manufacturer: form.manufacturer, barcode: form.barcode, prescriptionClass: form.prescriptionClass,
      baseUnit: form.baseUnit, unitConversions: form.unitConversions.map((c) => ({ unit: c.unit, factor: Number(c.factor) })),
      minimumStockLevel: Number(form.minimumStockLevel), unitPrice: Number(form.unitPrice), description: form.description,
    };
    if (!editing && !payload.barcode) delete payload.barcode;
    try {
      const res = editing ? await api.put(`/medicines/${medicine._id}`, payload) : await api.post('/medicines', payload);
      toast.success(res.data.message);
      onSaved?.(res.data.data);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={editing ? `Edit ${medicine.name}` : 'Add medicine'}
      description={editing ? `${medicine.medicineCode} · changes are recorded in the audit trail` : 'A medicine code is generated automatically. Stock is added through Stock-In.'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="medicine-form" loading={saving}>{editing ? 'Save changes' : 'Create medicine'}</Button></>}>
      <form id="medicine-form" onSubmit={submit} className="space-y-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Medicine name" required value={form.name} onChange={set('name')} error={errors.name} placeholder="e.g. Paracetamol" />
          <Input label="Generic name" required value={form.genericName} onChange={set('genericName')} error={errors.genericName} />
          <Input label="Brand name" value={form.brandName} onChange={set('brandName')} />
          <Input label="Manufacturer" value={form.manufacturer} onChange={set('manufacturer')} />
          <Select label="Category" required value={form.category} onChange={set('category')} options={meta.categories} placeholder="Select category" error={errors.category} />
          <Select label="Dosage form" required value={form.dosageForm} onChange={set('dosageForm')} options={meta.dosageForms} placeholder="Select dosage form" error={errors.dosageForm} />
          <Input label="Strength" required value={form.strength} onChange={set('strength')} error={errors.strength} placeholder="e.g. 500 mg" />
          <Select label="Prescription classification" required value={form.prescriptionClass} onChange={set('prescriptionClass')} error={errors.prescriptionClass}
            options={[{ value: 'OTC', label: 'OTC – Over the counter' }, { value: 'Rx', label: 'Rx – Prescription' }, { value: 'Rx-Controlled', label: 'Rx – Controlled / dangerous drug' }]} />
          <Input label="Barcode / product code" value={form.barcode} onChange={set('barcode')} error={errors.barcode} placeholder="Optional" />
          <Input label="Selling price per base unit (₱)" type="number" min="0" step="0.01" value={form.unitPrice} onChange={set('unitPrice')} error={errors.unitPrice} />
        </div>

        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold text-slate-800">Units & packaging conversion</legend>
          <p className="mb-3 text-xs text-slate-500">All stock is stored in the base unit. Define how many base units each package contains.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Base (smallest) unit" required value={form.baseUnit} onChange={set('baseUnit')} options={meta.units} disabled={editing && medicine.activeBatches > 0}
              hint={editing ? 'Locked once batches exist' : 'e.g. tablet, capsule, bottle'} error={errors.baseUnit} />
            <Input label="Minimum stock level (base units)" type="number" min="0" required value={form.minimumStockLevel} onChange={set('minimumStockLevel')} error={errors.minimumStockLevel} hint="Low-stock alert threshold" />
          </div>
          <div className="mt-4 space-y-2">
            {form.unitConversions.map((c, i) => (
              <div key={i} className="flex flex-wrap items-start gap-2">
                <span className="mt-2 text-sm text-slate-500">1</span>
                <select aria-label="Package unit" value={c.unit} onChange={(e) => setConv(i, 'unit', e.target.value)} className="input w-36">
                  <option value="">Unit…</option>
                  {meta.units.filter((u) => u !== form.baseUnit).map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
                <span className="mt-2 text-sm text-slate-500">=</span>
                <input aria-label="Factor" type="number" min="2" step="1" value={c.factor} onChange={(e) => setConv(i, 'factor', e.target.value)} className="input w-28" />
                <span className="mt-2 text-sm text-slate-600">{form.baseUnit}s</span>
                <button type="button" onClick={() => setForm((f) => ({ ...f, unitConversions: f.unitConversions.filter((_, j) => j !== i) }))} className="mt-1 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove unit"><Trash2 size={16} /></button>
                {errors[`conv${i}`] && <p className="w-full text-xs font-medium text-rose-600">{errors[`conv${i}`]}</p>}
              </div>
            ))}
            <Button variant="ghost" size="sm" icon={Plus} onClick={() => setForm((f) => ({ ...f, unitConversions: [...f.unitConversions, { unit: '', factor: '' }] }))}>Add package unit</Button>
            {errors.unitConversions && <p className="text-xs font-medium text-rose-600">{errors.unitConversions}</p>}
          </div>
        </fieldset>

        <Textarea label="Description / notes" value={form.description} onChange={set('description')} />
      </form>
    </Modal>
  );
}
