// Single source of truth for enums used by models, validators and business rules.

const ROLES = Object.freeze({
  DOCTOR: 'doctor',
  HOSPITAL_ADMIN: 'hospital_admin',
  REVIEWER: 'reviewer',
  PATIENT: 'patient',
});

const STATUSES = Object.freeze({
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  IN_REVIEW: 'IN_REVIEW',
  PENDING_INFO: 'PENDING_INFO',
  APPROVED: 'APPROVED',
  DENIED: 'DENIED',
  P2P_REQUESTED: 'P2P_REQUESTED',
  DENIAL_UPHELD: 'DENIAL_UPHELD',
  APPEAL_FILED: 'APPEAL_FILED',
  WITHDRAWN: 'WITHDRAWN',
});

// Statuses where the plan owes a decision, so the deadline clock is running.
const CLOCK_RUNNING_STATUSES = Object.freeze([STATUSES.SUBMITTED, STATUSES.IN_REVIEW]);

// Still waiting on someone: the plan (SUBMITTED, IN_REVIEW, P2P_REQUESTED) or the doctor (PENDING_INFO).
// "Overdue" in lists and on the dashboard means open AND past the deadline; a request decided late
// keeps overdue: true as a record, but is no longer overdue in that sense.
const OPEN_STATUSES = Object.freeze([STATUSES.SUBMITTED, STATUSES.IN_REVIEW, STATUSES.PENDING_INFO, STATUSES.P2P_REQUESTED]);

const URGENCY = Object.freeze({ STANDARD: 'standard', URGENT: 'urgent' });

const SPECIALTIES = Object.freeze(['Orthopedics', 'Cardiology', 'Pulmonology']);

const DENIAL_REASONS = Object.freeze({
  NOT_MEDICALLY_NECESSARY: 'Not medically necessary',
  INSUFFICIENT_DOCUMENTATION: 'Insufficient documentation',
  NOT_COVERED: 'Not a covered benefit',
  EXPERIMENTAL: 'Experimental or investigational',
  OUT_OF_NETWORK: 'Out of network',
});

module.exports = {
  ROLES,
  STATUSES,
  CLOCK_RUNNING_STATUSES,
  OPEN_STATUSES,
  URGENCY,
  SPECIALTIES,
  DENIAL_REASONS,
};
