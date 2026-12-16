import { Link } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw, Mail, MailOpen, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { Button, Card, PageHeader, Pagination, Select, Tabs, Spinner, EmptyState, Badge, cx } from '../components/ui.jsx';
import { SEVERITY_STYLE } from '../components/status.jsx';
import { timeAgo, dateTime } from '../utils/format.js';

const TYPES = [
  ['LOW_STOCK', 'Low stock'], ['OUT_OF_STOCK', 'Out of stock'], ['NEAR_EXPIRY', 'Near expiry'], ['EXPIRED', 'Expired'],
  ['SLOW_MOVING', 'Slow-moving'], ['PENDING_ADJUSTMENT', 'Pending approval'], ['ADMIN_ACTIVITY', 'Admin activity'],
];

export default function Notifications() {
  const { user } = useAuth();
  const [f, setF] = useFilters({ status: 'all', type: '', resolved: 'false', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/notifications', f);
  const notify = () => window.dispatchEvent(new Event('gg:notifications'));

  const toggle = async (n) => {
    try { await api.patch(`/notifications/${n._id}/${n.isRead ? 'unread' : 'read'}`); reload(); notify(); } catch (err) { toast.error(errorMessage(err)); }
  };
  const readAll = async () => {
    try { const r = await api.patch('/notifications/read-all'); toast.success(r.data.message); reload(); notify(); } catch (err) { toast.error(errorMessage(err)); }
  };
  const refresh = async () => {
    try { const r = await api.post('/notifications/refresh'); toast.success(`Alerts refreshed: ${r.data.data.created} new, ${r.data.data.resolved} resolved`); reload(); notify(); } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div>
      <PageHeader icon={Bell} title="Notification Center" description="Alerts are generated automatically from live inventory data and resolve themselves when the condition clears."
        actions={<>
          {can(user, 'alerts:refresh') && <Button variant="secondary" icon={RefreshCw} onClick={refresh}>Re-check alerts</Button>}
          <Button icon={CheckCheck} onClick={readAll} disabled={!meta?.unread}>Mark all as read</Button>
        </>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={f.status} onChange={(v) => setF({ status: v })} tabs={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: meta?.unread }, { value: 'read', label: 'Read' }]} />
        <Select className="w-48" value={f.type} onChange={(e) => setF({ type: e.target.value })} placeholder="All alert types" aria-label="Type" options={TYPES.map(([value, label]) => ({ value, label }))} />
        <Select className="w-40" value={f.resolved} onChange={(e) => setF({ resolved: e.target.value })} aria-label="Resolved" options={[{ value: 'false', label: 'Active alerts' }, { value: 'true', label: 'Resolved' }, { value: 'all', label: 'Active + resolved' }]} />
      </div>
      <Card bodyClassName="p-0">
        {loading && !data ? <Spinner /> : error ? <p className="p-6 text-sm text-rose-600">{error}</p> : !data?.length ? <EmptyState icon={Bell} title="You're all caught up" message="No notifications match these filters." /> : (
          <ul className="divide-y divide-slate-100">
            {data.map((n) => {
              const s = SEVERITY_STYLE[n.severity] || SEVERITY_STYLE.info;
              return (
                <li key={n._id} className={cx('flex gap-4 border-l-4 px-5 py-4', s.ring, !n.isRead && !n.isResolved ? 'bg-brand-50/30' : '')}>
                  <s.Icon size={20} className={cx('mt-0.5 shrink-0', n.severity === 'critical' ? 'text-rose-600' : n.severity === 'warning' ? 'text-amber-600' : 'text-sky-600')} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cx('text-sm', n.isRead ? 'font-medium text-slate-700' : 'font-bold text-slate-900')}>{n.title}</span>
                      <Badge color={s.color}>{n.severity}</Badge>
                      {n.isResolved && <Badge color="green">Resolved</Badge>}
                      {!n.isRead && !n.isResolved && <span className="h-2 w-2 rounded-full bg-brand-500" aria-label="Unread" />}
                    </div>
                    <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                    <div className="mt-1 text-xs text-slate-400" title={dateTime(n.createdAt)}>{timeAgo(n.createdAt)}{n.resolvedAt ? ` · resolved ${timeAgo(n.resolvedAt)}` : ''}</div>
                  </div>
                  <div className="flex shrink-0 items-start gap-1">
                    {n.link && <Link to={n.link}><Button variant="ghost" size="sm" icon={ExternalLink}>Open</Button></Link>}
                    <Button variant="ghost" size="sm" icon={n.isRead ? Mail : MailOpen} onClick={() => toggle(n)}>{n.isRead ? 'Unread' : 'Read'}</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
    </div>
  );
}
