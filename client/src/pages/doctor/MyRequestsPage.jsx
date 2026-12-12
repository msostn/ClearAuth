import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../../api';
import useApi from '../../hooks/useApi';
import RequestTable from '../../components/RequestTable';
import { EmptyState, ErrorBanner, Loading, PageHeader, Pager } from '../../components/ui';
import { STATUS_META } from '../../constants/workflow';

export default function MyRequestsPage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(
    () => api.listRequests({ ...(status && { status }), page, limit: 15 }),
    [status, page],
  );

  return (
    <>
      <PageHeader
        title="My requests"
        subtitle="Prior authorization requests you created. Rows marked “Action needed” are waiting on you."
        actions={
          <Link to="/doctor/requests/new" className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
            New request
          </Link>
        }
      />

      <div className="mb-4">
        <label className="text-sm">
          <span className="mr-2 text-slate-600">Status</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          >
            <option value="">All</option>
            {Object.entries(STATUS_META).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ErrorBanner error={error} onRetry={reload} />
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && (
        <EmptyState title={status ? 'No requests with this status' : 'No requests yet'}>
          {!status && <Link to="/doctor/requests/new" className="text-teal-700 underline">Create your first request</Link>}
        </EmptyState>
      )}
      {data && data.items.length > 0 && (
        <>
          <RequestTable requests={data.items} columns={['request', 'patient', 'urgency', 'status', 'deadline', 'updated', 'action']} />
          <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />
        </>
      )}
    </>
  );
}
