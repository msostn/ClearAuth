import { useState } from 'react';
import * as api from '../api';
import { formErrorsFrom } from '../utils/errors';
import { SPECIALTIES } from '../constants/workflow';
import { Button, ErrorBanner, Field } from './ui';

const EMPTY = { name: '', email: '', specialty: '', password: '' };

// The same rules the server applies, checked first so most mistakes never need a round trip.
function validate(form) {
  const found = {};
  if (form.name.trim().length < 3) found.name = 'Enter the doctor’s full name';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) found.email = 'Enter a valid email';
  if (!form.specialty) found.specialty = 'Choose a specialty';
  if (form.password.length < 10) found.password = 'Use at least 10 characters';
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) found.password = 'Use letters and at least one number';
  return found;
}

/**
 * A hospital admin adds a doctor to their own hospital. The hospital comes from the admin's
 * account on the server, so it is not a field here. The admin sets a temporary password and
 * passes it to the doctor.
 */
export default function AddDoctorForm({ onAdded, onCancel }) {
  const [form, setForm] = useState(EMPTY);
  const [fields, setFields] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(form);
    setFields(found);
    const count = Object.keys(found).length;
    if (count) {
      setError({ message: `Fix the ${count} highlighted field${count > 1 ? 's' : ''} before continuing.` });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { doctor } = await api.createDoctor({ ...form, name: form.name.trim(), email: form.email.trim() });
      onAdded(doctor);
    } catch (err) {
      const mapped = formErrorsFrom(err);
      setFields(mapped.fields);
      setError({ message: mapped.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mb-4 space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4">
      <ErrorBanner error={error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name" id="doctor-name" name="name" value={form.name} onChange={set('name')} error={fields.name} autoComplete="off" />
        <Field label="Email" id="doctor-email" name="email" type="email" value={form.email} onChange={set('email')} error={fields.email} autoComplete="off" />
        <Field label="Specialty" id="doctor-specialty" as="select" name="specialty" value={form.specialty} onChange={set('specialty')} error={fields.specialty}>
          <option value="">Choose a specialty…</option>
          {SPECIALTIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Field>
        <Field
          label="Temporary password"
          id="doctor-password"
          name="password"
          value={form.password}
          onChange={set('password')}
          error={fields.password}
          autoComplete="new-password"
          spellCheck={false}
          hint="Give this to the doctor. At least 10 characters, with letters and a number."
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Adding…' : 'Add doctor'}
        </Button>
      </div>
    </form>
  );
}
