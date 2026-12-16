import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, Search, X, Eye, EyeOff, ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';

export const cx = (...c) => c.filter(Boolean).join(' ');

// ---------------- Buttons ----------------
const VARIANTS = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-900/10',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  warning: 'bg-amber-500 text-white hover:bg-amber-600',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
};
export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, children, className, ...props }) {
  const sizes = { sm: 'px-2.5 py-1.5 text-xs gap-1.5', md: 'px-3.5 py-2 text-sm gap-2', lg: 'px-5 py-2.5 text-sm gap-2' };
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      className={cx('inline-flex items-center justify-center rounded-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-60', VARIANTS[variant], sizes[size], className)}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : Icon && <Icon size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}

// ---------------- Form fields ----------------
export function Field({ label, error, hint, required, children, className }) {
  const id = useId();
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="label">{label}{required && <span className="text-rose-500"> *</span>}</label>}
      {typeof children === 'function' ? children(id) : children}
      {error ? <p className="mt-1 text-xs font-medium text-rose-600">{error}</p> : hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Input({ label, error, hint, required, className, ...props }) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id) => <input id={id} {...props} required={required} aria-invalid={Boolean(error)} className={cx('input', error && 'input-error')} />}
    </Field>
  );
}

export function PasswordInput({ label, error, hint, required, className, ...props }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id) => (
        <div className="relative">
          <input id={id} {...props} type={show ? 'text' : 'password'} required={required} aria-invalid={Boolean(error)} className={cx('input pr-10', error && 'input-error')} />
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-700" aria-label={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      )}
    </Field>
  );
}

export function Select({ label, error, hint, required, options = [], placeholder, className, ...props }) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id) => (
        <select id={id} {...props} required={required} aria-invalid={Boolean(error)} className={cx('input pr-8', error && 'input-error')}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => {
            const opt = typeof o === 'string' ? { value: o, label: o } : o;
            return <option key={opt.value} value={opt.value} disabled={opt.disabled}>{opt.label}</option>;
          })}
        </select>
      )}
    </Field>
  );
}

export function Textarea({ label, error, hint, required, className, ...props }) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id) => <textarea id={id} rows={3} {...props} required={required} className={cx('input', error && 'input-error')} />}
    </Field>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }) {
  const [local, setLocal] = useState(value || '');
  useEffect(() => setLocal(value || ''), [value]);
  useEffect(() => {
    const t = setTimeout(() => { if (local !== (value || '')) onChange(local); }, 350);
    return () => clearTimeout(t);
  }, [local]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cx('relative', className)}>
      <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
      <input value={local} onChange={(e) => setLocal(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="input pl-9" />
    </div>
  );
}

// ---------------- Display ----------------
const BADGE = {
  gray: 'bg-slate-100 text-slate-700 ring-slate-200',
  brand: 'bg-brand-50 text-brand-800 ring-brand-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  orange: 'bg-orange-50 text-orange-800 ring-orange-200',
  red: 'bg-rose-50 text-rose-800 ring-rose-200',
  blue: 'bg-sky-50 text-sky-800 ring-sky-200',
  violet: 'bg-violet-50 text-violet-800 ring-violet-200',
};
export function Badge({ color = 'gray', icon: Icon, children, className }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset', BADGE[color], className)}>
      {Icon && <Icon size={12} aria-hidden />}{children}
    </span>
  );
}

export function Card({ title, subtitle, actions, children, className, bodyClassName }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-[10rem] flex-1">
            {title && <h2 className="text-[15px] font-bold text-slate-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, icon: Icon, actions, breadcrumb }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-start gap-3">
        {Icon && <div className="mt-0.5 hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-600/10 text-brand-700 sm:flex"><Icon size={22} /></div>}
        <div>
          {breadcrumb && <div className="mb-1 text-xs font-medium text-slate-500">{breadcrumb}</div>}
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p>}
        </div>
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading…', className }) {
  return (
    <div className={cx('flex items-center justify-center gap-2 py-12 text-sm text-slate-500', className)} role="status">
      <Loader2 size={18} className="animate-spin text-brand-600" /> {label}
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title = 'Nothing here yet', message, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Icon size={22} /></div>
      <p className="font-semibold text-slate-800">{title}</p>
      {message && <p className="mt-1 max-w-sm text-sm text-slate-500">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <AlertTriangle className="mb-2 text-rose-500" />
      <p className="text-sm font-semibold text-slate-800">Could not load data</p>
      <p className="mt-1 text-sm text-slate-500">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

// ---------------- Overlays ----------------
export function Modal({ open, onClose, title, description, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[2px] sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('card my-8 w-full', widths[size])}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', variant = 'danger', loading, children }) {
  return (
    <Modal
      open={open} onClose={onClose} title={title} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={variant} onClick={onConfirm} loading={loading}>{confirmLabel}</Button></>}
    >
      <div className="flex gap-3">
        <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', variant === 'danger' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600')}><AlertTriangle size={20} /></div>
        <div className="text-sm text-slate-600">{message}{children}</div>
      </div>
    </Modal>
  );
}

// ---------------- Table ----------------
/**
 * columns: [{ key, label, render?(row), sortable?, align?, className? }]
 * sort: '-field' | 'field'
 */
export function DataTable({ columns, rows, loading, error, onRetry, sort, onSort, onRowClick, empty, rowKey = (r) => r._id, dense }) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="table-head border-b border-slate-200">
            {columns.map((c) => {
              const active = sort && (sort === c.key || sort === `-${c.key}`);
              const desc = sort?.startsWith('-');
              const Icon = active ? (desc ? ArrowDown : ArrowUp) : ArrowUpDown;
              return (
                <th key={c.key} scope="col" className={cx('px-4 py-3 whitespace-nowrap', c.align === 'right' && 'text-right', c.className)} aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined}>
                  {c.sortable && onSort ? (
                    <button type="button" onClick={() => onSort(active && !desc ? `-${c.key}` : c.key)} className={cx('inline-flex items-center gap-1 uppercase hover:text-slate-800', active && 'text-brand-700')}>
                      {c.label}<Icon size={12} />
                    </button>
                  ) : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {loading && !rows?.length ? (
            <tr><td colSpan={columns.length}><Spinner /></td></tr>
          ) : !rows?.length ? (
            <tr><td colSpan={columns.length}>{empty || <EmptyState title="No records found" message="Try adjusting your search or filters." />}</td></tr>
          ) : rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx('transition-colors', onRowClick && 'cursor-pointer hover:bg-brand-50/40', loading && 'opacity-60')}>
              {columns.map((c) => (
                <td key={c.key} className={cx('px-4 align-middle text-slate-700', dense ? 'py-2' : 'py-3', c.align === 'right' && 'tnum text-right', c.className)}>
                  {c.render ? c.render(r) : r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.total === 0) return null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.total, meta.page * meta.limit);
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
      <span className="tnum">Showing <b className="text-slate-800">{from}–{to}</b> of <b className="text-slate-800">{meta.total}</b></span>
      <div className="flex items-center gap-1">
        <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page">Prev</Button>
        <span className="tnum px-2 text-xs">Page {meta.page} of {Math.max(1, meta.pages)}</span>
        <Button variant="secondary" size="sm" disabled={meta.page >= meta.pages} onClick={() => onPage(meta.page + 1)} aria-label="Next page">Next <ChevronRight size={14} /></Button>
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="no-print flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} type="button" onClick={() => onChange(t.value)}
          className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition', value === t.value ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900')}>
          {t.label}{t.count !== undefined && <span className={cx('tnum rounded-full px-1.5 text-[11px]', value === t.value ? 'bg-brand-100 text-brand-800' : 'bg-slate-200 text-slate-600')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function KeyValue({ items, cols = 2 }) {
  return (
    <dl className={cx('grid gap-x-6 gap-y-4', cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k}>
          <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{k}</dt>
          <dd className="mt-0.5 text-sm font-medium text-slate-900">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FilterBar({ children }) {
  return <div className="no-print flex flex-wrap items-end gap-3 border-b border-slate-100 px-4 py-3">{children}</div>;
}
