import { useState } from 'react';
import { SlidersHorizontal, Plus, Check, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { Button, Card, DataTable, FilterBar, PageHeader, Pagination, Select, Tabs, Modal, Textarea, Badge } from '../components/ui.jsx';
import { AdjustmentStatus } from '../components/status.jsx';
import AdjustmentForm from '../components/AdjustmentForm.jsx';
import { num, dateTime } from '../utils/format.js';

export default function Adjustments() {
  const { user } = useAuth();
  const [f, setF] = useFilters({ status: 'pending', reason: '', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/adjustments', f);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(null); // { adj, action }
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const reviewer = can(user, 'adjustment:review');

  const doReview = async () => {
    if (review.action === 'reject' && notes.trim().length < 3) return toast.error('Please give a reason for rejecting');
    setBusy(true);
    try {
      const res = await api.patch(`/adjustments/${review.adj._id}/${review.action}`, { notes });
      toast.success(res.data.message);
      setReview(null); setNotes('');
      reload();
      window.dispatchEvent(new Event('gg:notifications'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'createdAt', label: 'Requested', render: (a) => <div className="text-xs"><div className="font-mono text-slate-500">{a.adjustmentCode}</div>{dateTime(a.createdAt)}</div> },
    { key: 'medicine', label: 'Medicine / lot', render: (a) => <div><div className="font-semibold">{a.medicine?.name} {a.medicine?.strength}</div><div className="text-xs text-slate-500">Lot {a.batch?.lotNumber}</div></div> },
    { key: 'change', label: 'Change', render: (a) => (
      <div><Badge color={a.isDisposal ? 'red' : a.direction === 'decrease' ? 'amber' : 'brand'}>{a.isDisposal ? 'Disposal' : a.direction === 'decrease' ? 'Decrease' : 'Increase'}</Badge>
        <div className="tnum mt-1 text-sm font-bold">{a.direction === 'decrease' ? '−' : '+'}{num(a.quantity)} {a.medicine?.baseUnit}s</div></div>
    ) },
    { key: 'qty', label: 'Before → After', align: 'right', render: (a) => `${num(a.quantityBefore)} → ${num(a.quantityAfter)}` },
    { key: 'reason', label: 'Reason', render: (a) => <div className="max-w-xs"><div className="font-medium">{a.reason}</div>{a.explanation && <div className="text-xs text-slate-500">{a.explanation}</div>}</div> },
    { key: 'requestedBy', label: 'Requested by', render: (a) => a.requestedBy?.fullName },
    { key: 'status', label: 'Status', render: (a) => (
      <div><AdjustmentStatus status={a.status} />{a.reviewedBy && <div className="mt-1 text-[11px] text-slate-500">by {a.reviewedBy.fullName}{a.reviewNotes ? ` · “${a.reviewNotes}”` : ''}</div>}</div>
    ) },
    ...(reviewer ? [{ key: 'act', label: '', render: (a) => a.status === 'pending' && (
      String(a.requestedBy?._id) === String(user._id)
        ? <span className="text-[11px] text-slate-400">Awaiting another admin</span>
        : <div className="flex gap-1">
            <Button size="sm" variant="success" icon={Check} onClick={() => setReview({ adj: a, action: 'approve' })}>Approve</Button>
            <Button size="sm" variant="secondary" icon={X} onClick={() => setReview({ adj: a, action: 'reject' })}>Reject</Button>
          </div>
    ) }] : []),
  ];

  return (
    <div>
      <PageHeader icon={SlidersHorizontal} title="Inventory Adjustments & Disposal"
        description="Controlled corrections for damaged, expired, lost or miscounted stock. Every adjustment needs a reason; staff requests require administrator approval, and nobody can approve their own request."
        actions={can(user, 'adjustment:request') && <Button icon={Plus} onClick={() => setOpen(true)}>New adjustment</Button>} />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-4">
          <Tabs value={f.status} onChange={(v) => setF({ status: v })} tabs={[
            { value: 'pending', label: 'Pending approval', count: meta?.pendingCount }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: '', label: 'All' },
          ]} />
        </div>
        <FilterBar>
          <Select className="w-48" value={f.reason} onChange={(e) => setF({ reason: e.target.value })} placeholder="All reasons" aria-label="Reason" options={['Damaged', 'Expired', 'Counting Error', 'Lost or Missing', 'Other']} />
        </FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
      <AdjustmentForm open={open} onClose={() => setOpen(false)} onSaved={reload} />
      <Modal open={Boolean(review)} onClose={() => setReview(null)} size="sm" title={review?.action === 'approve' ? 'Approve adjustment' : 'Reject adjustment'}
        description={review && `${review.adj.adjustmentCode} · ${review.adj.medicine?.name} lot ${review.adj.batch?.lotNumber}: ${review.adj.direction} ${num(review.adj.quantity)} (${review.adj.reason})`}
        footer={<><Button variant="secondary" onClick={() => setReview(null)}>Cancel</Button><Button variant={review?.action === 'approve' ? 'success' : 'danger'} loading={busy} onClick={doReview}>{review?.action === 'approve' ? 'Approve & apply' : 'Reject'}</Button></>}>
        <Textarea label={review?.action === 'approve' ? 'Notes (optional)' : 'Reason for rejection'} required={review?.action === 'reject'} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {review?.action === 'approve' && <p className="mt-3 text-xs text-slate-500">Stock will change immediately and an audit record will be created.</p>}
      </Modal>
    </div>
  );
}
