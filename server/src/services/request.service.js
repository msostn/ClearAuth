// Business logic for prior authorization requests.
// Controllers stay thin: they parse HTTP, call one function here, and send the result.
//
// Functions still marked TODO belong to Phase 2. Each throws 501 NOT_IMPLEMENTED so the
// route exists and the UI can be wired early.

const PriorAuthRequest = require('../models/PriorAuthRequest');
const User = require('../models/User');
const Event = require('../models/Event');
// Not used directly, but populate('hospital') needs the model registered. Tests load it via
// the factories, so without this line they pass while the real server returns 500.
require('../models/Hospital');
const ApiError = require('../utils/ApiError');
const { ROLES, STATUSES } = require('../domain/constants');
const { getService } = require('../domain/serviceCatalog');
const { availableActions } = require('../domain/transitions');
const { recordEvent } = require('./event.service');
// Needed in Phase 2:
// const { assertTransition } = require('../domain/transitions');
// const { computeDueAt } = require('../domain/deadlines');

// Referenced users and hospital shown in every view (names only, never password hashes).
const VIEW_POPULATE = [
  { path: 'patient', select: 'name memberId' },
  { path: 'doctor', select: 'name specialty' },
  { path: 'assignedReviewer', select: 'name specialty organization' },
  { path: 'hospital', select: 'name' },
];

// Reviewer actions that only the reviewer who claimed the request may take.
const ASSIGNED_REVIEWER_ACTIONS = new Set(['approve', 'requestInfo', 'deny']);

/** The id of a reference, whether it is populated ({ _id, name }) or a bare ObjectId. */
const idOf = (ref) => (ref && ref._id ? ref._id : ref);
const sameId = (a, b) => Boolean(a && b) && String(idOf(a)) === String(idOf(b));

/**
 * The MongoDB filter limiting what `user` may see. Used by every read and write.
 * - doctor:         requests they created
 * - hospital_admin: requests at their hospital once submitted (drafts are the doctor's working notes)
 * - reviewer:       anything ever submitted (never drafts)
 * - patient:        their own requests once submitted (never drafts)
 */
function scopeFilter(user) {
  switch (user.role) {
    case ROLES.DOCTOR:
      return { doctor: user._id };
    case ROLES.HOSPITAL_ADMIN:
      return { hospital: user.hospital, submittedAt: { $exists: true } };
    case ROLES.REVIEWER:
      return { submittedAt: { $exists: true } };
    case ROLES.PATIENT:
      return { patient: user._id, submittedAt: { $exists: true } };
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
// Views

/**
 * Workflow actions `user` can take on `request` right now, for the UI's action panel.
 * Starts from the transitions map, then removes reviewer decisions on requests
 * claimed by someone else.
 */
function actionsFor(user, request) {
  return availableActions(request, user).filter(
    (action) => !ASSIGNED_REVIEWER_ACTIONS.has(action) || sameId(request.assignedReviewer, user._id),
  );
}

/**
 * Shapes a plain (populated) request object for `user`.
 * Patients get a plain-language subset: no clinical evidence, justification, reviewer notes,
 * criteria or reviewer identity. Nobody gets the idempotency key.
 */
function shape(user, obj) {
  const view = { ...obj };
  delete view.__v;
  delete view.idempotencyKey;

  const service = getService(view.serviceCode);
  view.serviceName = service ? service.name : view.serviceCode;
  view.availableActions = actionsFor(user, obj);

  if (user.role === ROLES.PATIENT) {
    delete view.justification;
    delete view.evidence;
    delete view.infoRequest;
    delete view.assignedReviewer;
    if (view.decision) view.decision = { outcome: view.decision.outcome, reasonCode: view.decision.reasonCode, at: view.decision.at };
    if (view.p2p) view.p2p = { requestedAt: view.p2p.requestedAt, outcome: view.p2p.outcome, at: view.p2p.at };
  }
  return view;
}

/** Populates and shapes one request document for `user`. */
async function toView(user, request) {
  await request.populate(VIEW_POPULATE);
  return shape(user, request.toObject());
}

// ---------------------------------------------------------------------------
// Reads

/**
 * Paginated, role-scoped list.
 * Reviewers can pick a queue: unclaimed (SUBMITTED), mine (IN_REVIEW, claimed by me) or
 * p2p (P2P_REQUESTED). A queue sets the status, so it takes precedence over `status`.
 */
async function listRequests(user, query) {
  const isReviewer = user.role === ROLES.REVIEWER;
  const filter = { ...scopeFilter(user) };

  if (query.status) filter.status = query.status;
  if (query.overdue) filter.overdue = query.overdue === 'true';
  if (query.specialty) filter.specialty = query.specialty;

  if (query.queue) {
    if (!isReviewer) throw ApiError.badRequest('VALIDATION_ERROR', 'The queue filter is only for reviewers');
    if (query.queue === 'unclaimed') filter.status = STATUSES.SUBMITTED;
    if (query.queue === 'mine') Object.assign(filter, { status: STATUSES.IN_REVIEW, assignedReviewer: user._id });
    if (query.queue === 'p2p') filter.status = STATUSES.P2P_REQUESTED;
  }

  // Reviewers work deadline-first; everyone else sees the most recently changed first.
  const sort = isReviewer ? { overdue: -1, dueAt: 1, _id: 1 } : { updatedAt: -1, _id: 1 };
  const { page, limit } = query;

  const [docs, total] = await Promise.all([
    PriorAuthRequest.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(VIEW_POPULATE)
      .lean(),
    PriorAuthRequest.countDocuments(filter),
  ]);

  return {
    items: docs.map((doc) => shape(user, doc)),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

/** Events for a request the user can see, newest first. Patients do not get event details. */
async function listEvents(user, id) {
  await getRequestForUser(user, id); // scope check: 404 if not visible
  const events = await Event.find({ request: id })
    .sort({ at: -1, _id: -1 })
    .populate('actor', 'name role specialty')
    .lean();
  return user.role === ROLES.PATIENT ? events.map(({ meta, ...rest }) => rest) : events;
}

// ---------------------------------------------------------------------------
// Drafts

async function findPatientOrThrow(patientId) {
  const patient = await User.findOne({ _id: patientId, role: ROLES.PATIENT }).select('_id').lean();
  if (!patient) throw ApiError.badRequest('INVALID_PATIENT', 'Patient not found');
  return patient;
}

/**
 * Keeps one note per evidence key (last one wins) and rejects keys the service does not define,
 * so a typo can never satisfy the evidence check by accident.
 */
function normalizeEvidence(service, evidence = []) {
  const allowed = new Set(service.requiredEvidence.map((e) => e.key));
  const unknown = evidence.map((e) => e.key).filter((key) => !allowed.has(key));
  if (unknown.length) {
    throw ApiError.badRequest('UNKNOWN_EVIDENCE', `Evidence keys not defined for ${service.name}`, [...new Set(unknown)]);
  }
  const byKey = new Map(evidence.map((e) => [e.key, e]));
  return [...byKey.values()];
}

/** The catalog entry for `code`. The route validator already limits codes; this guards direct callers. */
function serviceOrThrow(code) {
  const service = getService(code);
  if (!service) throw ApiError.badRequest('UNKNOWN_SERVICE', `Unknown service code: ${code}`);
  return service;
}

/**
 * Creates a request, retrying if its random requestNo collides with an existing one.
 * requestNo has 16.7M values, so collisions become likely after roughly 10k requests;
 * without a retry the doctor would see a confusing 409 DUPLICATE on a field they never sent.
 */
async function createWithUniqueRequestNo(fields, attempts = 3) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await PriorAuthRequest.create(fields); // a new requestNo is generated on every call
    } catch (err) {
      const requestNoClash = err.code === 11000 && err.keyPattern && err.keyPattern.requestNo;
      if (!requestNoClash || attempt >= attempts) throw err;
    }
  }
}

/** Doctor creates a DRAFT for one of the seeded patients. */
async function createDraft(user, body) {
  const patient = await findPatientOrThrow(body.patientId);
  const service = serviceOrThrow(body.serviceCode);

  const request = await createWithUniqueRequestNo({
    patient: patient._id,
    doctor: user._id,
    hospital: user.hospital,
    serviceCode: service.code,
    specialty: service.specialty,
    urgency: body.urgency,
    diagnosis: body.diagnosis,
    justification: body.justification,
    evidence: normalizeEvidence(service, body.evidence),
    status: STATUSES.DRAFT,
  });

  await recordEvent({ request, actor: user, action: 'create', to: STATUSES.DRAFT });
  return request;
}

/**
 * Edits a DRAFT. Only the owning doctor can reach it (scopeFilter), and only while it is a draft.
 * The update is conditional on status DRAFT, so it cannot overwrite a request that was submitted
 * between our read and our write.
 */
async function updateDraft(user, id, body) {
  const current = await getRequestForUser(user, id);
  if (current.status !== STATUSES.DRAFT) {
    throw ApiError.conflict('INVALID_TRANSITION', `Only drafts can be edited; this request is ${current.status}`);
  }

  const changes = {};
  if (body.patientId) changes.patient = (await findPatientOrThrow(body.patientId))._id;
  for (const field of ['urgency', 'diagnosis', 'justification']) {
    if (body[field] !== undefined) changes[field] = body[field];
  }

  // Changing the service changes the specialty, and evidence must match the new service.
  const service = serviceOrThrow(body.serviceCode || current.serviceCode);
  if (body.serviceCode && body.serviceCode !== current.serviceCode) {
    changes.serviceCode = service.code;
    changes.specialty = service.specialty;
    if (body.evidence === undefined) {
      const allowed = new Set(service.requiredEvidence.map((e) => e.key));
      changes.evidence = current.evidence.filter((e) => allowed.has(e.key));
    }
  }
  if (body.evidence !== undefined) changes.evidence = normalizeEvidence(service, body.evidence);

  const updated = await PriorAuthRequest.findOneAndUpdate(
    { _id: current._id, status: STATUSES.DRAFT },
    { $set: changes },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw ApiError.conflict('STATUS_CONFLICT', 'This request changed while you were editing it');
  return updated;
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
