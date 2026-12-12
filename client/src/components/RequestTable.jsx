import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge';
import DeadlineChip from './DeadlineChip';
import { formatDate } from './ui';
import { CLOCK_RUNNING_STATUSES } from '../constants/workflow';

// Column definitions; each screen picks the ones it needs by key.
const COLUMNS = {
  request: {
    header: 'Request',
    cell: (r) => (
      <>
        <Link to={`/requests/${r._id}`} className="font-medium text-teal-700 hover:underline">
          {r.requestNo}
        </Link>
        <div className="text-xs text-slate-500">{r.serviceName}</div>
      </>
    ),
  },
  patient: { header: 'Patient', cell: (r) => r.patient?.name ?? '—' },
  doctor: { header: 'Doctor', cell: (r) => r.doctor?.name ?? '—' },
  specialty: { header: 'Specialty', cell: (r) => r.specialty },
  urgency: {
    header: 'Urgency',
    cell: (r) =>
      r.urgency === 'urgent' ? (
        <span className="text-xs font-semibold uppercase text-red-700">Urgent</span>
      ) : (
        <span className="text-xs text-slate-500">Standard</span>
      ),
  },
  status: { header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  deadline: { header: 'Deadline', cell: (r) => <DeadlineChip dueAt={r.dueAt} status={r.status} /> },
  reviewer: { header: 'Reviewer', cell: (r) => r.assignedReviewer?.name ?? '—' },
  updated: { header: 'Updated', cell: (r) => <span className="text-xs text-slate-500">{formatDate(r.updatedAt)}</span> },
  action: {
    header: '',
    cell: (r) =>
      r.availableActions?.length > 0 && (
        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">Action needed</span>
      ),
  },
};

/** A list of requests. `columns` is an array of COLUMNS keys; `renderActions(r)` adds a last column. */
export default function RequestTable({ requests, columns, renderActions }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50">
          <tr>
            {columns.map((key) => (
              <th key={key} scope="col" className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                {COLUMNS[key].header}
              </th>
            ))}
            {renderActions && <th scope="col" className="px-4 py-2" aria-label="Actions" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {requests.map((r) => (
            <tr key={r._id} className={r.overdue && CLOCK_RUNNING_STATUSES.includes(r.status) ? 'bg-red-50/40' : undefined}>
              {columns.map((key) => (
                <td key={key} className="px-4 py-3 align-top text-slate-700">
                  {COLUMNS[key].cell(r)}
                </td>
              ))}
              {renderActions && <td className="px-4 py-3 text-right align-top">{renderActions(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
