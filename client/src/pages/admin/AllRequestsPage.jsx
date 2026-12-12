import { useSearchParams } from 'react-router-dom';
import * as api from '../../api';
import useApi from '../../hooks/useApi';
import RequestTable from '../../components/RequestTable';
import { EmptyState, ErrorBanner, Loading, PageHeader, Pager } from '../../components/ui';
import { STATUS_META } from '../../constants/workflow';

const SPECIALTIES = ['Orthopedics', 'Cardiology', 'Pulmonology'];

/** Every submitted request at the admin's hospital. Filters live in the URL, so dashboard links can set them. */
export default function AllRequestsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const specialty = params.get('specialty') || '';
  const overdue = params.get('overdue') || '';
  const page = Number(params.get('page')) || 1;

  const { data, error, loading, reload } = useApi(
    () =>
      api.listRequests({
        ...(status && { status }),
        ...(specialty && { specialty }),
        ...(overdue && { overdue }),
        page,
        limit: 20,
      }),
    [status, specialty, overdue, page],
  );

  const setFilter = (key) => (e) => {
    const next = new URLSearchParams(params);
    if (e.target.value) next.set(key, e.target.value);
    else next.delete(key);
    next.delete('page');
    setParams(next);
  };
  const setPage = (p) => {
    const next = new URLSearchParams(params);
    next.set('page', String(p));
    setParams(next);
  };

  const select = 'rounded-md border border-slate-300 px-2 py-1.5 text-sm';

  return (
    <>
      <PageHeader title="All requests" subtitle="Submitted requests from every doctor at your hospital." />
      <div className="mb-4 flex flex-wrap gap-4 text-sm">
        <label>
          <span className="mr-2 text-slate-600">Status</span>
          <select value={status} onChange={setFilter('status')} className={select}>
            <option value="">All</option>
            {Object.entries(STATUS_META)
              .filter(([value]) => value !== 'DRAFT')
              .map(([value, meta]) => (
                <option key={value} value={value}>
                  {meta.label}
                </option>
              ))}
          </select>
        </label>
        <label>
          <span className="mr-2 text-slate-600">Specialty</span>
          <select value={specialty} onChange={setFilter('specialty')} className={select}>
            <option value="">All</option>
            {SPECIALTIES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="mr-2 text-slate-600">Deadline</span>
          <select value={overdue} onChange={setFilter('overdue')} className={select}>
            <option value="">Any</option>
            <option value="true">Overdue</option>
            <option value="false">Not overdue</option>
          </select>
        </label>
      </div>

      <ErrorBanner error={error} onRetry={reload} />
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && <EmptyState title="No requests match these filters." />}
      {data && data.items.length > 0 && (
        <>
          <RequestTable requests={data.items} columns={['request', 'patient', 'doctor', 'specialty', 'status', 'deadline', 'reviewer', 'updated']} />
          <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />
        </>
      )}
    </>
  );
}
