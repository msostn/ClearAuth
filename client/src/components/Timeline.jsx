import { EVENT_LABELS, ROLE_LABELS } from '../constants/workflow';
import { formatDate } from './ui';

/** The request's audit trail, oldest first. Events arrive newest first from the API. */
export default function Timeline({ events }) {
  if (!events?.length) return <p className="text-sm text-slate-500">No activity yet.</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {[...events].reverse().map((e) => (
        <li key={e._id} className="relative">
          <span className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-teal-600 ring-4 ring-white" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-800">{EVENT_LABELS[e.action] ?? e.action}</p>
          <p className="text-xs text-slate-500">
            {e.actor?.name ?? 'Someone'}
            {e.actor?.name !== 'Your health plan' && ` · ${ROLE_LABELS[e.role] ?? e.role}`} · {formatDate(e.at)}
          </p>
        </li>
      ))}
    </ol>
  );
}
