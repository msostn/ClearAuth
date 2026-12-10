import { STATUS_META } from '../constants/workflow';

export default function StatusBadge({ status, audience = 'staff' }) {
  const meta = STATUS_META[status] ?? { label: status, patientLabel: status, className: 'bg-slate-100 text-slate-700' };
  const label = audience === 'patient' ? meta.patientLabel : meta.label;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.className}`}>
      {label}
    </span>
  );
}
