import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../../api';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import RequestTable from '../../components/RequestTable';
import { Button, EmptyState, ErrorBanner, Loading, PageHeader, Pager } from '../../components/ui';

const TABS = [
  { queue: 'unclaimed', label: 'Unclaimed', empty: 'Nothing waiting to be claimed.' },
  { queue: 'mine', label: 'My reviews', empty: 'You have no requests in review.' },
  { queue: 'p2p', label: 'Peer-to-peer', empty: 'No peer-to-peer requests waiting.' },
];
const SPECIALTIES = ['Orthopedics', 'Cardiology', 'Pulmonology'];

export default function ReviewQueuePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [queue, setQueue] = useState('unclaimed');
  // Defaults to the reviewer's own specialty: only they can deny or decide P2P for it.
  const [specialty, setSpecialty] = useState(user.specialty || '');
  const [page, setPage] = useState(1);
  const [claimError, setClaimError] = useState(null);
  const [claiming, setClaiming] = useState(null);

  const { data, error, loading, reload } = useApi(
    () => api.listRequests({ queue, ...(specialty && { specialty }), page, limit: 15 }),
    [queue, specialty, page],
  );

  async function claim(r) {
    setClaiming(r._id);
    setClaimError(null);
    try {
      await api.claimRequest(r._id);
      navigate(`/requests/${r._id}`);
    } catch (err) {
      // Usually another reviewer claimed it first (409): refresh the queue.
      setClaimError({ message: `${r.requestNo}: ${err.message}` });
      reload();
    } finally {
      setClaiming(null);
    }
  }

  const tab = TABS.find((t) => t.queue === queue);

  return (
    <>
      <PageHeader title="Review queue" subtitle="Overdue requests first, then the nearest deadline." />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.queue}
              role="tab"
              type="button"
              aria-selected={queue === t.queue}
              onClick={() => {
                setQueue(t.queue);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-sm ${queue === t.queue ? 'bg-white font-medium text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="text-sm">
          <span className="mr-2 text-slate-600">Specialty</span>
          <select
            value={specialty}
            onChange={(e) => {
              setSpecialty(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          >
            <option value="">All specialties</option>
            {SPECIALTIES.map((s) => (
              <option key={s} value={s}>
                {s}
                {s === user.specialty ? ' (mine)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="space-y-3">
        <ErrorBanner error={claimError} />
        <ErrorBanner error={error} onRetry={reload} />
      </div>
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && <EmptyState title={tab.empty} />}
      {data && data.items.length > 0 && (
        <>
          <RequestTable
            requests={data.items}
            columns={['request', 'patient', 'doctor', 'specialty', 'urgency', 'status', 'deadline']}
            renderActions={
              queue === 'unclaimed'
                ? (r) => (
                    <Button variant="secondary" disabled={claiming === r._id} onClick={() => claim(r)}>
                      {claiming === r._id ? 'Claiming…' : 'Claim'}
                    </Button>
                  )
                : undefined
            }
          />
          <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />
        </>
      )}
    </>
  );
}
