import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_HOME } from '../constants/workflow';

// Seeded demo accounts (fictional). Password matches server/scripts/seed.js.
const DEMO_PASSWORD = 'Demo@12345';
const DEMO_ACCOUNTS = [
  { label: 'Doctor', detail: 'Dr. Maya Chen · Orthopedics', email: 'maya.chen@riverside.test' },
  { label: 'Hospital admin', detail: 'Riverside General', email: 'admin@riverside.test' },
  { label: 'Reviewer', detail: 'Dr. Alan Brooks · Orthopedics', email: 'alan.brooks@evergreen.test' },
  { label: 'Patient', detail: 'Robert Diaz', email: 'robert.diaz@patient.test' },
];

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />;

  async function signIn(email, password) {
    setError('');
    setBusy(true);
    try {
      const me = await login(email, password);
      // Return to the page that asked for a login, but only if this role can open it: a different
      // person signing in after an expired session must not land on someone else's page.
      const from = location.state?.from?.pathname;
      const home = ROLE_HOME[me.role];
      const allowed = from && (from.startsWith(home.split('/').slice(0, 2).join('/')) || from.startsWith('/requests/'));
      navigate(allowed ? from : home, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e) => {
    e.preventDefault();
    if (!form.email || !form.password) {
      setError('Enter your email and password');
      return;
    }
    signIn(form.email, form.password);
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-teal-700">ClearAuth</h1>
        <p className="mt-1 text-sm text-slate-500">Prior authorization, without the fax machine.</p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <label className="block text-sm">
            <span className="font-medium">Email</span>
            <input
              type="email"
              autoComplete="username"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 focus:border-teal-600 focus:outline-none"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 focus:border-teal-600 focus:outline-none"
            />
          </label>
          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Demo accounts</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={busy}
                onClick={() => signIn(a.email, DEMO_PASSWORD)}
                className="rounded-md border border-slate-200 px-3 py-2 text-left text-sm hover:border-teal-600 disabled:opacity-60"
              >
                <span className="block font-medium">{a.label}</span>
                <span className="block text-xs text-slate-500">{a.detail}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
