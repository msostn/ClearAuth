// Services that need prior authorization, with the evidence a reviewer expects.
// Kept as a static file: it changes with policy, not with user activity, and needs no queries.
// Evidence lists are simplified for a demo and are not real clinical policy.

const SERVICES = Object.freeze([
  {
    code: 'MRI_LUMBAR',
    name: 'MRI Lumbar Spine',
    specialty: 'Orthopedics',
    requiredEvidence: [
      { key: 'conservative_therapy', label: '6+ weeks of conservative therapy notes' },
      { key: 'physical_exam', label: 'Physical exam findings' },
      { key: 'symptom_duration', label: 'Symptom duration' },
      { key: 'prior_xray', label: 'Prior X-ray report' },
    ],
  },
  {
    code: 'TKA',
    name: 'Total Knee Replacement',
    specialty: 'Orthopedics',
    requiredEvidence: [
      { key: 'xray_oa', label: 'X-ray showing osteoarthritis' },
      { key: 'failed_conservative', label: '3+ months of failed conservative therapy' },
      { key: 'functional_score', label: 'Functional score' },
    ],
  },
  {
    code: 'NUC_STRESS',
    name: 'Nuclear Cardiac Stress Test',
    specialty: 'Cardiology',
    requiredEvidence: [
      { key: 'resting_ecg', label: 'Resting ECG result' },
      { key: 'symptoms', label: 'Symptom description' },
      { key: 'risk_factors', label: 'Cardiac risk factors' },
    ],
  },
  {
    code: 'PSG',
    name: 'Sleep Study (Polysomnography)',
    specialty: 'Pulmonology',
    requiredEvidence: [
      { key: 'stop_bang', label: 'STOP-BANG score' },
      { key: 'symptom_history', label: 'Symptom history' },
    ],
  },
]);

const getService = (code) => SERVICES.find((s) => s.code === code) || null;

module.exports = { SERVICES, getService };
