import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as api from '../../api';
import useApi from '../../hooks/useApi';
import PatientPicker from '../../components/PatientPicker';
import { Button, Card, ErrorBanner, Field, Loading, PageHeader } from '../../components/ui';
import { URGENCY_LABELS } from '../../constants/workflow';
import { formErrorsFrom } from '../../utils/errors';

const EMPTY = { patient: null, serviceCode: '', urgency: 'standard', diagnosis: '', justification: '', evidence: {} };
const MIN_NOTE = 3;

/**
 * Request body from form state. Sends only notes that belong to the chosen service (notes typed for
 * a previously chosen service are dropped) and that are not empty. The list replaces the saved one.
 */
function toBody(form, service) {
  const keys = new Set(service ? service.requiredEvidence.map((e) => e.key) : []);
  return {
    patientId: form.patient?._id,
    serviceCode: form.serviceCode,
    urgency: form.urgency,
    diagnosis: form.diagnosis.trim() || undefined,
    justification: form.justification.trim() || undefined,
    evidence: Object.entries(form.evidence)
      .filter(([key, note]) => keys.has(key) && note.trim())
      .map(([key, note]) => ({ key, note: note.trim() })),
  };
}

/** Checks done before calling the server, which still checks everything again. */
function validate(form, service, forSubmit) {
  const errors = {};
  if (!form.patient) errors.patient = 'Choose a patient';
  if (!form.serviceCode) errors.serviceCode = 'Choose a service';
  for (const item of service?.requiredEvidence ?? []) {
    const note = form.evidence[item.key]?.trim();
    if (note && note.length < MIN_NOTE) errors[`evidence.${item.key}`] = 'Add a little more detail';
  }
  if (forSubmit && service) {
    for (const item of service.requiredEvidence) {
      if (!form.evidence[item.key]?.trim()) errors[`evidence.${item.key}`] = 'Required before submitting';
    }
    if (!form.justification.trim()) errors.justification = 'Required before submitting';
  }
  return errors;
}

/** Create a new draft (/doctor/requests/new) or edit one (/doctor/requests/:id/edit). */
export default function NewRequestPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState('');
  // Set when this visit created the draft, so later saves update it instead of creating another.
  const [createdId, setCreatedId] = useState(null);
  const draftId = id || createdId;
  // One key per form visit: a retried submit (double click, flaky network) is recognised by the server.
  const idempotencyKey = useRef(crypto.randomUUID());

  const catalog = useApi(() => api.getServices(), []);
  const existing = useApi(() => (id ? api.getRequest(id) : Promise.resolve(null)), [id]);
  const draft = existing.data?.request;

  useEffect(() => {
    if (!draft) return;
    setForm({
      patient: draft.patient,
      serviceCode: draft.serviceCode,
      urgency: draft.urgency,
      diagnosis: draft.diagnosis || '',
      justification: draft.justification || '',
      evidence: Object.fromEntries((draft.evidence || []).map((e) => [e.key, e.note])),
    });
  }, [draft]);

  const services = catalog.data?.services ?? [];
  const service = useMemo(() => services.find((s) => s.code === form.serviceCode), [services, form.serviceCode]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const setNote = (key) => (e) => setForm((f) => ({ ...f, evidence: { ...f.evidence, [key]: e.target.value } }));

  async function save(andSubmit) {
    const found = validate(form, service, andSubmit);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      // Field errors are only linked to their fields (aria-describedby), which screen readers read
      // on focus, not when they appear. The banner is role="alert", so this line is announced.
      const count = Object.keys(found).length;
      setFormError({ message: `Fix the ${count} highlighted field${count > 1 ? 's' : ''} before continuing.` });
      return;
    }

    setBusy(andSubmit ? 'submit' : 'save');
    let draftSaved = false;
    try {
      const body = toBody(form, service);
      const saved = draftId
        ? (await api.updateRequest(draftId, body)).request
        : (await api.createRequest(body)).request;
      setCreatedId(saved._id);
      draftSaved = true;
      if (andSubmit) await api.submitRequest(saved._id, idempotencyKey.current);
      navigate(`/requests/${saved._id}`);
    } catch (err) {
      const { fields, message } = formErrorsFrom(err);
      setErrors(fields);
      // If only the submit step failed, say so: the doctor's edits are not lost.
      setFormError({ message: draftSaved ? `Draft saved, but not submitted: ${message}` : message });
    } finally {
      setBusy('');
    }
  }

  if (catalog.loading || existing.loading) return <Loading />;
  if (catalog.error || existing.error) return <ErrorBanner error={catalog.error || existing.error} />;
  if (draft && draft.status !== 'DRAFT') {
    return (
      <Card>
        <p className="text-sm">
          {draft.requestNo} has been submitted and can no longer be edited.{' '}
          <Link to={`/requests/${draft._id}`} className="text-teal-700 underline">
            Open it
          </Link>
        </p>
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        title={draft ? `Edit draft ${draft.requestNo}` : 'New prior authorization request'}
        subtitle="Save a draft at any time. Every evidence item and the justification are needed to submit."
      />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(true);
        }}
        className="space-y-6"
      >
        <ErrorBanner error={formError} />

        <Card title="Patient and service">
          <div className="grid gap-4 md:grid-cols-2">
            <PatientPicker
              value={form.patient}
              onChange={(patient) => setForm((f) => ({ ...f, patient }))}
              error={errors.patient || errors.patientId}
            />
            <div className="space-y-4">
              <Field label="Service" as="select" name="serviceCode" value={form.serviceCode} onChange={set('serviceCode')} error={errors.serviceCode}>
                <option value="">Choose a service…</option>
                {services.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.specialty})
                  </option>
                ))}
              </Field>
              <fieldset className="text-sm">
                <legend className="font-medium text-slate-700">Urgency</legend>
                <div className="mt-1 flex gap-4">
                  {Object.entries(URGENCY_LABELS).map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2">
                      <input type="radio" name="urgency" value={value} checked={form.urgency === value} onChange={set('urgency')} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </div>
        </Card>

        <Card title="Clinical details">
          <div className="space-y-4">
            <Field label="Diagnosis" name="diagnosis" value={form.diagnosis} onChange={set('diagnosis')} error={errors.diagnosis} hint="ICD-10 code and description, e.g. M17.11 Primary osteoarthritis, right knee" maxLength={200} />
            <Field label="Clinical justification" as="textarea" name="justification" value={form.justification} onChange={set('justification')} error={errors.justification} maxLength={5000} />
          </div>
        </Card>

        <Card title="Evidence">
          {!service && <p className="text-sm text-slate-500">Choose a service to see the evidence the plan expects.</p>}
          {service && (
            <div className="space-y-4">
              <p className="text-sm text-slate-500">
                {service.name} needs {service.requiredEvidence.length} items. Summarise each one; the request cannot be submitted with any missing.
              </p>
              {service.requiredEvidence.map((item) => (
                <Field
                  key={item.key}
                  label={item.label}
                  as="textarea"
                  name={`evidence-${item.key}`}
                  value={form.evidence[item.key] || ''}
                  onChange={setNote(item.key)}
                  error={errors[`evidence.${item.key}`]}
                  maxLength={2000}
                />
              ))}
              {errors.evidence && <p className="text-xs text-red-600">{errors.evidence}</p>}
            </div>
          )}
        </Card>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={Boolean(busy)} onClick={() => save(false)}>
            {busy === 'save' ? 'Saving…' : 'Save draft'}
          </Button>
          <Button type="submit" disabled={Boolean(busy)}>
            {busy === 'submit' ? 'Submitting…' : 'Submit to plan'}
          </Button>
        </div>
      </form>
    </>
  );
}
