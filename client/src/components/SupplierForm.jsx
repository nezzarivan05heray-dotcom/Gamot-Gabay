import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { Button, Input, Modal, Textarea } from './ui.jsx';

const EMPTY = { name: '', contactPerson: '', phone: '', email: '', address: '', notes: '' };

export default function SupplierForm({ open, onClose, supplier, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setErrors({}); setForm(supplier ? { ...EMPTY, ...supplier } : EMPTY); } }, [open, supplier]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (form.name.trim().length < 2) errs.name = 'Supplier name is required';
    if (form.contactPerson.trim().length < 2) errs.contactPerson = 'Contact person is required';
    if (!/^[0-9+()\-\s]{7,20}$/.test(form.phone.trim())) errs.phone = 'Enter a valid phone number';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) errs.email = 'Enter a valid email address';
    if (form.address.trim().length < 5) errs.address = 'Business address is required';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    const payload = { name: form.name, contactPerson: form.contactPerson, phone: form.phone, email: form.email, address: form.address, notes: form.notes };
    try {
      const res = supplier ? await api.put(`/suppliers/${supplier._id}`, payload) : await api.post('/suppliers', payload);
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
    <Modal open={open} onClose={onClose} title={supplier ? `Edit ${supplier.name}` : 'Add supplier'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="supplier-form" loading={saving}>{supplier ? 'Save changes' : 'Add supplier'}</Button></>}>
      <form id="supplier-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Input className="sm:col-span-2" label="Supplier / company name" required value={form.name} onChange={set('name')} error={errors.name} />
        <Input label="Contact person" required value={form.contactPerson} onChange={set('contactPerson')} error={errors.contactPerson} />
        <Input label="Phone number" required value={form.phone} onChange={set('phone')} error={errors.phone} placeholder="+63 917 000 0000" />
        <Input className="sm:col-span-2" label="Email address" type="email" required value={form.email} onChange={set('email')} error={errors.email} />
        <Textarea className="sm:col-span-2" label="Business address" required rows={2} value={form.address} onChange={set('address')} error={errors.address} />
        <Textarea className="sm:col-span-2" label="Notes" rows={2} value={form.notes} onChange={set('notes')} />
      </form>
    </Modal>
  );
}
