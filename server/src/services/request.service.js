// Business logic for prior authorization requests.
// Controllers stay thin: they parse HTTP, call one function here, and send the result.
//
// Functions marked TODO are yours to build (see the PRD roadmap). Each one currently
// throws 501 NOT_IMPLEMENTED so the route exists and the UI can be wired early.

const PriorAuthRequest = require('../models/PriorAuthRequest');
const ApiError = require('../utils/ApiError');
const { ROLES } = require('../domain/constants');
// You will need these while implementing the TODOs:
// const { STATUSES } = require('../domain/constants');
// const { getService } = require('../domain/serviceCatalog');
// const { assertTransition } = require('../domain/transitions');
// const { computeDueAt } = require('../domain/deadlines');
// const { recordEvent } = require('./event.service');
// const Event = require('../models/Event');

/**
 * The MongoDB filter limiting what `user` may see. Used by every read and write.
 * - doctor:         requests they created
 * - hospital_admin: requests at their hospital
 * - reviewer:       anything ever submitted (never drafts)
 * - patient:        their own requests
 */
function scopeFilter(user) {
  switch (user.role) {
    case ROLES.DOCTOR:
      return { doctor: user._id };
    case ROLES.HOSPITAL_ADMIN:
      return { hospital: user.hospital };
    case ROLES.REVIEWER:
      return { submittedAt: { $exists: true } };
    case ROLES.PATIENT:
      return { patient: user._id };
    default:
      throw ApiError.forbidden();
  }
}

/** Loads one request inside the caller's scope; out-of-scope looks exactly like missing (404). */
async function getRequestForUser(user, id) {
  const request = await PriorAuthRequest.findOne({ _id: id, ...scopeFilter(user) });
  if (!request) throw ApiError.notFound('Request not found');
  return request;
}

// ---------------------------------------------------------------------------
// TODO (F14): shape the response per role.
// Patients must NOT receive decision.notes, infoRequest internals, p2p.notes or evidence notes.
// Tip: also attach `availableActions(request, user)` from domain/transitions for the UI.
function toView(_user, request) {
  return request.toJSON();
}

// TODO (Day 1): paginated, role-scoped list.
// - start from scopeFilter(user); add status / overdue filters from query
// - reviewer `queue`: unclaimed = SUBMITTED; mine = IN_REVIEW and assignedReviewer = me;
//   p2p = P2P_REQUESTED
// - sort: overdue first, then dueAt ascending (reviewer), updatedAt desc (others)
// - populate patient/doctor names; return { items, page, limit, total }
async function listRequests(_user, _query) {
  throw ApiError.notImplemented('list requests');
}

// TODO (F4): doctor creates a DRAFT.
// - patient must exist with role patient (else 400)
// - specialty comes from getService(serviceCode), hospital from the doctor
// - recordEvent action 'create' (to: DRAFT)
async function createDraft(_user, _body) {
  throw ApiError.notImplemented('create draft');
}

// TODO (F4): only the owning doctor, only while status is DRAFT (else 409 INVALID_TRANSITION).
// If serviceCode changes, update specialty too.
async function updateDraft(_user, _id, _body) {
  throw ApiError.notImplemented('update draft');
}

// TODO (F5, F6, F7): submit.
// 1. Idempotency: if request.idempotencyKey === key and status is no longer DRAFT,
//    return the request as-is (a retry, not an error).
// 2. assertTransition('submit', request, user)
// 3. Evidence gate: every requiredEvidence key of the service must have a note,
//    else 400 MISSING_EVIDENCE with details = missing keys. Also require justification.
// 4. Set submittedAt, dueAt = computeDueAt(urgency), overdue = false, idempotencyKey.
// 5. Save with an atomic conditional update (see `decide`), then recordEvent.
async function submit(_user, _id, _idempotencyKey) {
  throw ApiError.notImplemented('submit');
}

// TODO (F8): reviewer claims a SUBMITTED request -> IN_REVIEW, assignedReviewer = me.
async function claim(_user, _id) {
  throw ApiError.notImplemented('claim');
}

// TODO (F9, F10): reviewer decision. body.outcome is 'approve' | 'deny' | 'request_info'.
// - map outcome -> action ('approve' | 'deny' | 'requestInfo') and assertTransition
// - only the assigned reviewer may decide (403)
// - ATOMIC: findOneAndUpdate({ _id, status: IN_REVIEW, assignedReviewer: me }, { $set: ... },
//   { new: true }). If it returns null, someone else changed it first -> 409 STATUS_CONFLICT.
//   This is what makes two simultaneous decisions safe without locks or transactions.
// - recordEvent with from/to
async function decide(_user, _id, _body) {
  throw ApiError.notImplemented('decision');
}

// TODO (F11): doctor answers PENDING_INFO -> SUBMITTED; append evidence, restart the clock.
async function respond(_user, _id, _body) {
  throw ApiError.notImplemented('respond to info request');
}

// TODO (F12): doctor requests P2P on a DENIED request.
async function requestP2P(_user, _id, _body) {
  throw ApiError.notImplemented('request P2P');
}

// TODO (F12): same-specialty reviewer records the P2P outcome.
// overturned -> action 'p2pOverturn' (APPROVED); upheld -> 'p2pUphold' (DENIAL_UPHELD).
async function recordP2POutcome(_user, _id, _body) {
  throw ApiError.notImplemented('P2P outcome');
}

// TODO (F16): doctor withdraws from DRAFT or PENDING_INFO.
async function withdraw(_user, _id) {
  throw ApiError.notImplemented('withdraw');
}

// TODO (F17, stretch): doctor files an appeal after DENIAL_UPHELD.
async function appeal(_user, _id) {
  throw ApiError.notImplemented('appeal');
}

// TODO (F13): events for a request the user can see, newest first, actor name populated.
async function listEvents(_user, _id) {
  throw ApiError.notImplemented('list events');
}

module.exports = {
  scopeFilter,
  getRequestForUser,
  toView,
  listRequests,
  createDraft,
  updateDraft,
  submit,
  claim,
  decide,
  respond,
  requestP2P,
  recordP2POutcome,
  withdraw,
  appeal,
  listEvents,
};
