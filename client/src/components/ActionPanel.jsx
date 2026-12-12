import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../api';
import { Button, ErrorBanner, Field } from './ui';
import { formErrorsFrom } from '../utils/errors';

// What the request is waiting for when the current user has nothing to do.
const WAITING = {
  DRAFT: 'Not submitted yet.',
  SUBMITTED: 'Waiting for a plan reviewer to start the review.',
  IN_REVIEW: 'A plan reviewer is reviewing this request.',
  PENDING_INFO: 'Waiting for the doctor to send the requested information.',
  DENIED: 'Denied. The doctor can ask for a peer-to-peer review.',
  P2P_REQUESTED: 'Waiting for a reviewer of the same specialty to record the peer-to-peer outcome.',
  APPROVED: 'Closed: approved.',
  DENIAL_UPHELD: 'Denial upheld. The doctor can file an appeal.',
  APPEAL_FILED: 'Closed in ClearAuth: the appeal continues with the plan.',
  WITHDRAWN: 'Closed: withdrawn.',
};

/** Runs one API call, reports field errors, and hands the updated request to `onDone`. */
function useAction(onDone) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fields, setFields] = useState({});

  async function run(call) {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const { request } = await call();
      onDone(request, null);
    } catch (err) {
      const mapped = formErrorsFrom(err);
      // Someone else changed the request first: reload so the panel matches reality, and let the
      // page show the notice (this panel is remounted by the reload, so its own state would be lost).
      if (['STATUS_CONFLICT', 'INVALID_TRANSITION'].includes(err.code)) {
        onDone(null, `${mapped.message} The request has been reloaded.`);
        return;
      }
      setFields(mapped.fields);
      setError({ message: mapped.message });
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, fields, run };
}

/** A button that asks "Are you sure?" inline before running. */
function ConfirmButton({ label, confirmText, variant = 'secondary', onConfirm, busy }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button variant={variant} disabled={busy} onClick={() => setAsking(true)} className="w-full">
        {label}
      </Button>
    );
  }
  return (
    <div className="rounded-md border border-slate-200 p-3 text-sm">
      <p>{confirmText}</p>
      <div className="mt-2 flex gap-2">
        <Button variant={variant === 'secondary' ? 'primary' : variant} disabled={busy} onClick={onConfirm}>
          Yes, {label.toLowerCase()}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// Shown when a radio group was left empty. role="alert" so screen readers hear it at once.
const ChoiceError = ({ children }) => (
  <p role="alert" className="mt-1 text-xs text-red-600">
    {children}
  </p>
);

function DecisionForm({ request, reasons, action }) {
  const allowed = request.availableActions;
  const options = [
    allowed.includes('approve') && ['approve', 'Approve'],
    allowed.includes('requestInfo') && ['request_info', 'Ask for more information'],
    allowed.includes('deny') && ['deny', 'Deny'],
  ].filter(Boolean);
  // Nothing is preselected: approval needs no notes, so a default of "Approve" would let one
  // stray click decide a request. The reviewer must pick.
  const [outcome, setOutcome] = useState('');
  const [missingChoice, setMissingChoice] = useState(false);
  const [form, setForm] = useState({ notes: '', reasonCode: '', criteria: '', message: '' });
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const choose = (value) => {
    setOutcome(value);
    setMissingChoice(false);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!outcome) {
      setMissingChoice(true);
      return;
    }
    const body =
      outcome === 'approve'
        ? { outcome, ...(form.notes.trim() && { notes: form.notes.trim() }) }
        : outcome === 'deny'
          ? { outcome, reasonCode: form.reasonCode, criteria: form.criteria, notes: form.notes }
          : { outcome, message: form.message };
    action.run(() => api.decideRequest(request._id, body));
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Decision</legend>
        <div className="mt-1 space-y-1 text-sm">
          {options.map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="outcome" value={value} checked={outcome === value} onChange={() => choose(value)} />
              {label}
            </label>
          ))}
        </div>
        {missingChoice && <ChoiceError>Choose a decision</ChoiceError>}
        {!allowed.includes('deny') && (
          <p className="mt-2 text-xs text-slate-500">
            Only a {request.specialty} reviewer can deny this request.
          </p>
        )}
      </fieldset>

      {outcome === 'approve' && <Field label="Notes (optional)" as="textarea" name="notes" value={form.notes} onChange={set('notes')} error={action.fields.notes} />}
      {outcome === 'request_info' && (
        <Field label="What do you need?" as="textarea" name="message" value={form.message} onChange={set('message')} error={action.fields.message} hint="Sent to the doctor. The deadline clock pauses until they answer." />
      )}
      {outcome === 'deny' && (
        <>
          <Field label="Reason" as="select" name="reasonCode" value={form.reasonCode} onChange={set('reasonCode')} error={action.fields.reasonCode}>
            <option value="">Choose a reason…</option>
            {reasons.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </Field>
          <Field label="Criteria applied" name="criteria" value={form.criteria} onChange={set('criteria')} error={action.fields.criteria} hint="The policy or guideline used, e.g. Plan imaging policy 4.2" />
          <Field label="Explanation for the doctor" as="textarea" name="notes" value={form.notes} onChange={set('notes')} error={action.fields.notes} />
        </>
      )}
      <Button type="submit" variant={outcome === 'deny' ? 'danger' : 'primary'} disabled={action.busy} className="w-full">
        {action.busy ? 'Saving…' : (options.find(([v]) => v === outcome)?.[1] ?? 'Record decision')}
      </Button>
    </form>
  );
}

function TextForm({ label, hint, buttonLabel, field = 'message', onSubmit, check = () => true, action, children }) {
  const [text, setText] = useState('');
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (check()) onSubmit(text);
      }}
      className="space-y-3"
    >
      {children}
      <Field label={label} as="textarea" name={field} value={text} onChange={(e) => setText(e.target.value)} error={action.fields[field]} hint={hint} />
      <Button type="submit" disabled={action.busy} className="w-full">
        {action.busy ? 'Saving…' : buttonLabel}
      </Button>
    </form>
  );
}

function RespondForm({ request, services, action }) {
  const service = services.find((s) => s.code === request.serviceCode);
  const [key, setKey] = useState('');
  const [note, setNote] = useState('');
  return (
    <TextForm
      label="Your answer"
      buttonLabel="Send to the plan"
      hint="The request goes back to the review queue and the deadline restarts."
      action={action}
      onSubmit={(message) =>
        action.run(() =>
          api.respondToInfo(request._id, { message, ...(key && note.trim() && { evidence: [{ key, note: note.trim() }] }) }),
        )
      }
    >
      {service && (
        <div className="space-y-2 rounded-md bg-slate-50 p-3">
          <Field label="Update an evidence item (optional)" as="select" name="evidenceKey" value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="">No evidence change</option>
            {service.requiredEvidence.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </Field>
          {key && <Field label="New note" as="textarea" name="evidenceNote" value={note} onChange={(e) => setNote(e.target.value)} error={action.fields.evidence} />}
        </div>
      )}
    </TextForm>
  );
}

function P2POutcomeForm({ request, action }) {
  const [outcome, setOutcome] = useState(''); // no default, for the same reason as DecisionForm
  const [missingChoice, setMissingChoice] = useState(false);
  const choose = (value) => {
    setOutcome(value);
    setMissingChoice(false);
  };
  return (
    <TextForm
      label="Call notes"
      field="notes"
      buttonLabel="Record outcome"
      action={action}
      check={() => {
        setMissingChoice(!outcome);
        return Boolean(outcome);
      }}
      onSubmit={(notes) => action.run(() => api.recordP2POutcome(request._id, { outcome, notes }))}
    >
      <fieldset className="text-sm">
        <legend className="font-medium text-slate-700">Outcome of the peer-to-peer call</legend>
        <label className="mt-1 flex items-center gap-2">
          <input type="radio" name="p2pOutcome" checked={outcome === 'overturned'} onChange={() => choose('overturned')} />
          Overturn: approve the request
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="p2pOutcome" checked={outcome === 'upheld'} onChange={() => choose('upheld')} />
          Uphold the denial
        </label>
        {missingChoice && <ChoiceError>Choose the outcome of the call</ChoiceError>}
      </fieldset>
    </TextForm>
  );
}

/**
 * The actions this user can take now. It shows only what the server lists in
 * `request.availableActions`, so the UI never offers an action the server would refuse.
 * `onDone(updated, notice)` is called after a successful action, or with (null, notice) when the
 * request changed underneath us and the page should reload and show `notice`.
 */
export default function ActionPanel({ request, services = [], reasons = [], onDone }) {
  const action = useAction(onDone);
  const submitKey = useRef(crypto.randomUUID());
  const can = (name) => request.availableActions.includes(name);
  const nothing = request.availableActions.length === 0;
  const id = request._id;

  return (
    <div className="space-y-4">
      <ErrorBanner error={action.error} />
      {nothing && <p className="text-sm text-slate-600">{WAITING[request.status]}</p>}

      {can('submit') && (
        <div className="space-y-2">
          <Link to={`/doctor/requests/${id}/edit`} className="block rounded-md border border-slate-300 px-4 py-2 text-center text-sm font-medium text-slate-700 hover:bg-slate-50">
            Edit draft
          </Link>
          <Button className="w-full" disabled={action.busy} onClick={() => action.run(() => api.submitRequest(id, submitKey.current))}>
            {action.busy ? 'Submitting…' : 'Submit to plan'}
          </Button>
        </div>
      )}
      {can('respond') && <RespondForm request={request} services={services} action={action} />}
      {can('requestP2P') && (
        <TextForm
          label="Why should the decision be discussed?"
          field="reason"
          buttonLabel="Request peer-to-peer review"
          hint="A reviewer of the same specialty will discuss the denial with you."
          action={action}
          onSubmit={(reason) => action.run(() => api.requestP2P(id, { reason }))}
        />
      )}
      {can('appeal') && (
        <ConfirmButton label="File appeal" confirmText="File an appeal? The appeal continues with the plan outside ClearAuth." busy={action.busy} onConfirm={() => action.run(() => api.fileAppeal(id))} />
      )}

      {can('claim') && (
        <Button className="w-full" disabled={action.busy} onClick={() => action.run(() => api.claimRequest(id))}>
          {action.busy ? 'Claiming…' : 'Claim for review'}
        </Button>
      )}
      {(can('approve') || can('requestInfo') || can('deny')) && <DecisionForm request={request} reasons={reasons} action={action} />}
      {(can('p2pOverturn') || can('p2pUphold')) && <P2POutcomeForm request={request} action={action} />}

      {can('withdraw') && (
        <ConfirmButton label="Withdraw" variant="danger" confirmText="Withdraw this request? This cannot be undone." busy={action.busy} onConfirm={() => action.run(() => api.withdrawRequest(id))} />
      )}
    </div>
  );
}
