// Mirrors server/src/domain/constants.js. Keep the two in sync.

export const ROLES = {
  DOCTOR: 'doctor',
  HOSPITAL_ADMIN: 'hospital_admin',
  REVIEWER: 'reviewer',
  PATIENT: 'patient',
};

export const ROLE_LABELS = {
  doctor: 'Doctor',
  hospital_admin: 'Hospital admin',
  reviewer: 'Plan reviewer',
  patient: 'Patient',
};

// Where each role lands after login.
export const ROLE_HOME = {
  doctor: '/doctor/requests',
  hospital_admin: '/admin/dashboard',
  reviewer: '/reviewer/queue',
  patient: '/patient/authorizations',
};

// label: staff wording · patientLabel: plain language · className: badge colours
export const STATUS_META = {
  DRAFT: { label: 'Draft', patientLabel: 'Being prepared', className: 'bg-slate-100 text-slate-700' },
  SUBMITTED: { label: 'Submitted', patientLabel: 'Sent to your plan', className: 'bg-blue-100 text-blue-800' },
  IN_REVIEW: { label: 'In review', patientLabel: 'Under review', className: 'bg-indigo-100 text-indigo-800' },
  PENDING_INFO: { label: 'Pending info', patientLabel: 'Plan asked for more details', className: 'bg-amber-100 text-amber-800' },
  APPROVED: { label: 'Approved', patientLabel: 'Approved', className: 'bg-green-100 text-green-800' },
  DENIED: { label: 'Denied', patientLabel: 'Not approved yet', className: 'bg-red-100 text-red-800' },
  P2P_REQUESTED: { label: 'P2P requested', patientLabel: 'Your doctor is discussing it with the plan', className: 'bg-purple-100 text-purple-800' },
  DENIAL_UPHELD: { label: 'Denial upheld', patientLabel: 'Not approved', className: 'bg-red-200 text-red-900' },
  APPEAL_FILED: { label: 'Appeal filed', patientLabel: 'Appeal in progress', className: 'bg-orange-100 text-orange-800' },
  WITHDRAWN: { label: 'Withdrawn', patientLabel: 'Withdrawn', className: 'bg-white text-slate-500 ring-1 ring-slate-300' },
};

// Statuses where the plan owes a decision and the deadline clock is running (mirrors the server).
export const CLOCK_RUNNING_STATUSES = ['SUBMITTED', 'IN_REVIEW'];
export const OPEN_STATUSES = ['SUBMITTED', 'IN_REVIEW', 'PENDING_INFO', 'P2P_REQUESTED'];

export const URGENCY_LABELS = { standard: 'Standard (7 days)', urgent: 'Urgent (72 hours)' };

// Timeline wording for each event action.
export const EVENT_LABELS = {
  create: 'Draft created',
  submit: 'Submitted to the plan',
  claim: 'Review started',
  approve: 'Approved',
  deny: 'Denied',
  requestInfo: 'More information requested',
  respond: 'Information sent',
  requestP2P: 'Peer-to-peer review requested',
  p2pOverturn: 'Overturned at peer-to-peer',
  p2pUphold: 'Denial upheld at peer-to-peer',
  withdraw: 'Withdrawn',
  appeal: 'Appeal filed',
};

// Plain-language explanation for patients, one per status.
export const PATIENT_EXPLANATIONS = {
  SUBMITTED: 'Your doctor sent this request to your health plan. The plan must decide by the date shown.',
  IN_REVIEW: 'A clinician at your health plan is reviewing the request now.',
  PENDING_INFO: 'Your plan asked your doctor for more details. Your doctor’s office is handling it.',
  APPROVED: 'Your plan approved this service. Your care team will schedule it with you.',
  DENIED: 'Your plan did not approve this yet. Your doctor can ask to discuss it with a reviewer.',
  P2P_REQUESTED: 'Your doctor asked to discuss the decision directly with a reviewer of the same specialty.',
  DENIAL_UPHELD: 'After discussing it with your doctor, the plan kept its decision. You can appeal.',
  APPEAL_FILED: 'An appeal was filed. Your plan will send you a written decision.',
  WITHDRAWN: 'Your doctor withdrew this request. No decision will be made.',
};

// Matches SPECIALTIES in server/src/domain/constants.js.
export const SPECIALTIES = ['Orthopedics', 'Cardiology', 'Pulmonology'];
