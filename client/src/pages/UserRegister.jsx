import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { UserPlus, ShieldCheck, Boxes, Eye } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { Button, Card, Input, PageHeader, PasswordInput, cx } from '../components/ui.jsx';
import PasswordRules, { passwordOk } from '../components/PasswordRules.jsx';

const ROLES = [
  { value: 'admin', label: 'Admin / Head Pharmacist', icon: ShieldCheck, text: 'Full access: medicines, approvals, users, suppliers, settings, all logs.' },
  { value: 'staff', label: 'Inventory Staff / Clerk', icon: Boxes, text: 'Stock-In, Stock-Out, POS, report damaged/expired stock, own activity.' },
  { value: 'viewer', label: 'Viewer / Auditor', icon: Eye, text: 'Read-only: inventory, expiry, reports and audit logs.' },
];

export default function UserRegister() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', username: '', password: '', confirmPassword: '', role: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (form.fullName.trim().length < 2) errs.fullName = 'Full name is required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) errs.email = 'Enter a valid email address';
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(form.username.trim())) errs.username = '3–30 letters, numbers, dots, underscores or dashes';
    if (!passwordOk(form.password)) errs.password = 'Password does not meet the requirements below';
    if (form.password !== form.confirmPassword) errs.confirmPassword = 'Passwords do not match';
    if (!form.role) errs.role = 'Assign a role';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const res = await api.post('/users', form);
      toast.success(res.data.message);
      navigate(`/users/${res.data.data._id}`);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader icon={UserPlus} breadcrumb={<Link to="/users" className="hover:underline">User Management</Link>} title="Register Staff Account"
        description="Admin-controlled sign-up: public self-registration is disabled. The new user must change this temporary password at first sign-in." />
      <form onSubmit={submit} noValidate className="grid gap-6 xl:grid-cols-3">
        <Card title="Account details" className="xl:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input className="sm:col-span-2" label="Full name" required value={form.fullName} onChange={set('fullName')} error={errors.fullName} autoComplete="off" placeholder="e.g. Ana Reyes" />
            <Input label="Email address" type="email" required value={form.email} onChange={set('email')} error={errors.email} autoComplete="off" />
            <Input label="Username" required value={form.username} onChange={set('username')} error={errors.username} autoComplete="off" hint="Used to sign in" />
            <PasswordInput label="Temporary password" required value={form.password} onChange={set('password')} error={errors.password} autoComplete="new-password" />
            <PasswordInput label="Confirm password" required value={form.confirmPassword} onChange={set('confirmPassword')} error={errors.confirmPassword} autoComplete="new-password" />
            <div className="sm:col-span-2"><PasswordRules value={form.password} /></div>
          </div>
        </Card>
        <Card title="Assigned role" subtitle="Permissions are enforced by the server">
          <div className="space-y-2" role="radiogroup" aria-label="Role">
            {ROLES.map((r) => (
              <label key={r.value} className={cx('flex cursor-pointer gap-3 rounded-xl border p-3 transition', form.role === r.value ? 'border-brand-400 bg-brand-50 ring-2 ring-brand-500/20' : 'border-slate-200 hover:border-slate-300')}>
                <input type="radio" name="role" value={r.value} checked={form.role === r.value} onChange={set('role')} className="sr-only" />
                <r.icon size={20} className={form.role === r.value ? 'text-brand-700' : 'text-slate-400'} />
                <span><span className="block text-sm font-semibold text-slate-900">{r.label}</span><span className="block text-xs text-slate-500">{r.text}</span></span>
              </label>
            ))}
            {errors.role && <p className="text-xs font-medium text-rose-600">{errors.role}</p>}
          </div>
          <Button type="submit" className="mt-5 w-full" icon={UserPlus} loading={saving}>Create account</Button>
        </Card>
      </form>
    </div>
  );
}
