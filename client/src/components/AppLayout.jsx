import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../constants/workflow';

const NAV = {
  doctor: [
    { to: '/doctor/requests', label: 'My requests' },
    { to: '/doctor/requests/new', label: 'New request' },
  ],
  reviewer: [{ to: '/reviewer/queue', label: 'Review queue' }],
  hospital_admin: [
    { to: '/admin/dashboard', label: 'Dashboard' },
    { to: '/admin/requests', label: 'All requests' },
  ],
  patient: [{ to: '/patient/authorizations', label: 'My authorizations' }],
};

export default function AppLayout() {
  const { user, logout } = useAuth();
  const links = NAV[user.role] ?? [];

  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-slate-200 bg-white md:w-60 md:border-r md:border-b-0">
        <div className="px-5 py-4 text-lg font-semibold text-teal-700">ClearAuth</div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end
              className={({ isActive }) =>
                `whitespace-nowrap rounded-md px-3 py-2 text-sm ${
                  isActive ? 'bg-teal-50 font-medium text-teal-800' : 'text-slate-600 hover:bg-slate-100'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex-1">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:px-8">
          <div className="text-sm">
            <span className="font-medium">{user.name}</span>
            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
              {ROLE_LABELS[user.role]}
            </span>
          </div>
          <button type="button" onClick={logout} className="text-sm text-slate-600 hover:text-slate-900">
            Log out
          </button>
        </header>
        <main className="mx-auto max-w-6xl p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
