import { useState } from 'react';
import { AlertCircle, CalendarClock, Info, Layers, Lock, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext.jsx';
import { errorMessage } from '../api/client.js';
import { Button, Input, PasswordInput } from '../components/ui.jsx';
import { Logo, LogoMark } from '../components/Logo.jsx';

const FEATURES = [
  { icon: Layers, title: 'Batch-level tracking', text: 'Every lot, expiry and quantity, with FEFO / FIFO release.' },
  { icon: CalendarClock, title: 'Expiry protection', text: 'Expired stock is blocked from dispensing automatically.' },
  { icon: ShieldCheck, title: 'Full accountability', text: 'Tamper-proof audit trail and user activity history.' },
];

export default function Login() {
  const { login, notice } = useAuth();
  const remembered = localStorage.getItem('gg_remember') || '';
  const [form, setForm] = useState({ identifier: remembered, password: '', remember: Boolean(remembered) });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.identifier.trim()) errs.identifier = 'Enter your email or username';
    if (!form.password) errs.password = 'Enter your password';
    setErrors(errs);
    setServerError('');
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      const res = await login(form.identifier.trim(), form.password, form.remember);
      toast.success(res.message);
    } catch (err) {
      setServerError(errorMessage(err));
      setForm((f) => ({ ...f, password: '' }));
    } finally {
      setLoading(false);
    }
  };

  const locked = /locked/i.test(serverError);

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-brand-950 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-brand-600/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-amber-400/15 blur-3xl" />
        <svg className="pointer-events-none absolute right-10 bottom-10 opacity-[0.07]" width="420" height="420" viewBox="0 0 100 100" aria-hidden>
          {Array.from({ length: 6 }).map((_, i) => <rect key={i} x={10 + (i % 3) * 28} y={15 + Math.floor(i / 3) * 40} width="22" height="34" rx="11" fill="white" transform={`rotate(${i * 12 - 30} ${21 + (i % 3) * 28} ${32 + Math.floor(i / 3) * 40})`} />)}
        </svg>
        <Logo light subtitle="Pharmacy Inventory Management" />
        <div className="relative mt-auto mb-auto max-w-lg">
          <p className="mb-3 text-xs font-bold tracking-[0.2em] text-amber-300 uppercase">Ang gabay ng bawat gamot</p>
          <h1 className="text-4xl leading-tight font-extrabold tracking-tight">The right medicine, the right batch, every time.</h1>
          <p className="mt-4 text-brand-100/75">Monitor stock, prevent expired medicine from reaching patients, and keep every movement accountable.</p>
          <ul className="mt-10 space-y-5">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-200"><f.icon size={20} /></span>
                <span><span className="block font-semibold">{f.title}</span><span className="text-sm text-brand-100/70">{f.text}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-200/50">Authorized pharmacy personnel only. All activity is recorded.</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center lg:hidden"><LogoMark size={52} /></div>
          <h2 className="text-2xl font-extrabold tracking-tight text-ink">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use the account issued by your head pharmacist.</p>

          {notice && !serverError && (
            <div className="mt-6 flex gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 text-sm text-sky-800" role="status"><Info size={18} className="shrink-0" />{notice}</div>
          )}
          {serverError && (
            <div className={`mt-6 flex gap-2 rounded-xl border px-3.5 py-3 text-sm ${locked ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-800'}`} role="alert">
              {locked ? <Lock size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}{serverError}
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <Input label="Email or username" autoComplete="username" autoFocus={!remembered} value={form.identifier} error={errors.identifier}
              onChange={(e) => setForm({ ...form, identifier: e.target.value })} placeholder="e.g. jdelacruz" />
            <PasswordInput label="Password" autoComplete="current-password" autoFocus={Boolean(remembered)} value={form.password} error={errors.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••••" />
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={form.remember} onChange={(e) => setForm({ ...form, remember: e.target.checked })} className="h-4 w-4 rounded border-slate-300 accent-brand-600" />
              Remember my username on this device
            </label>
            <Button type="submit" size="lg" className="w-full" loading={loading}>Sign in</Button>
          </form>

          <div className="mt-6 rounded-xl bg-slate-100/80 px-4 py-3 text-xs text-slate-600">
            <b className="text-slate-700">No account?</b> Self-registration is disabled. Ask your Admin / Head Pharmacist to create one for you.
            Accounts lock for 15 minutes after 5 failed attempts, and sessions end after 15 minutes of inactivity.
          </div>
          {import.meta.env.DEV && (
            <details className="mt-4 text-xs text-slate-500">
              <summary className="cursor-pointer font-semibold">Demo accounts (development seed data)</summary>
              <table className="mt-2 w-full">
                <tbody>
                  {[['admin', 'Admin@2026!', 'Admin'], ['jdelacruz', 'Staff@2026!', 'Staff'], ['auditor', 'Viewer@2026!', 'Viewer']].map(([u, p, r]) => (
                    <tr key={u} className="cursor-pointer hover:text-brand-700" onClick={() => setForm({ ...form, identifier: u, password: p })}>
                      <td className="py-0.5 font-mono">{u}</td><td className="font-mono">{p}</td><td>{r}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </div>
      </section>
    </div>
  );
}
