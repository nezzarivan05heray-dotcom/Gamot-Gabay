const nf = new Intl.NumberFormat('en-PH');
const pf = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 });

export const num = (n) => (n === null || n === undefined || Number.isNaN(Number(n)) ? '—' : nf.format(n));
export const peso = (n) => pf.format(Number(n) || 0);
export const date = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
export const dateTime = (d) => (d ? new Date(d).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
export const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const today = () => new Date().toISOString().slice(0, 10);

export function timeAgo(d) {
  if (!d) return '—';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return date(d);
}

export const plural = (n, word) => `${num(n)} ${word}${Number(n) === 1 ? '' : 's'}`;
export const unitLabel = (u, n = 2) => (n === 1 ? u : `${u}s`);

/** "5 boxes, 3 strips" style breakdown from base units and a conversion table. */
export function breakdown(qty, conversions = [], baseUnit = 'unit') {
  if (!qty) return `0 ${baseUnit}s`;
  let rest = qty;
  const parts = [];
  for (const c of [...conversions].sort((a, b) => b.factor - a.factor)) {
    const n = Math.floor(rest / c.factor);
    if (n > 0) {
      parts.push(`${num(n)} ${unitLabel(c.unit, n)}`);
      rest -= n * c.factor;
    }
  }
  return parts.join(', ');
}

export const ROLE_LABELS = { admin: 'Admin / Head Pharmacist', staff: 'Inventory Staff', viewer: 'Viewer / Auditor', unknown: 'Unknown' };
export const TXN_LABELS = {
  STOCK_IN: 'Stock-In', STOCK_OUT: 'Stock-Out', POS_SALE: 'POS Sale', ADJUSTMENT_IN: 'Adjustment +', ADJUSTMENT_OUT: 'Adjustment −', DISPOSAL: 'Disposal',
};
