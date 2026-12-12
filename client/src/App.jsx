import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { ROLE_HOME, ROLES } from './constants/workflow';
import ProtectedRoute from './components/ProtectedRoute';
import AppLayout from './components/AppLayout';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import RequestDetailPage from './pages/RequestDetailPage';
import MyRequestsPage from './pages/doctor/MyRequestsPage';
import NewRequestPage from './pages/doctor/NewRequestPage';
import ReviewQueuePage from './pages/reviewer/ReviewQueuePage';
import HospitalDashboardPage from './pages/admin/HospitalDashboardPage';
import AllRequestsPage from './pages/admin/AllRequestsPage';
import MyAuthorizationsPage from './pages/patient/MyAuthorizationsPage';

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? ROLE_HOME[user.role] : '/login'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<HomeRedirect />} />
          <Route path="/requests/:id" element={<RequestDetailPage />} />

          <Route element={<ProtectedRoute roles={[ROLES.DOCTOR]} />}>
            <Route path="/doctor/requests" element={<MyRequestsPage />} />
            <Route path="/doctor/requests/new" element={<NewRequestPage />} />
            <Route path="/doctor/requests/:id/edit" element={<NewRequestPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={[ROLES.REVIEWER]} />}>
            <Route path="/reviewer/queue" element={<ReviewQueuePage />} />
          </Route>

          <Route element={<ProtectedRoute roles={[ROLES.HOSPITAL_ADMIN]} />}>
            <Route path="/admin/dashboard" element={<HospitalDashboardPage />} />
            <Route path="/admin/requests" element={<AllRequestsPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={[ROLES.PATIENT]} />}>
            <Route path="/patient/authorizations" element={<MyAuthorizationsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
