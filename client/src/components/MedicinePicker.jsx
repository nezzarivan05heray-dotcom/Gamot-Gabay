import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Field } from './ui.jsx';
import { num } from '../utils/format.js';

/** Searchable medicine selector (filter box + native select for accessibility). */
export default function MedicinePicker({ medicines, value, onChange, error, label = 'Medicine', required = true, showStock = true }) {
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? medicines.filter((m) => `${m.name} ${m.genericName} ${m.brandName} ${m.medicineCode} ${m.barcode || ''}`.toLowerCase().includes(s)) : medicines;
    const selected = medicines.find((m) => m._id === value);
    return selected && !list.includes(selected) ? [selected, ...list] : list;
  }, [q, medicines, value]);
  return (
    <Field label={label} required={required} error={error}>
      {(id) => (
        <div className="space-y-2">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type to filter by name, code or barcode…" className="input pl-9" aria-label="Filter medicines" />
          </div>
          <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`input ${error ? 'input-error' : ''}`} required={required}>
            <option value="">{filtered.length ? `Select a medicine (${filtered.length})` : 'No match'}</option>
            {filtered.map((m) => (
              <option key={m._id} value={m._id}>
                {m.name} {m.strength} · {m.dosageForm}{showStock ? ` — ${num(m.availableQuantity)} ${m.baseUnit}s available` : ''}
              </option>
            ))}
          </select>
        </div>
      )}
    </Field>
  );
}
