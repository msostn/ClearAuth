import Placeholder from '../../components/Placeholder';

export default function NewRequestPage() {
  return (
    <Placeholder
      title="New request"
      feature="F4, F5, F6"
      todo={[
        'Step 1: patient search (searchPatients), service (getServices), urgency radio',
        'Step 2: diagnosis + clinical justification',
        'Step 3: evidence checklist built from the service requiredEvidence; progress "3 of 4"',
        'Autosave: createRequest on first step, then updateRequest(id, changes)',
        'Step 4: submitRequest(id, crypto.randomUUID()) — keep the same key on retries; disable the button while sending',
        'Show MISSING_EVIDENCE details from the 400 response',
      ]}
    />
  );
}
