import { Link, useNavigate } from 'react-router-dom';
import { Users as UsersIcon, UserPlus, Lock } from 'lucide-react';
import { useFetch, useFilters } from '../utils/useFetch.js';
import { Button, Card, DataTable, FilterBar, PageHeader, Pagination, SearchInput, Select, Badge } from '../components/ui.jsx';
import { RoleBadge } from '../components/status.jsx';
import { dateTime, timeAgo } from '../utils/format.js';

export default function Users() {
  const navigate = useNavigate();
  const [f, setF] = useFilters({ search: '', role: '', status: '', sort: 'fullName', page: 1 });
  const { data, meta, loading, error, reload } = useFetch('/users', f);
  const columns = [
    { key: 'fullName', label: 'Name', sortable: true, render: (u) => <div><div className="font-semibold text-slate-900">{u.fullName}</div><div className="text-xs text-slate-500">@{u.username} · {u.email}</div></div> },
    { key: 'role', label: 'Role', sortable: true, render: (u) => <div><RoleBadge role={u.role} /><div className="mt-0.5 text-[11px] text-slate-500">{u.roleLabel}</div></div> },
    { key: 'status', label: 'Status', render: (u) => (
      <div className="flex flex-wrap gap-1">
        {u.isActive ? <Badge color="green">Active</Badge> : <Badge color="gray">Inactive</Badge>}
        {u.isLocked && <Badge color="red" icon={Lock}>Locked</Badge>}
        {u.mustChangePassword && <Badge color="amber">Temp. password</Badge>}
      </div>
    ) },
    { key: 'lastLoginAt', label: 'Last sign-in', sortable: true, render: (u) => <span title={dateTime(u.lastLoginAt)}>{u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'Never'}</span> },
    { key: 'createdAt', label: 'Created', sortable: true, render: (u) => <div className="text-xs">{dateTime(u.createdAt)}<div className="text-slate-500">by {u.createdBy?.fullName || 'system'}</div></div> },
  ];
  return (
    <div>
      <PageHeader icon={UsersIcon} title="User Management" description="Only administrators can create accounts, assign roles, activate/deactivate users and reset passwords."
        actions={<Link to="/users/register"><Button icon={UserPlus}>Register account</Button></Link>} />
      <Card bodyClassName="p-0">
        <FilterBar>
          <SearchInput className="min-w-[240px] flex-1" value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name, username, email…" />
          <Select className="w-40" value={f.role} onChange={(e) => setF({ role: e.target.value })} placeholder="All roles" aria-label="Role" options={[{ value: 'admin', label: 'Admin' }, { value: 'staff', label: 'Staff' }, { value: 'viewer', label: 'Viewer' }]} />
          <Select className="w-36" value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="Any status" aria-label="Status" options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'locked', label: 'Locked' }]} />
        </FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} sort={f.sort} onSort={(sort) => setF({ sort })} onRowClick={(u) => navigate(`/users/${u._id}`)} />
        <Pagination meta={meta} onPage={(page) => setF({ page })} />
      </Card>
    </div>
  );
}
