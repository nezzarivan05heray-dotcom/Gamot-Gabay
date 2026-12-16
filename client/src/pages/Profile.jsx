import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserCircle, Save, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { Button, Card, Input, KeyValue, PageHeader, Pagination, PasswordInput, Tabs } from '../components/ui.jsx';
import { RoleBadge } from '../components/status.jsx';
import ActivityTable from '../components/ActivityTable.jsx';
import PasswordRules from '../components/PasswordRules.jsx';
import { dateTime } from '../utils/format.js';

export default function Profile() {
  const { user, refreshUser } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'password' ? 'password' : 'activity');
  const [name, setName] = useState(user.fullName);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [af, setAf] = useFilters({ page: 1 });
  const act = useFetch(`/activity/user/${user._id}`, af);

  const saveName = async () => {
    setBusy(true);
    try { const res = await api.put('/auth/profile', { fullName: name }); toast.success(res.data.message); await refreshUser(); act.reload(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const changePw = async (e) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirmPassword) return setErrors({ confirmPassword: 'Passwords do not match' });
    setBusy(true); setErrors({});
    try { const res = await api.put('/auth/password', pw); toast.success(res.data.message); setPw({ currentPassword: '', newPassword: '', confirmPassword: '' }); act.reload(); } catch (err) { setErrors(fieldErrors(err)); toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader icon={UserCircle} title="My Profile" description="Your account details, password and personal activity history." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Account" className="lg:col-span-2" actions={<Button icon={Save} onClick={saveName} loading={busy} disabled={name.trim() === user.fullName || name.trim().length < 2}>Save</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Username" value={user.username} disabled hint="Ask an administrator to change" />
            <Input label="Email" value={user.email} disabled hint="Ask an administrator to change" />
            <div><div className="label">Role</div><RoleBadge role={user.role} /><div className="mt-1 text-xs text-slate-500">{user.roleLabel}</div></div>
          </div>
        </Card>
        <Card title="Security">
          <KeyValue items={[['Last sign-in', dateTime(user.lastLoginAt)], ['Password changed', dateTime(user.passwordChangedAt)], ['Account created', dateTime(user.createdAt)]]} />
        </Card>
      </div>
      <div className="mt-6"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'activity', label: 'My activity history' }, { value: 'password', label: 'Change password' }]} /></div>
      {tab === 'activity' ? (
        <Card className="mt-4" bodyClassName="p-0">
          <ActivityTable rows={act.data} loading={act.loading} error={act.error} onRetry={act.reload} showUser={false} />
          <Pagination meta={act.meta} onPage={(page) => setAf({ page })} />
        </Card>
      ) : (
        <Card className="mt-4 max-w-lg" title={<span className="flex items-center gap-2"><KeyRound size={16} />Change password</span>} subtitle="Other signed-in sessions will be signed out.">
          <form onSubmit={changePw} className="space-y-4" noValidate>
            <PasswordInput label="Current password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} error={errors.currentPassword} autoComplete="current-password" required />
            <PasswordInput label="New password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} error={errors.newPassword} autoComplete="new-password" required />
            <PasswordRules value={pw.newPassword} />
            <PasswordInput label="Confirm new password" value={pw.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} error={errors.confirmPassword} autoComplete="new-password" required />
            <Button type="submit" loading={busy}>Update password</Button>
          </form>
        </Card>
      )}
    </div>
  );
}
