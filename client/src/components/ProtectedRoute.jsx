import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ForbiddenPage from '../pages/ForbiddenPage';

/** Requires a logged-in user; optionally restricts to some roles. The server enforces this too. */
export default function ProtectedRoute({ roles }) {
  const { user, status, retry } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  }
  if (status === 'offline') {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div role="alert" className="max-w-sm rounded-lg border border-slate-200 bg-white p-6 text-center">
          <p className="font-medium text-slate-800">Cannot reach the ClearAuth server</p>
          <p className="mt-1 text-sm text-slate-500">You are still signed in. Check your connection and try again.</p>
          <button type="button" onClick={retry} className="mt-4 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <ForbiddenPage />;
  return <Outlet />;
}
