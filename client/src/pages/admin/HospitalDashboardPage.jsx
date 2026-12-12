import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../../api';
import useApi from '../../hooks/useApi';
import AddDoctorForm from '../../components/AddDoctorForm';
import BarList from '../../components/BarList';
import { Button, Card, ErrorBanner, Loading, PageHeader, formatDate } from '../../components/ui';
import { STATUS_META } from '../../constants/workflow';

const TONE = {
  neutral: 'border-slate-200',
  warning: 'border-amber-300 bg-amber-50',
  critical: 'border-red-300 bg-red-50',
};

/** One headline number. Warning/critical tiles carry an icon and a label, never colour alone. */
function Stat({ label, value, detail, tone = 'neutral', icon, to }) {
  const body = (
    <div className={`h-full rounded-lg border bg-white p-4 ${TONE[tone]}`}>
      <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
        {icon && <span aria-hidden="true">{icon}</span>}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-slate-500">{detail}</p>}
    </div>
  );
  return to ? (
    <Link to={to} className="block hover:opacity-90">
      {body}
    </Link>
  ) : (
    body
  );
}

const pct = (n) => (n === null || n === undefined ? '—' : `${n}%`);
const hours = (n) => (n === null || n === undefined ? '—' : n >= 48 ? `${Math.round((n / 24) * 10) / 10} days` : `${n} h`);

export default function HospitalDashboardPage() {
  const dash = useApi(() => api.getHospitalDashboard(), []);
  const docs = useApi(() => api.getHospitalDoctors(), []);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(null);

  if (dash.loading && !dash.data) return <Loading />;
  if (dash.error) return <ErrorBanner error={dash.error} onRetry={dash.reload} />;

  const { hospital, totals, byStatus, bySpecialty, denialReasons, peerToPeer, generatedAt } = dash.data;
  const statusRows = Object.entries(byStatus).map(([status, value]) => ({
    key: status,
    label: STATUS_META[status]?.label ?? status,
    value,
    to: `/admin/requests?status=${status}`,
  }));

  return (
    <>
      <PageHeader
        title={hospital?.name ?? 'Hospital dashboard'}
        subtitle={`Submitted requests only · updated ${formatDate(generatedAt)}`}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Open" value={totals.open} detail={`of ${totals.submitted} submitted`} to="/admin/requests" />
        <Stat label="Overdue" value={totals.overdue} detail="past the decision deadline" tone={totals.overdue ? 'critical' : 'neutral'} icon={totals.overdue ? '⚠' : null} to="/admin/requests?overdue=true" />
        <Stat label="Due in 24h" value={totals.dueSoon} detail="decision due soon" tone={totals.dueSoon ? 'warning' : 'neutral'} icon={totals.dueSoon ? '⏱' : null} />
        <Stat label="Approval rate" value={pct(totals.approvalRate)} detail={`${totals.approved} approved · ${totals.refused} refused`} />
        <Stat label="Time to decision" value={hours(totals.avgDecisionHours)} detail="average, first decision" />
        <Stat label="Decided late" value={totals.decidedLate} detail="decision after the deadline" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Requests by status">
          <BarList rows={statusRows} />
        </Card>
        <div className="space-y-6">
          <Card title="Denial reasons">
            <BarList rows={denialReasons.map((d) => ({ key: d.reasonCode, label: d.label, value: d.count }))} emptyText="No denials yet." />
          </Card>
          <Card title="Peer-to-peer reviews">
            {peerToPeer.requested === 0 ? (
              <p className="text-sm text-slate-500">None requested yet.</p>
            ) : (
              <p className="text-sm text-slate-700">
                <span className="text-2xl font-semibold tabular-nums text-slate-900">{pct(peerToPeer.overturnRate)}</span> overturned ·{' '}
                {peerToPeer.overturned} overturned, {peerToPeer.upheld} upheld, {peerToPeer.requested - peerToPeer.overturned - peerToPeer.upheld} waiting
              </p>
            )}
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="By specialty">
          <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-1.5 font-semibold">Specialty</th>
                <th className="py-1.5 pl-3 text-right font-semibold">Total</th>
                <th className="py-1.5 pl-3 text-right font-semibold">Open</th>
                <th className="py-1.5 pl-3 text-right font-semibold">Overdue</th>
                <th className="py-1.5 pl-3 text-right font-semibold">Approved</th>
                <th className="py-1.5 pl-3 text-right font-semibold">Refused</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {bySpecialty.map((s) => (
                <tr key={s.specialty}>
                  <td className="py-2">{s.specialty}</td>
                  <td className="py-2 pl-3 text-right">{s.total}</td>
                  <td className="py-2 pl-3 text-right">{s.open}</td>
                  <td className={`py-2 pl-3 text-right ${s.overdue ? 'font-semibold text-red-700' : ''}`}>{s.overdue}</td>
                  <td className="py-2 pl-3 text-right">{s.approved}</td>
                  <td className="py-2 pl-3 text-right">{s.refused}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>

        <Card
          title="Doctors"
          actions={
            !adding && (
              <Button variant="secondary" onClick={() => { setAdding(true); setAdded(null); }}>
                Add doctor
              </Button>
            )
          }
        >
          {adding && (
            <AddDoctorForm
              onCancel={() => setAdding(false)}
              onAdded={(doctor) => {
                setAdding(false);
                setAdded(doctor);
                docs.reload();
              }}
            />
          )}
          {added && (
            <p role="status" className="mb-4 rounded-md bg-teal-50 px-4 py-3 text-sm text-teal-800">
              {added.name} was added. They can sign in as <strong>{added.email}</strong> with the temporary password you set.
            </p>
          )}
          <ErrorBanner error={docs.error} onRetry={docs.reload} />
          {docs.data && (
            <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-1.5 font-semibold">Doctor</th>
                  <th className="py-1.5 pl-3 text-right font-semibold">Total</th>
                  <th className="py-1.5 pl-3 text-right font-semibold">Open</th>
                  <th className="py-1.5 pl-3 text-right font-semibold">Waiting on them</th>
                  <th className="py-1.5 pl-3 text-right font-semibold">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {docs.data.doctors.map((d) => (
                  <tr key={d._id}>
                    <td className="py-2">
                      {d.name}
                      <span className="block text-xs text-slate-500">{d.specialty}</span>
                    </td>
                    <td className="py-2 pl-3 text-right">{d.total}</td>
                    <td className="py-2 pl-3 text-right">{d.open}</td>
                    <td className="py-2 pl-3 text-right">{d.pendingInfo}</td>
                    <td className={`py-2 pl-3 text-right ${d.overdue ? 'font-semibold text-red-700' : ''}`}>{d.overdue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </Card>
      </div>
    </>
  );
}
