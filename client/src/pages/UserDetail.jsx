import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { UserCog, Save, KeyRound, Power, Unlock } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { Button, Card, ConfirmDialog, ErrorState, Input, KeyValue, Modal, PageHeader, Pagination, PasswordInput, Select, Spinner, Badge } from '../components/ui.jsx';
import { RoleBadge } from '../components/status.jsx';
import ActivityTable from '../components/ActivityTable.jsx';
import PasswordRules, { passwordOk } from '../components/PasswordRules.jsx';
import { dateTime, num } from '../utils/format.js';

export default function UserDetail() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const { data: u, error, reload } = useFetch(`/users/${id}`);
  const [af, setAf] = useFilters({ page: 1 });
  const act = useFetch(`/activity/user/${id}`, af);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [pw, setPw] = useState(null);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!u) return <Spinner />;
  const self = String(u._id) === String(me._id);
  const f = form || { fullName: u.fullName, email: u.email, username: u.username, role: u.role };
  const set = (k) => (e) => setForm({ ...f, [k]: e.target.value });

  const save = async () => {
    setBusy(true);
    try {
      const changes = Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== u[k]));
      if (!Object.keys(changes).length) { toast('No changes to save'); return; }
      const res = await api.put(`/users/${u._id}`, changes);
      toast.success(res.data.message); setForm(null); setErrors({}); reload(); act.reload();
    } catch (err) { setErrors(fieldErrors(err)); toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const run = async (fn) => {
    setBusy(true);
    try { const res = await fn(); toast.success(res.data.message); setConfirm(null); setPw(null); reload(); act.reload(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader icon={UserCog} breadcrumb={<Link to="/users" className="hover:underline">User Management</Link>} title={u.fullName} description={`@${u.username} · ${u.roleLabel}`}
        actions={<>
          {u.isLocked && <Button variant="secondary" icon={Unlock} onClick={() => run(() => api.post(`/users/${u._id}/unlock`))}>Unlock</Button>}
          <Button variant="secondary" icon={KeyRound} onClick={() => setPw({ newPassword: '', confirmPassword: '' })}>Reset password</Button>
          {!self && <Button variant={u.isActive ? 'danger' : 'success'} icon={Power} onClick={() => setConfirm(u.isActive ? 'deactivate' : 'activate')}>{u.isActive ? 'Deactivate' : 'Activate'}</Button>}
        </>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Edit user information" className="lg:col-span-2" actions={<Button icon={Save} onClick={save} loading={busy} disabled={!form}>Save changes</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" value={f.fullName} onChange={set('fullName')} error={errors.fullName} />
            <Input label="Email" value={f.email} onChange={set('email')} error={errors.email} />
            <Input label="Username" value={f.username} onChange={set('username')} error={errors.username} />
            <Select label="Role" value={f.role} onChange={set('role')} disabled={self} hint={self ? 'You cannot change your own role' : 'Changing a role signs the user out of all sessions'}
              options={[{ value: 'admin', label: 'Admin / Head Pharmacist' }, { value: 'staff', label: 'Inventory Staff / Clerk' }, { value: 'viewer', label: 'Viewer / Auditor' }]} />
          </div>
        </Card>
        <Card title="Account">
          <KeyValue items={[
            ['Role', <RoleBadge key="r" role={u.role} />], ['Status', <span key="s" className="flex gap-1">{u.isActive ? <Badge color="green">Active</Badge> : <Badge>Inactive</Badge>}{u.isLocked && <Badge color="red">Locked</Badge>}</span>],
            ['Failed attempts', num(u.failedLoginAttempts)], ['Last sign-in', dateTime(u.lastLoginAt)], ['Created', dateTime(u.createdAt)], ['Created by', u.createdBy?.fullName || 'System bootstrap'],
            ['Last updated', dateTime(u.updatedAt)], ['Activities recorded', num(u.activityCount)],
          ]} />
        </Card>
      </div>
      <Card className="mt-6" title="Activity history" subtitle={`Complete history for @${u.username}`} bodyClassName="p-0">
        <ActivityTable rows={act.data} loading={act.loading} error={act.error} onRetry={act.reload} showUser={false} />
        <Pagination meta={act.meta} onPage={(page) => setAf({ page })} />
      </Card>
      <ConfirmDialog open={Boolean(confirm)} onClose={() => setConfirm(null)} loading={busy} variant={confirm === 'deactivate' ? 'danger' : 'warning'}
        title={confirm === 'deactivate' ? 'Deactivate account?' : 'Activate account?'} confirmLabel={confirm === 'deactivate' ? 'Deactivate' : 'Activate'}
        message={confirm === 'deactivate' ? `${u.fullName} will be signed out immediately and will not be able to sign in.` : `${u.fullName} will be able to sign in again.`}
        onConfirm={() => run(() => api.patch(`/users/${u._id}/status`, { isActive: confirm !== 'deactivate' }))} />
      <Modal open={Boolean(pw)} onClose={() => setPw(null)} size="sm" title={`Reset password for @${u.username}`} description="The user must change it at next sign-in. All their sessions end."
        footer={<><Button variant="secondary" onClick={() => setPw(null)}>Cancel</Button><Button loading={busy} disabled={!pw || !passwordOk(pw.newPassword) || pw.newPassword !== pw.confirmPassword} onClick={() => run(() => api.post(`/users/${u._id}/reset-password`, pw))}>Reset password</Button></>}>
        {pw && <div className="space-y-3">
          <PasswordInput label="New temporary password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} autoComplete="new-password" />
          <PasswordRules value={pw.newPassword} />
          <PasswordInput label="Confirm password" value={pw.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} error={pw.confirmPassword && pw.confirmPassword !== pw.newPassword ? 'Passwords do not match' : ''} autoComplete="new-password" />
        </div>}
      </Modal>
    </div>
  );
}
