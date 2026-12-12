import { Link } from 'react-router-dom';
import * as api from '../../api';
import useApi from '../../hooks/useApi';
import StatusBadge from '../../components/StatusBadge';
import { EmptyState, ErrorBanner, Loading, PageHeader, formatDate } from '../../components/ui';
import { CLOCK_RUNNING_STATUSES, PATIENT_EXPLANATIONS } from '../../constants/workflow';

/** The patient's requests in plain language: what it is, where it stands, and what happens next. */
export default function MyAuthorizationsPage() {
  const { data, error, loading, reload } = useApi(() => api.listRequests({ limit: 50 }), []);

  return (
    <>
      <PageHeader
        title="My authorizations"
        subtitle="Requests your doctor sent to your health plan for approval before treatment."
      />
      <ErrorBanner error={error} onRetry={reload} />
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && (
        <EmptyState title="No requests yet">When your doctor sends one to your plan, it will appear here.</EmptyState>
      )}
      {data && data.items.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {data.items.map((r) => (
            <li key={r._id}>
              <Link to={`/requests/${r._id}`} className="block h-full rounded-lg border border-slate-200 bg-white p-5 hover:border-teal-600">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{r.serviceName}</p>
                    <p className="text-sm text-slate-500">{r.doctor?.name}</p>
                  </div>
                  <StatusBadge status={r.status} audience="patient" />
                </div>
                <p className="mt-3 text-sm text-slate-700">{PATIENT_EXPLANATIONS[r.status]}</p>
                <p className="mt-3 text-xs text-slate-500">
                  Sent {formatDate(r.submittedAt)}
                  {CLOCK_RUNNING_STATUSES.includes(r.status) && r.dueAt && ` · Decision due by ${formatDate(r.dueAt)}`}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
