import { Link } from 'react-router-dom';

/**
 * A single-series horizontal bar list: label, thin bar, value. One hue (it measures one thing),
 * values in text colour, and the value is always printed, so nothing depends on colour alone.
 * Rows with `to` link to a filtered list.
 */
export default function BarList({ rows, emptyText = 'Nothing to show yet.' }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!rows.length || max === 0) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const content = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-slate-700">{r.label}</span>
              <span className="font-medium tabular-nums text-slate-900">{r.value}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-100">
              <div
                className="h-2 rounded-full bg-teal-600"
                style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? '0.5rem' : 0 }}
              />
            </div>
          </>
        );
        return (
          <li key={r.key} title={`${r.label}: ${r.value}`}>
            {r.to ? (
              <Link to={r.to} className="block rounded-md p-1 -m-1 hover:bg-slate-50">
                {content}
              </Link>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ul>
  );
}
