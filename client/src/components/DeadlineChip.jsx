import { CLOCK_RUNNING_STATUSES } from '../constants/workflow';

const HOUR = 60 * 60 * 1000;

/**
 * "Due in 18h" / "Due in 2d 23h" / "Overdue"; amber under 24 hours, red when past due.
 * Days come with hours: a fresh 72-hour request would otherwise read "Due in 2d".
 */
export function describeDeadline(dueAt, now = new Date()) {
  if (!dueAt) return null;
  const msLeft = new Date(dueAt).getTime() - now.getTime();
  if (msLeft < 0) return { text: 'Overdue', tone: 'overdue' };
  const hours = Math.floor(msLeft / HOUR);
  if (hours < 24) return { text: `Due in ${Math.max(hours, 1)}h`, tone: 'soon' };
  const rest = hours % 24;
  return { text: `Due in ${Math.floor(hours / 24)}d${rest ? ` ${rest}h` : ''}`, tone: 'ok' };
}

const TONES = {
  ok: 'bg-slate-100 text-slate-700',
  soon: 'bg-amber-100 text-amber-800',
  overdue: 'bg-red-600 text-white',
  paused: 'bg-white text-slate-500 ring-1 ring-slate-300',
};

/**
 * The decision deadline. With a `status`, it only counts down while the plan owes a decision:
 * "Clock paused" while waiting on the doctor, and nothing once decided.
 */
export default function DeadlineChip({ dueAt, status, now }) {
  if (status === 'PENDING_INFO') {
    return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${TONES.paused}`}>Clock paused</span>;
  }
  const d = status && !CLOCK_RUNNING_STATUSES.includes(status) ? null : describeDeadline(dueAt, now);
  if (!d) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${TONES[d.tone]}`}
      title={`Decision due ${new Date(dueAt).toLocaleString()}`}
    >
      {d.tone === 'overdue' && <span aria-hidden="true">⚠</span>}
      {d.text}
    </span>
  );
}
