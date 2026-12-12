// Business logic for prior authorization requests.
// Controllers stay thin: they parse HTTP, call one function here, and send the result.

const PriorAuthRequest = require('../models/PriorAuthRequest');
const User = require('../models/User');
const Event = require('../models/Event');
// Not used directly, but populate('hospital') needs the model registered. Tests load it via
// the factories, so without this line they pass while the real server returns 500.
require('../models/Hospital');
const ApiError = require('../utils/ApiError');
const { ROLES, STATUSES, OPEN_STATUSES } = require('../domain/constants');
const { getService } = require('../domain/serviceCatalog');
const { availableActions, assertTransition } = require('../domain/transitions');
const { computeDueAt } = require('../domain/deadlines');
const { recordEvent } = require('./event.service');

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
  // overdue=true: open and past the deadline (matches the dashboard's Overdue count).
  if (query.overdue === 'true') {
    filter.overdue = true;
    if (!query.status) filter.status = { $in: OPEN_STATUSES };
  }
  if (query.overdue === 'false') filter.overdue = false;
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

/**
 * Events for a request the user can see, newest first. Patients do not get event details, and
 * reviewer actions show as "Your health plan" (patients never see which reviewer handled it).
 */
async function listEvents(user, id) {
  await getRequestForUser(user, id); // scope check: 404 if not visible
  const events = await Event.find({ request: id })
    .sort({ at: -1, _id: -1 })
    .populate('actor', 'name role specialty')
    .lean();
  if (user.role !== ROLES.PATIENT) return events;
  return events.map(({ meta, actor, ...rest }) => ({
    ...rest,
    actor: rest.role === ROLES.REVIEWER ? { name: 'Your health plan' } : actor,
  }));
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

// ---------------------------------------------------------------------------
// Workflow actions
//
// Every status change goes through applyTransition, in the same four steps:
//   1. load the request inside the caller's scope (404 if they cannot see it)
//   2. assertTransition: right role, allowed from the current status, same specialty where required
//   3. write with a conditional update that only matches if the status is still the one we read.
//      If someone else changed it in between, nothing is written and we return 409 STATUS_CONFLICT.
//      This makes two simultaneous decisions safe without locks or transactions.
//   4. append exactly one event to the timeline

/**
 * @param {object} user
 * @param {string} id
 * @param {string} action  a key of TRANSITIONS
 * @param {(request) => { set?, unset?, guard?, meta? }} [plan]  builds the update from the current
 *        request; may throw to reject (for example the evidence check). `guard` adds conditions
 *        to the conditional update.
 */
async function applyTransition(user, id, action, plan = () => ({})) {
  const request = await getRequestForUser(user, id);
  const rule = assertTransition(action, request, user);
  const { set = {}, unset, guard = {}, meta } = plan(request);

  const update = { $set: { ...set, status: rule.to } };
  if (unset) update.$unset = Object.fromEntries(unset.map((field) => [field, 1]));

  const updated = await PriorAuthRequest.findOneAndUpdate(
    { _id: request._id, status: request.status, ...guard },
    update,
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) {
    throw ApiError.conflict('STATUS_CONFLICT', 'This request was changed by someone else. Reload and try again.');
  }

  await recordEvent({ request: updated, actor: user, action, from: request.status, to: rule.to, meta });
  return updated;
}

/** Reviewer decisions are only for the reviewer who claimed the request. */
function assertAssignedReviewer(user, request) {
  if (!sameId(request.assignedReviewer, user._id)) {
    throw ApiError.forbidden('NOT_ASSIGNED', 'Only the reviewer who claimed this request can decide it');
  }
}

/** Evidence items and fields the service needs that are still empty, as [{ key, label }]. */
function missingForSubmit(request) {
  const service = serviceOrThrow(request.serviceCode);
  const provided = new Set(request.evidence.filter((e) => e.note && e.note.trim()).map((e) => e.key));
  const missing = service.requiredEvidence
    .filter((e) => !provided.has(e.key))
    .map(({ key, label }) => ({ key, label }));
  if (!request.justification || !request.justification.trim()) {
    missing.push({ key: 'justification', label: 'Clinical justification' });
  }
  return missing;
}

const MAX_IDEMPOTENCY_KEY = 200;

/**
 * Doctor submits a DRAFT. Starts the decision clock (72h urgent, 7 days standard).
 * Idempotent: a retry with the same Idempotency-Key returns the already-submitted request
 * instead of an error, so a double click or a network retry never submits twice.
 */
async function submit(user, id, idempotencyKey) {
  if (idempotencyKey !== undefined && (!idempotencyKey.trim() || idempotencyKey.length > MAX_IDEMPOTENCY_KEY)) {
    throw ApiError.badRequest('VALIDATION_ERROR', `Idempotency-Key must be 1-${MAX_IDEMPOTENCY_KEY} characters`);
  }

  // The key is kept for the life of the request, even after an information-request cycle sends it
  // back to SUBMITTED. A late retry of the original submit therefore gets 200 and the current state,
  // which is the truth: that submit did happen. Clearing the key in respond() would turn the same
  // retry into 409 INVALID_TRANSITION, telling the client its successful submit had failed.
  const replay = async () => {
    if (!idempotencyKey) return null;
    const existing = await getRequestForUser(user, id);
    return existing.idempotencyKey === idempotencyKey && existing.status !== STATUSES.DRAFT ? existing : null;
  };

  const earlier = await replay();
  if (earlier) return earlier;

  try {
    return await applyTransition(user, id, 'submit', (request) => {
      const missing = missingForSubmit(request);
      if (missing.length) {
        throw ApiError.badRequest('MISSING_EVIDENCE', 'Add the missing evidence before submitting', missing);
      }
      const now = new Date();
      const dueAt = computeDueAt(request.urgency, now);
      return {
        set: { submittedAt: now, dueAt, overdue: false, ...(idempotencyKey && { idempotencyKey }) },
        meta: { dueAt },
      };
    });
  } catch (err) {
    // Two identical submits raced: the loser sees STATUS_CONFLICT, but it is the same submission.
    if (err.code === 'STATUS_CONFLICT') {
      const winner = await replay();
      if (winner) return winner;
    }
    // Keys are unique across requests: a client reused one meant for another submission.
    if (err.code === 11000 && err.keyPattern && err.keyPattern.idempotencyKey) {
      throw ApiError.conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for another request');
    }
    throw err;
  }
}

/** Reviewer takes a SUBMITTED request into review. Only one reviewer can win a claim. */
function claim(user, id) {
  return applyTransition(user, id, 'claim', () => ({ set: { assignedReviewer: user._id } }));
}

const DECISION_ACTIONS = { approve: 'approve', deny: 'deny', request_info: 'requestInfo' };

/** Assigned reviewer approves, denies (reason, criteria, notes required) or asks for more information. */
function decide(user, id, body) {
  const action = DECISION_ACTIONS[body.outcome];
  return applyTransition(user, id, action, (request) => {
    assertAssignedReviewer(user, request);
    const guard = { assignedReviewer: user._id };
    const at = new Date();

    if (action === 'requestInfo') {
      return {
        guard,
        set: { infoRequest: { message: body.message, by: user._id, at } },
        meta: { message: body.message },
      };
    }
    const decision =
      action === 'approve'
        ? { outcome: 'approved', notes: body.notes, by: user._id, at }
        : { outcome: 'denied', reasonCode: body.reasonCode, criteria: body.criteria, notes: body.notes, by: user._id, at };
    return { guard, set: { decision }, meta: action === 'deny' ? { reasonCode: body.reasonCode } : undefined };
  });
}

/**
 * Doctor answers an information request. The request goes back to the queue (SUBMITTED, unclaimed)
 * and the decision clock restarts from now, as decided in the PRD. New evidence is merged by key.
 */
function respond(user, id, body) {
  return applyTransition(user, id, 'respond', (request) => {
    const service = serviceOrThrow(request.serviceCode);
    const merged = new Map(request.evidence.map((e) => [e.key, { key: e.key, note: e.note }]));
    for (const item of normalizeEvidence(service, body.evidence)) merged.set(item.key, item);
    const now = new Date();

    return {
      set: {
        'infoRequest.response': body.message,
        'infoRequest.respondedAt': now,
        evidence: [...merged.values()],
        dueAt: computeDueAt(request.urgency, now),
        overdue: false,
      },
      unset: ['assignedReviewer'],
      meta: { evidenceKeys: (body.evidence || []).map((e) => e.key) },
    };
  });
}

/** Doctor asks for a peer-to-peer discussion about a denial. */
function requestP2P(user, id, body) {
  return applyTransition(user, id, 'requestP2P', () => ({
    set: { p2p: { reason: body.reason, requestedAt: new Date() } },
  }));
}

/** A reviewer of the same specialty records the P2P result: overturned -> APPROVED, upheld -> DENIAL_UPHELD. */
function recordP2POutcome(user, id, body) {
  const action = body.outcome === 'overturned' ? 'p2pOverturn' : 'p2pUphold';
  return applyTransition(user, id, action, () => ({
    // Dotted paths keep the doctor's reason and requestedAt.
    set: { 'p2p.outcome': body.outcome, 'p2p.notes': body.notes, 'p2p.by': user._id, 'p2p.at': new Date() },
    meta: { outcome: body.outcome },
  }));
}

/** Doctor withdraws a DRAFT or a request waiting on their information. */
function withdraw(user, id) {
  return applyTransition(user, id, 'withdraw');
}

/** Doctor files an appeal after the denial is upheld. The appeal itself happens outside ClearAuth. */
function appeal(user, id) {
  return applyTransition(user, id, 'appeal');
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
