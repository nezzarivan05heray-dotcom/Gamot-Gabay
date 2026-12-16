import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Truck, Pencil } from 'lucide-react';
import { useFetch } from '../utils/useFetch.js';
import { useAuth } from '../context/AuthContext.jsx';
import { can } from '../utils/permissions.js';
import { Button, Card, DataTable, ErrorState, KeyValue, PageHeader, Spinner, Badge } from '../components/ui.jsx';
import SupplierForm from '../components/SupplierForm.jsx';
import { num, date, dateTime, peso } from '../utils/format.js';

export default function SupplierDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: s, error, reload } = useFetch(`/suppliers/${id}`);
  const [edit, setEdit] = useState(false);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!s) return <Spinner />;
  return (
    <div>
      <PageHeader icon={Truck} breadcrumb={<Link to="/suppliers" className="hover:underline">Suppliers</Link>} title={s.name} description={`${s.supplierCode} · ${s.address}`}
        actions={can(user, 'supplier:write') && !s.is_archived && <Button icon={Pencil} onClick={() => setEdit(true)}>Edit</Button>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Contact information" className="lg:col-span-2">
          <KeyValue items={[['Contact person', s.contactPerson], ['Phone', s.phone], ['Email', s.email], ['Status', s.is_archived ? <Badge key="a">Archived</Badge> : <Badge key="b" color="green">Active</Badge>],
            ['Business address', s.address], ['Added', dateTime(s.createdAt)], ['Notes', s.notes || '—']]} />
        </Card>
        <Card title="Summary">
          <KeyValue items={[['Medicines supplied', num(s.medicines.length)], ['Batches delivered', num(s.batchCount)], ['Deliveries (recent 100)', num(s.transactions.length)], ['Purchase value', peso(s.totalPurchases)]]} />
        </Card>
      </div>
      <Card className="mt-6" title="Supplied medicines" bodyClassName="p-0">
        <DataTable rows={s.medicines} columns={[
          { key: 'medicineCode', label: 'Code', render: (m) => <span className="font-mono text-xs">{m.medicineCode}</span> },
          { key: 'name', label: 'Medicine', render: (m) => <Link className="font-medium text-brand-700 hover:underline" to={`/medicines/${m._id}`}>{m.name} {m.strength}</Link> },
          { key: 'dosageForm', label: 'Form' }, { key: 'category', label: 'Category' },
        ]} />
      </Card>
      <Card className="mt-6" title="Transaction history" subtitle="Deliveries received from this supplier" bodyClassName="p-0">
        <DataTable rows={s.transactions} columns={[
          { key: 'd', label: 'Date', render: (t) => date(t.transactionDate) },
          { key: 'r', label: 'Reference', render: (t) => <span className="font-mono text-xs">{t.referenceNo}</span> },
          { key: 'm', label: 'Medicine', render: (t) => `${t.medicine?.name} ${t.medicine?.strength}` },
          { key: 'l', label: 'Lot', render: (t) => t.batch?.lotNumber },
          { key: 'e', label: 'Expiry', render: (t) => date(t.batch?.expirationDate) },
          { key: 'q', label: 'Quantity', align: 'right', render: (t) => `${num(t.quantity)} ${t.medicine?.baseUnit}s` },
          { key: 'c', label: 'Cost', align: 'right', render: (t) => peso(t.totalCost) },
          { key: 'b', label: 'Received by', render: (t) => t.performedBy?.fullName },
        ]} />
      </Card>
      <SupplierForm open={edit} supplier={s} onClose={() => setEdit(false)} onSaved={reload} />
    </div>
  );
}
