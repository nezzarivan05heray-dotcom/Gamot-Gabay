import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import { can } from './utils/permissions.js';
import Login from './pages/Login.jsx';
import ForcePasswordChange from './pages/ForcePasswordChange.jsx';

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Medicines = lazy(() => import('./pages/Medicines.jsx'));
const MedicineDetail = lazy(() => import('./pages/MedicineDetail.jsx'));
const Batches = lazy(() => import('./pages/Batches.jsx'));
const Expiry = lazy(() => import('./pages/Expiry.jsx'));
const StockIn = lazy(() => import('./pages/StockIn.jsx'));
const StockOut = lazy(() => import('./pages/StockOut.jsx'));
const Pos = lazy(() => import('./pages/Pos.jsx'));
const Adjustments = lazy(() => import('./pages/Adjustments.jsx'));
const Transactions = lazy(() => import('./pages/Transactions.jsx'));
const Suppliers = lazy(() => import('./pages/Suppliers.jsx'));
const SupplierDetail = lazy(() => import('./pages/SupplierDetail.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const Activity = lazy(() => import('./pages/Activity.jsx'));
const AuditLogs = lazy(() => import('./pages/AuditLogs.jsx'));
const Users = lazy(() => import('./pages/Users.jsx'));
const UserRegister = lazy(() => import('./pages/UserRegister.jsx'));
const UserDetail = lazy(() => import('./pages/UserDetail.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));

function Guard({ perm, children }) {
  const { user } = useAuth();
  if (perm && !can(user, perm)) return <NotFound forbidden />;
  return children;
}

export default function App() {
  const { user, status } = useAuth();
  if (status === 'loading') return <div className="flex min-h-screen items-center justify-center"><Spinner label="Starting Gamot Gabay…" /></div>;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  if (user.mustChangePassword) return <ForcePasswordChange />;

  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="medicines" element={<Medicines />} />
          <Route path="medicines/:id" element={<MedicineDetail />} />
          <Route path="batches" element={<Batches />} />
          <Route path="expiry" element={<Expiry />} />
          <Route path="stock-in" element={<Guard perm="stock:move"><StockIn /></Guard>} />
          <Route path="stock-out" element={<Guard perm="stock:move"><StockOut /></Guard>} />
          <Route path="pos" element={<Guard perm="pos:checkout"><Pos /></Guard>} />
          <Route path="adjustments" element={<Adjustments />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="suppliers" element={<Suppliers />} />
          <Route path="suppliers/:id" element={<SupplierDetail />} />
          <Route path="reports" element={<Reports />} />
          <Route path="activity" element={<Activity />} />
          <Route path="audit-logs" element={<Guard perm="audit:view"><AuditLogs /></Guard>} />
          <Route path="users" element={<Guard perm="users:manage"><Users /></Guard>} />
          <Route path="users/register" element={<Guard perm="users:manage"><UserRegister /></Guard>} />
          <Route path="users/:id" element={<Guard perm="users:manage"><UserDetail /></Guard>} />
          <Route path="profile" element={<Profile />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
