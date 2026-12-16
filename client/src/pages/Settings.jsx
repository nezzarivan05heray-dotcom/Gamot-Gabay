import { useEffect, useState } from 'react';
import { Settings as Cog, Save, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useFetch } from '../utils/useFetch.js';
import { Button, Card, Input, PageHeader, Select, Spinner } from '../components/ui.jsx';
import { dateTime } from '../utils/format.js';

export default function SettingsPage() {
  const { user } = useAuth();
  const editable = can(user, 'settings:write');
  const { data, reload } = useFetch('/settings');
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) setForm({ ...data, thresholds: data.expiryAlertThresholds.join(', ') }); }, [data]);
  if (!form) return <Spinner />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    const th = form.thresholds.split(/[,\s]+/).filter(Boolean).map(Number);
    const errs = {};
    if (!th.length || th.some((n) => !Number.isInteger(n) || n < 1 || n > 730)) errs.thresholds = 'Enter whole numbers of days between 1 and 730, separated by commas';
    const ranges = { slowMovingDays: [7, 365], sessionTimeoutMinutes: [5, 60], maxFailedLogins: [3, 10], lockoutMinutes: [1, 1440] };
    for (const [k, [lo, hi]] of Object.entries(ranges)) if (!(Number(form[k]) >= lo && Number(form[k]) <= hi)) errs[k] = `Between ${lo} and ${hi}`;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const res = await api.put('/settings', {
        pharmacyName: form.pharmacyName, expiryAlertThresholds: th, defaultRotationMethod: form.defaultRotationMethod,
        slowMovingDays: Number(form.slowMovingDays), sessionTimeoutMinutes: Number(form.sessionTimeoutMinutes),
        maxFailedLogins: Number(form.maxFailedLogins), lockoutMinutes: Number(form.lockoutMinutes), adminAdjustmentsAutoApprove: form.adminAdjustmentsAutoApprove,
      });
      toast.success(res.data.message);
      reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setSaving(false); }
  };

  return (
    <div>
      <PageHeader icon={Cog} title="System Settings" description={editable ? 'Configure alert thresholds, inventory rotation and security policies. Changes are logged.' : 'Current system configuration (read-only for your role).'}
        actions={editable && <Button icon={Save} type="submit" form="settings-form" loading={saving}>Save settings</Button>} />
      {!editable && <div className="mb-4 flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600"><Lock size={16} />Only administrators can change settings.</div>}
      <form id="settings-form" onSubmit={save} noValidate>
        <fieldset disabled={!editable} className="grid gap-6 lg:grid-cols-2">
          <Card title="Pharmacy">
            <Input label="Pharmacy name" value={form.pharmacyName} onChange={set('pharmacyName')} />
            <p className="mt-3 text-xs text-slate-500">Last updated {dateTime(form.updatedAt)}</p>
          </Card>
          <Card title="Inventory rotation & alerts">
            <div className="space-y-4">
              <Select label="Default rotation method" value={form.defaultRotationMethod} onChange={set('defaultRotationMethod')}
                options={[{ value: 'FEFO', label: 'FEFO – First Expired, First Out (recommended)' }, { value: 'FIFO', label: 'FIFO – First In, First Out' }]} />
              <Input label="Expiry alert thresholds (days)" value={form.thresholds} onChange={set('thresholds')} error={errors.thresholds} hint="e.g. 90, 60, 30 — alerts escalate at each tier" />
              <Input label="Slow-moving after (days without release)" type="number" value={form.slowMovingDays} onChange={set('slowMovingDays')} error={errors.slowMovingDays} />
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.adminAdjustmentsAutoApprove} onChange={set('adminAdjustmentsAutoApprove')} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span>Apply administrators' own adjustments immediately<span className="block text-xs text-slate-500">When off, an admin's adjustment must be approved by a different admin. Staff requests always need approval.</span></span>
              </label>
            </div>
          </Card>
          <Card title="Security policy" className="lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="Inactivity timeout (minutes)" type="number" value={form.sessionTimeoutMinutes} onChange={set('sessionTimeoutMinutes')} error={errors.sessionTimeoutMinutes} hint="Allowed 5–60; recommended 10–15" />
              <Input label="Failed sign-ins before lockout" type="number" value={form.maxFailedLogins} onChange={set('maxFailedLogins')} error={errors.maxFailedLogins} />
              <Input label="Lockout duration (minutes)" type="number" value={form.lockoutMinutes} onChange={set('lockoutMinutes')} error={errors.lockoutMinutes} />
            </div>
          </Card>
        </fieldset>
      </form>
    </div>
  );
}
