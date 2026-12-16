import { AlertOctagon, AlertTriangle, CheckCircle2, Clock, PackageX, XCircle, ArrowDownToLine, ArrowUpFromLine, ShoppingCart, SlidersHorizontal, Trash2, Hourglass } from 'lucide-react';
import { Badge } from './ui.jsx';
import { TXN_LABELS } from '../utils/format.js';

// Status always pairs color with an icon and a text label (never color alone).
export function StockBadge({ status }) {
  if (status === 'out_of_stock') return <Badge color="red" icon={PackageX}>Out of stock</Badge>;
  if (status === 'low_stock') return <Badge color="amber" icon={AlertTriangle}>Low stock</Badge>;
  return <Badge color="green" icon={CheckCircle2}>In stock</Badge>;
}

export function ExpiryBadge({ expiry, status }) {
  if (status === 'disposed') return <Badge color="gray" icon={Trash2}>Disposed</Badge>;
  if (status === 'depleted') return <Badge color="gray">Depleted</Badge>;
  if (!expiry) return null;
  if (expiry.status === 'expired') return <Badge color="red" icon={XCircle}>Expired</Badge>;
  if (expiry.status === 'near_expiry') {
    return <Badge color={expiry.tier <= 30 ? 'orange' : 'amber'} icon={Clock}>{expiry.days}d left</Badge>;
  }
  return <Badge color="green" icon={CheckCircle2}>{expiry.days}d left</Badge>;
}

const TXN = {
  STOCK_IN: ['green', ArrowDownToLine], STOCK_OUT: ['blue', ArrowUpFromLine], POS_SALE: ['violet', ShoppingCart],
  ADJUSTMENT_IN: ['brand', SlidersHorizontal], ADJUSTMENT_OUT: ['amber', SlidersHorizontal], DISPOSAL: ['red', Trash2],
};
export function TxnBadge({ type }) {
  const [color, Icon] = TXN[type] || ['gray', null];
  return <Badge color={color} icon={Icon}>{TXN_LABELS[type] || type}</Badge>;
}

export function AdjustmentStatus({ status }) {
  if (status === 'approved') return <Badge color="green" icon={CheckCircle2}>Approved</Badge>;
  if (status === 'rejected') return <Badge color="red" icon={XCircle}>Rejected</Badge>;
  return <Badge color="amber" icon={Hourglass}>Pending</Badge>;
}

export function RxBadge({ value }) {
  if (value === 'Rx-Controlled') return <Badge color="red" icon={AlertOctagon}>Rx · Controlled</Badge>;
  if (value === 'Rx') return <Badge color="violet">Rx</Badge>;
  return <Badge color="gray">OTC</Badge>;
}

export function RoleBadge({ role }) {
  const map = { admin: ['brand', 'Admin'], staff: ['blue', 'Staff'], viewer: ['gray', 'Viewer'], unknown: ['red', 'Unknown'] };
  const [c, l] = map[role] || ['gray', role];
  return <Badge color={c}>{l}</Badge>;
}

export const SEVERITY_STYLE = {
  critical: { color: 'red', Icon: AlertOctagon, ring: 'border-l-rose-500' },
  warning: { color: 'amber', Icon: AlertTriangle, ring: 'border-l-amber-500' },
  info: { color: 'blue', Icon: Clock, ring: 'border-l-sky-500' },
};
