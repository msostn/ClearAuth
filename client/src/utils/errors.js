/**
 * Turns an API error into { fields, message } for a form.
 * - VALIDATION_ERROR / EMAIL_TAKEN details: [{ field: 'body.justification', message }] -> fields.justification
 * - MISSING_EVIDENCE details: [{ key, label }] -> fields['evidence.<key>'] (or fields.justification)
 * Anything else becomes the form-level message.
 */
export function formErrorsFrom(err) {
  const fields = {};
  if (['VALIDATION_ERROR', 'EMAIL_TAKEN'].includes(err?.code) && Array.isArray(err.details)) {
    for (const { field, message } of err.details) {
      const path = field.replace(/^body\./, '');
      const evidence = path.match(/^evidence\.(\d+)/);
      fields[evidence ? 'evidence' : path] = message;
    }
  }
  if (err?.code === 'MISSING_EVIDENCE' && Array.isArray(err.details)) {
    for (const { key } of err.details) {
      fields[key === 'justification' ? 'justification' : `evidence.${key}`] = 'Required before submitting';
    }
  }
  return { fields, message: err?.message || 'Something went wrong' };
}
