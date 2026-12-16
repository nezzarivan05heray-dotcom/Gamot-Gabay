import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  LayoutDashboard, Pill, Boxes, CalendarClock, ArrowDownToLine, ArrowUpFromLine, ShoppingCart, SlidersHorizontal,
  Truck, BarChart3, History, ShieldCheck, Users, UserPlus, Settings, Bell, Menu, X, LogOut, UserCircle, ChevronDown, KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client.js';
import { can } from '../utils/permissions.js';
import { Logo } from './Logo.jsx';
import { RoleBadge } from './status.jsx';
import { cx } from './ui.jsx';
import { ROLE_LABELS } from '../utils/format.js';

const NAV = [
  { section: 'Overview', items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'unread' },
  ] },
  { section: 'Inventory', items: [
    { to: '/medicines', label: 'Medicines', icon: Pill },
    { to: '/batches', label: 'Batches', icon: Boxes },
    { to: '/expiry', label: 'Expiry Monitoring', icon: CalendarClock },
  ] },
  { section: 'Transactions', items: [
    { to: '/stock-in', label: 'Stock-In', icon: ArrowDownToLine, perm: 'stock:move' },
    { to: '/stock-out', label: 'Stock-Out', icon: ArrowUpFromLine, perm: 'stock:move' },
    { to: '/pos', label: 'POS Checkout', icon: ShoppingCart, perm: 'pos:checkout' },
    { to: '/adjustments', label: 'Adjustments', icon: SlidersHorizontal },
    { to: '/transactions', label: 'Transaction History', icon: History },
  ] },
  { section: 'Partners & Insights', items: [
    { to: '/suppliers', label: 'Suppliers', icon: Truck },
    { to: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
  ] },
  { section: 'Accountability', items: [
    { to: '/activity', label: 'Activity History', icon: History },
    { to: '/audit-logs', label: 'Inventory Audit Trail', icon: ShieldCheck, perm: 'audit:view' },
  ] },
  { section: 'Administration', items: [
    { to: '/users', label: 'User Management', icon: Users, perm: 'users:manage' },
    { to: '/users/register', label: 'Register Account', icon: UserPlus, perm: 'users:manage' },
    { to: '/settings', label: 'Settings', icon: Settings },
  ] },
];

function Sidebar({ user, unread, onNavigate }) {
  return (
    <nav className="flex h-full flex-col bg-brand-950 text-brand-100" aria-label="Main navigation">
      <div className="px-5 pt-5 pb-4"><Logo light /></div>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 pb-6">
        {NAV.map((group) => {
          const items = group.items.filter((i) => !i.perm || can(user, i.perm));
          if (!items.length) return null;
          return (
            <div key={group.section}>
              <div className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.16em] text-brand-300/60 uppercase">{group.section}</div>
              <ul className="space-y-0.5">
                {items.map((i) => (
                  <li key={i.to}>
                    <NavLink
                      to={i.to} end={i.end ?? i.to === '/users'} onClick={onNavigate}
                      className={({ isActive }) => cx(
                        'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition',
                        isActive ? 'bg-brand-600 text-white shadow-sm shadow-black/20' : 'text-brand-100/80 hover:bg-white/5 hover:text-white',
                      )}
                    >
                      <i.icon size={17} className="shrink-0" />
                      <span className="flex-1">{i.label}</span>
                      {i.badge === 'unread' && unread > 0 && <span className="tnum rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-brand-950">{unread > 99 ? '99+' : unread}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="border-t border-white/10 px-5 py-3 text-[11px] text-brand-200/50">Signed in as {ROLE_LABELS[user.role]}</div>
    </nav>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [unread, setUnread] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const load = () => api.get('/notifications/unread-count').then((r) => active && setUnread(r.data.data.unread)).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    window.addEventListener('gg:notifications', load);
    return () => { active = false; clearInterval(t); window.removeEventListener('gg:notifications', load); };
  }, [location.pathname]);

  useEffect(() => { setMenu(false); }, [location.pathname]);

  const initials = user.fullName.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  return (
    <div className="flex min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block"><Sidebar user={user} unread={unread} /></aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-2xl">
            <button type="button" onClick={() => setOpen(false)} className="absolute top-4 right-3 z-10 rounded-lg p-1.5 text-brand-100 hover:bg-white/10" aria-label="Close menu"><X size={18} /></button>
            <Sidebar user={user} unread={unread} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur sm:px-6">
          <button type="button" onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu"><Menu size={20} /></button>
          <div className="lg:hidden"><Logo /></div>
          <div className="flex-1" />
          <Link to="/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications (${unread} unread)`}>
            <Bell size={20} />
            {unread > 0 && <span className="tnum absolute -top-0.5 -right-0.5 min-w-[18px] rounded-full bg-rose-600 px-1 text-center text-[10px] leading-[18px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
          </Link>
          <div className="relative">
            <button type="button" onClick={() => setMenu((m) => !m)} className="flex items-center gap-2.5 rounded-xl py-1 pr-2 pl-1 hover:bg-slate-100" aria-haspopup="menu" aria-expanded={menu}>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{initials}</span>
              <span className="hidden text-left sm:block">
                <span className="block max-w-[180px] truncate text-sm font-semibold text-slate-900">{user.fullName}</span>
                <span className="block text-[11px] text-slate-500">@{user.username}</span>
              </span>
              <ChevronDown size={16} className="text-slate-400" />
            </button>
            {menu && (
              <div role="menu" className="card absolute right-0 mt-2 w-60 overflow-hidden p-1.5 shadow-xl">
                <div className="px-3 py-2"><RoleBadge role={user.role} /></div>
                <button role="menuitem" type="button" onClick={() => navigate('/profile')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"><UserCircle size={16} /> My profile & activity</button>
                <button role="menuitem" type="button" onClick={() => navigate('/profile?tab=password')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"><KeyRound size={16} /> Change password</button>
                <button role="menuitem" type="button" onClick={() => logout()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-rose-700 hover:bg-rose-50"><LogOut size={16} /> Sign out</button>
              </div>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8"><Outlet /></main>
        <footer className="no-print px-8 pb-6 text-center text-xs text-slate-400">Gamot Gabay · Pharmacy Inventory Management System · MERN Stack</footer>
      </div>
    </div>
  );
}
