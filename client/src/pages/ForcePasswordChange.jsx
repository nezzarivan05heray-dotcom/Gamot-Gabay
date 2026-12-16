import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Button, PasswordInput } from '../components/ui.jsx';
import { Logo } from '../components/Logo.jsx';
import PasswordRules from '../components/PasswordRules.jsx';

export default function ForcePasswordChange() {
  const { user, refreshUser, logout } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (form.newPassword !== form.confirmPassword) return setErrors({ confirmPassword: 'Passwords do not match' });
    setLoading(true);
    setErrors({});
    try {
      await api.put('/auth/password', form);
      toast.success('Password updated. Welcome to Gamot Gabay!');
      await refreshUser();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-5">
      <div className="card w-full max-w-md p-8">
        <Logo />
        <div className="mt-6 flex items-center gap-2 text-amber-700"><KeyRound size={18} /><span className="text-sm font-bold">Set your own password</span></div>
        <p className="mt-1 text-sm text-slate-600">Hi {user.fullName.split(' ')[0]}, your account uses a temporary password set by an administrator. Choose a new one to continue.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <PasswordInput label="Temporary password" required value={form.currentPassword} error={errors.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} autoComplete="current-password" />
          <PasswordInput label="New password" required value={form.newPassword} error={errors.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password" />
          <PasswordRules value={form.newPassword} />
          <PasswordInput label="Confirm new password" required value={form.confirmPassword} error={errors.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} autoComplete="new-password" />
          <div className="flex gap-2 pt-2">
            <Button variant="secondary" onClick={() => logout()}>Sign out</Button>
            <Button type="submit" className="flex-1" loading={loading}>Update password</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
