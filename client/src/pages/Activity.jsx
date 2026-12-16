import { History, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { downloadFile, errorMessage } from '../api/client.js';
import { Button, Card, FilterBar, Input, PageHeader, Pagination, SearchInput, Select } from '../components/ui.jsx';
import ActivityTable from '../components/ActivityTable.jsx';

export default function Activity() {
  const { user } = useAuth();
  const [f, setF] = useFilters({ search: '', user: '', role: '', module: '', action: '', status: '', from: '', to: '', sort: 'newest', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/activity', f);
  const { data: users } = useFetch(user.role === 'admin' ? '/users' : null, { limit: 100 });
  const scope = { admin: 'You can view the complete activity history of every user.', staff: 'You can view your own activity history.', viewer: 'You can view inventory-related activity across the pharmacy and your own sign-in history.' }[user.role];

  const exportCsv = async () => {
    try { await downloadFile('/reports/user-activity', { ...Object.fromEntries(Object.entries(f).filter(([k, v]) => v && !['page', 'sort'].includes(k))), format: 'csv' }); } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div>
      <PageHeader icon={History} title="User Activity History" description={`Automatically recorded by the server for every user. ${scope} Click a row for full details.`}
        actions={<Button variant="secondary" icon={Download} onClick={exportCsv}>Export CSV</Button>} />
      <Card bodyClassName="p-0">
        <FilterBar>
          <SearchInput className="min-w-[220px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search description, user, action, IP…" />
          {users && <Select className="w-44" value={f.user} onChange={(e) => setF({ user: e.target.value })} placeholder="All users" aria-label="User" options={users.map((u) => ({ value: u._id, label: u.fullName }))} />}
          {user.role !== 'staff' && <Select className="w-32" value={f.role} onChange={(e) => setF({ role: e.target.value })} placeholder="All roles" aria-label="Role" options={[{ value: 'admin', label: 'Admin' }, { value: 'staff', label: 'Staff' }, { value: 'viewer', label: 'Viewer' }, { value: 'unknown', label: 'Unknown' }]} />}
          <Select className="w-40" value={f.module} onChange={(e) => setF({ module: e.target.value })} placeholder="All modules" aria-label="Module" options={meta?.modules || []} />
          <Select className="w-48" value={f.action} onChange={(e) => setF({ action: e.target.value })} placeholder="All activity types" aria-label="Activity type" options={meta?.actions || []} />
          <Select className="w-32" value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="Any result" aria-label="Result" options={[{ value: 'success', label: 'Success' }, { value: 'failure', label: 'Failure' }]} />
          <Input className="w-40" type="date" label="From" value={f.from} onChange={(e) => setF({ from: e.target.value })} />
          <Input className="w-40" type="date" label="To" value={f.to} onChange={(e) => setF({ to: e.target.value })} />
          <Select className="w-36" value={f.sort} onChange={(e) => setF({ sort: e.target.value })} aria-label="Sort" options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
        </FilterBar>
        <ActivityTable rows={data} loading={loading} error={error} onRetry={reload} />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
    </div>
  );
}
