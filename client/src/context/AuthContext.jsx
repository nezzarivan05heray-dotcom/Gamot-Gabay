import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, setAuthHandlers } from '../api/client.js';
import { Clock } from 'lucide-react';

const AuthContext = createContext(null);
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'];
const PING_EVERY_MS = 60_000;
const WARN_BEFORE_MS = 60_000;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready
  const [timeoutMinutes, setTimeoutMinutes] = useState(15);
  const [notice, setNotice] = useState(null); // message shown on the login screen
  const [warning, setWarning] = useState(null); // seconds left before auto sign-out
  const lastActivity = useRef(0);
  const lastPing = useRef(0);
  const warningRef = useRef(false);

  const clearSession = useCallback((message) => {
    setUser(null);
    setWarning(null);
    warningRef.current = false;
    if (message) setNotice(message);
  }, []);

  useEffect(() => {
    setAuthHandlers({
      onUnauthorized: (code) => clearSession(code === 'SESSION_TIMEOUT'
        ? 'You were signed out after a period of inactivity.'
        : 'Your session has ended. Please sign in again.'),
      onPasswordRequired: () => setUser((u) => (u ? { ...u, mustChangePassword: true } : u)),
    });
  }, [clearSession]);

  useEffect(() => {
    api.get('/auth/me')
      .then((res) => {
        setUser(res.data.data.user);
        setTimeoutMinutes(res.data.data.sessionTimeoutMinutes);
      })
      .catch(() => setUser(null))
      .finally(() => setStatus('ready'));
  }, []);

  const login = useCallback(async (identifier, password, remember) => {
    const res = await api.post('/auth/login', { identifier, password });
    if (remember) localStorage.setItem('gg_remember', identifier);
    else localStorage.removeItem('gg_remember');
    lastActivity.current = Date.now();
    lastPing.current = Date.now();
    setNotice(null);
    setTimeoutMinutes(res.data.data.sessionTimeoutMinutes);
    setUser(res.data.data.user);
    return res.data;
  }, []);

  const logout = useCallback(async (reason = 'logout') => {
    try {
      await api.post('/auth/logout', { reason });
    } catch { /* session may already be gone */ }
    clearSession(reason === 'timeout' ? 'You were signed out after a period of inactivity.' : 'You have signed out.');
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const res = await api.get('/auth/me');
    setUser(res.data.data.user);
    return res.data.data.user;
  }, []);

  // ---- Inactivity timeout (mirrors the server-side timeout) ----
  useEffect(() => {
    if (!user) return undefined;
    const timeoutMs = timeoutMinutes * 60_000;
    lastActivity.current = Date.now();
    lastPing.current = Date.now();
    const onActivity = () => {
      if (warningRef.current) return; // must explicitly choose "Stay signed in"
      lastActivity.current = Date.now();
      if (Date.now() - lastPing.current > PING_EVERY_MS) {
        lastPing.current = Date.now();
        api.post('/auth/ping').catch(() => {});
      }
    };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const timer = setInterval(() => {
      const idle = Date.now() - lastActivity.current;
      if (idle >= timeoutMs) {
        clearInterval(timer);
        logout('timeout');
      } else if (idle >= timeoutMs - WARN_BEFORE_MS) {
        warningRef.current = true;
        setWarning(Math.ceil((timeoutMs - idle) / 1000));
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity));
    };
  }, [user, timeoutMinutes, logout]);

  const stayActive = useCallback(() => {
    warningRef.current = false;
    setWarning(null);
    lastActivity.current = Date.now();
    lastPing.current = Date.now();
    api.post('/auth/ping').catch(() => {});
  }, []);

  const value = useMemo(() => ({ user, status, login, logout, refreshUser, notice, setNotice, timeoutMinutes, setUser }),
    [user, status, login, logout, refreshUser, notice, timeoutMinutes]);

  return (
    <AuthContext.Provider value={value}>
      {children}
      {warning !== null && user && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="idle-title">
          <div className="card w-full max-w-sm p-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700"><Clock size={24} /></div>
            <h2 id="idle-title" className="text-lg font-bold text-slate-900">Are you still there?</h2>
            <p className="mt-1 text-sm text-slate-600">
              For security, you will be signed out in <span className="tnum font-bold text-slate-900">{warning}s</span> because of inactivity.
            </p>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => logout('logout')} className="flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Sign out</button>
              <button type="button" onClick={stayActive} autoFocus className="flex-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Stay signed in</button>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
