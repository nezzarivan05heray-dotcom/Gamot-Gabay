import { Check, X } from 'lucide-react';

export const PASSWORD_RULES = [
  ['At least 10 characters', (v) => v.length >= 10],
  ['A lowercase letter', (v) => /[a-z]/.test(v)],
  ['An uppercase letter', (v) => /[A-Z]/.test(v)],
  ['A number', (v) => /[0-9]/.test(v)],
  ['A symbol (e.g. ! @ #)', (v) => /[^A-Za-z0-9]/.test(v)],
];
export const passwordOk = (v) => PASSWORD_RULES.every(([, t]) => t(v || ''));

export default function PasswordRules({ value = '' }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 px-3 py-2.5 text-xs" aria-label="Password requirements">
      {PASSWORD_RULES.map(([label, test]) => {
        const ok = test(value);
        return (
          <li key={label} className={`flex items-center gap-1.5 ${ok ? 'text-emerald-700' : 'text-slate-500'}`}>
            {ok ? <Check size={13} /> : <X size={13} />}{label}
          </li>
        );
      })}
    </ul>
  );
}
