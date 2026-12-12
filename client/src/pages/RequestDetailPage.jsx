import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as api from '../api';
import useApi from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import DeadlineChip from '../components/DeadlineChip';
import ActionPanel from '../components/ActionPanel';
import Timeline from '../components/Timeline';
import { Card, ErrorBanner, Loading, formatDate } from '../components/ui';
import { CLOCK_RUNNING_STATUSES, PATIENT_EXPLANATIONS, ROLE_HOME, ROLES, URGENCY_LABELS } from '../constants/workflow';

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="col-span-2 text-slate-800">{children || '—'}</dd>
    </div>
  );
}

function Quote({ children }) {
  return <p className="whitespace-pre-line rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">{children}</p>;
}

export default function RequestDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const isPatient = user.role === ROLES.PATIENT;
  // Bumped after every action so the timeline reloads with the request.
  const [version, setVersion] = useState(0);
  // Shown above the action panel after a conflict ("someone else changed this request").
  const [notice, setNotice] = useState(null);

  const req = useApi(() => api.getRequest(id), [id, version]);
  const events = useApi(() => api.getRequestEvents(id), [id, version]);
  const catalog = useApi(() => api.getServices(), []);
  const reasonsApi = useApi(() => api.getDenialReasons(), []);
  const reasons = reasonsApi.data?.reasons ?? [];
  const reasonLabel = (code) => reasons.find((r) => r.code === code)?.label ?? code;

  const onDone = useCallback((_updated, message) => {
    setNotice(message);
    setVersion((v) => v + 1);
  }, []);

  if (req.loading && !req.data) return <Loading />;
  if (req.error) {
    return (
      <div className="space-y-3">
        <ErrorBanner error={req.error.status === 404 ? { message: 'This request does not exist or you do not have access to it.' } : req.error} />
        <Link to={ROLE_HOME[user.role]} className="text-sm text-teal-700 underline">
          Back to your list
        </Link>
      </div>
    );
  }

  const r = req.data.request;
  const service = catalog.data?.services.find((s) => s.code === r.serviceCode);
  const labelFor = (key) => service?.requiredEvidence.find((e) => e.key === key)?.label ?? key;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to={ROLE_HOME[user.role]} className="text-sm text-teal-700 hover:underline">
            ← Back
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">
            {r.serviceName} <span className="text-base font-normal text-slate-500">{r.requestNo}</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={r.status} audience={isPatient ? 'patient' : 'staff'} />
          <DeadlineChip dueAt={r.dueAt} status={r.status} />
        </div>
      </div>

      {isPatient && PATIENT_EXPLANATIONS[r.status] && (
        <p className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">{PATIENT_EXPLANATIONS[r.status]}</p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Summary">
            <dl className="divide-y divide-slate-100">
              <Row label="Patient">{r.patient && `${r.patient.name} · ${r.patient.memberId}`}</Row>
              <Row label="Doctor">{r.doctor?.name}</Row>
              <Row label="Hospital">{r.hospital?.name}</Row>
              <Row label="Specialty">{r.specialty}</Row>
              <Row label="Urgency">{URGENCY_LABELS[r.urgency]}</Row>
              {!isPatient && <Row label="Diagnosis">{r.diagnosis}</Row>}
              <Row label="Submitted">{r.submittedAt && formatDate(r.submittedAt)}</Row>
              {/* Patients see the deadline only while a decision is still owed; staff keep it as a record. */}
              {(!isPatient || CLOCK_RUNNING_STATUSES.includes(r.status)) && (
                <Row label="Decision due">{r.dueAt && formatDate(r.dueAt)}</Row>
              )}
              {!isPatient && <Row label="Reviewer">{r.assignedReviewer && `${r.assignedReviewer.name} · ${r.assignedReviewer.specialty}`}</Row>}
            </dl>
          </Card>

          {!isPatient && (
            <Card title="Clinical justification and evidence">
              {r.justification ? <Quote>{r.justification}</Quote> : <p className="text-sm text-slate-500">No justification yet.</p>}
              <ul className="mt-4 space-y-3">
                {(service?.requiredEvidence ?? []).map((item) => {
                  const given = r.evidence?.find((e) => e.key === item.key);
                  return (
                    <li key={item.key} className="text-sm">
                      <p className="font-medium text-slate-700">
                        {given ? '✓' : '✗'} {item.label}
                        {!given && <span className="ml-2 text-xs font-normal text-red-600">Missing</span>}
                      </p>
                      {given && <p className="mt-0.5 text-slate-600">{given.note}</p>}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {!isPatient && r.infoRequest && (
            <Card title="Information request">
              <p className="text-xs text-slate-500">Plan asked · {formatDate(r.infoRequest.at)}</p>
              <Quote>{r.infoRequest.message}</Quote>
              {r.infoRequest.response && (
                <>
                  <p className="mt-3 text-xs text-slate-500">Doctor answered · {formatDate(r.infoRequest.respondedAt)}</p>
                  <Quote>{r.infoRequest.response}</Quote>
                </>
              )}
            </Card>
          )}

          {r.decision && (
            <Card title="Plan decision">
              <p className="text-sm font-medium text-slate-800">
                {r.decision.outcome === 'approved' ? 'Approved' : `Denied: ${reasonLabel(r.decision.reasonCode)}`}
                <span className="ml-2 text-xs font-normal text-slate-500">{formatDate(r.decision.at)}</span>
              </p>
              {r.decision.criteria && <p className="mt-2 text-sm text-slate-600">Criteria: {r.decision.criteria}</p>}
              {r.decision.notes && <div className="mt-2"><Quote>{r.decision.notes}</Quote></div>}
            </Card>
          )}

          {r.p2p && (
            <Card title="Peer-to-peer review">
              {r.p2p.reason && <Quote>{r.p2p.reason}</Quote>}
              <p className="mt-2 text-sm text-slate-600">Requested {formatDate(r.p2p.requestedAt)}</p>
              {r.p2p.outcome && (
                <p className="mt-2 text-sm font-medium text-slate-800">
                  {r.p2p.outcome === 'overturned' ? 'Overturned: approved after discussion' : 'Denial upheld after discussion'}
                  <span className="ml-2 text-xs font-normal text-slate-500">{formatDate(r.p2p.at)}</span>
                </p>
              )}
              {r.p2p.notes && <div className="mt-2"><Quote>{r.p2p.notes}</Quote></div>}
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {!isPatient && (
            <Card title="Next step">
              {notice && (
                <p role="status" className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {notice}
                </p>
              )}
              <ActionPanel key={`${r.status}-${version}`} request={r} services={catalog.data?.services} reasons={reasons} onDone={onDone} />
            </Card>
          )}
          <Card title="Timeline">
            <ErrorBanner error={events.error} onRetry={events.reload} />
            {events.data && <Timeline events={events.data.events} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
