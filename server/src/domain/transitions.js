// The workflow as data: every allowed status change, who may make it, and extra rules.
// Anything not listed here is rejected. See the Workflow section of the PRD for the diagram.
const ApiError = require('../utils/ApiError');
const { ROLES, STATUSES: S } = require('./constants');

const TRANSITIONS = Object.freeze({
  submit: { from: [S.DRAFT], to: S.SUBMITTED, role: ROLES.DOCTOR },
  claim: { from: [S.SUBMITTED], to: S.IN_REVIEW, role: ROLES.REVIEWER },
  approve: { from: [S.IN_REVIEW], to: S.APPROVED, role: ROLES.REVIEWER },
  requestInfo: { from: [S.IN_REVIEW], to: S.PENDING_INFO, role: ROLES.REVIEWER },
  deny: { from: [S.IN_REVIEW], to: S.DENIED, role: ROLES.REVIEWER, sameSpecialty: true },
  respond: { from: [S.PENDING_INFO], to: S.SUBMITTED, role: ROLES.DOCTOR },
  requestP2P: { from: [S.DENIED], to: S.P2P_REQUESTED, role: ROLES.DOCTOR },
  p2pOverturn: { from: [S.P2P_REQUESTED], to: S.APPROVED, role: ROLES.REVIEWER, sameSpecialty: true },
  p2pUphold: { from: [S.P2P_REQUESTED], to: S.DENIAL_UPHELD, role: ROLES.REVIEWER, sameSpecialty: true },
  withdraw: { from: [S.DRAFT, S.PENDING_INFO], to: S.WITHDRAWN, role: ROLES.DOCTOR },
  appeal: { from: [S.DENIAL_UPHELD], to: S.APPEAL_FILED, role: ROLES.DOCTOR },
});

/**
 * Checks that `user` may perform `action` on `request` right now.
 * Pure function: no database access, so it is easy to unit test.
 * @returns the transition rule ({ from, to, role, sameSpecialty })
 * @throws ApiError 403 FORBIDDEN_ROLE | 409 INVALID_TRANSITION | 403 SPECIALTY_MISMATCH
 */
function assertTransition(action, request, user) {
  const rule = TRANSITIONS[action];
  if (!rule) throw new Error(`Unknown workflow action: ${action}`);

  if (user.role !== rule.role) {
    throw ApiError.forbidden('FORBIDDEN_ROLE', `Only a ${rule.role} can ${action}`);
  }

  if (!rule.from.includes(request.status)) {
    throw ApiError.conflict(
      'INVALID_TRANSITION',
      `Cannot ${action} a request that is ${request.status}`,
      { action, currentStatus: request.status, allowedFrom: rule.from },
    );
  }

  if (rule.sameSpecialty && user.specialty !== request.specialty) {
    throw ApiError.forbidden(
      'SPECIALTY_MISMATCH',
      `Only a ${request.specialty} reviewer can ${action} this request`,
    );
  }

  return rule;
}

/** Actions `user` could take on `request` now — handy for the UI's action panel. */
function availableActions(request, user) {
  return Object.keys(TRANSITIONS).filter((action) => {
    try {
      assertTransition(action, request, user);
      return true;
    } catch {
      return false;
    }
  });
}

module.exports = { TRANSITIONS, assertTransition, availableActions };
