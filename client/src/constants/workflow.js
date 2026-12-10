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
