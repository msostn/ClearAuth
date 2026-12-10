const HOUR = 60 * 60 * 1000;

/** "Due in 18h" / "Due in 4d" / "OVERDUE"; amber under 24 hours, red when past due. */
export function describeDeadline(dueAt, now = new Date()) {
  if (!dueAt) return null;
  const msLeft = new Date(dueAt).getTime() - now.getTime();
  if (msLeft < 0) return { text: 'Overdue', tone: 'overdue' };
  const hours = Math.floor(msLeft / HOUR);
  if (hours < 24) return { text: `Due in ${Math.max(hours, 1)}h`, tone: 'soon' };
  return { text: `Due in ${Math.floor(hours / 24)}d`, tone: 'ok' };
}

const TONES = {
  ok: 'bg-slate-100 text-slate-700',
  soon: 'bg-amber-100 text-amber-800',
  overdue: 'bg-red-600 text-white',
};

export default function DeadlineChip({ dueAt, now }) {
  const d = describeDeadline(dueAt, now);
  if (!d) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${TONES[d.tone]}`}
      title={new Date(dueAt).toLocaleString()}
    >
      {d.text}
    </span>
  );
}
