// Phase 2: the workflow actions (submit, claim, decide, respond, P2P, withdraw, appeal).
const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const Event = require('../src/models/Event');
const PriorAuthRequest = require('../src/models/PriorAuthRequest');
const { createUser, authHeader, createRequestDoc } = require('./helpers/factories');
const { ROLES, STATUSES } = require('../src/domain/constants');

const app = createApp();
const HOUR = 3600_000;

const post = (user, url, body = {}, headers = {}) =>
  request(app).post(url).set(authHeader(user)).set(headers).send(body);

const COMPLETE_MRI = [
  { key: 'conservative_therapy', note: '8 weeks of physical therapy and NSAIDs' },
  { key: 'physical_exam', note: 'Positive straight-leg raise on the left' },
  { key: 'symptom_duration', note: '10 weeks' },
  { key: 'prior_xray', note: 'Degenerative changes at L4-5' },
];

/** A draft that passes the evidence check. */
const readyDraft = (fields = {}) =>
  createRequestDoc({ evidence: COMPLETE_MRI, justification: 'Radicular pain despite conservative therapy', ...fields });

/** A request already in review by `reviewer`. */
const inReview = (reviewer, fields = {}) =>
  createRequestDoc({
    status: STATUSES.IN_REVIEW,
    submittedAt: new Date(),
    dueAt: new Date(Date.now() + 72 * HOUR),
    assignedReviewer: reviewer._id,
    evidence: COMPLETE_MRI,
    justification: 'Radicular pain',
    ...fields,
  });

const DENY = {
  outcome: 'deny',
  reasonCode: 'INSUFFICIENT_DOCUMENTATION',
  criteria: 'Plan imaging policy 4.2',
  notes: 'No neurological deficit documented',
};

const eventsFor = (pa) => Event.find({ request: pa._id }).sort({ at: 1, _id: 1 }).lean();

beforeAll(db.connect);
afterEach(async () => {
  vi.restoreAllMocks();
  await db.clear();
});
afterAll(db.close);

describe('submit', () => {
  it('returns 400 MISSING_EVIDENCE listing each missing item', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor, evidence: [COMPLETE_MRI[0]] }); // no justification either

    const res = await post(doctor, `/api/requests/${pa._id}/submit`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MISSING_EVIDENCE');
    expect(res.body.error.details.map((d) => d.key)).toEqual([
      'physical_exam',
      'symptom_duration',
      'prior_xray',
      'justification',
    ]);
    expect((await PriorAuthRequest.findById(pa._id)).status).toBe(STATUSES.DRAFT);
  });

  it.each([
    ['urgent', 72],
    ['standard', 7 * 24],
  ])('an %s request is due %i hours after submission', async (urgency, hours) => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await readyDraft({ doctor, urgency });

    const before = Date.now();
    const res = await post(doctor, `/api/requests/${pa._id}/submit`);
    expect(res.status).toBe(200);
    const { status, submittedAt, dueAt, overdue } = res.body.request;
    expect(status).toBe(STATUSES.SUBMITTED);
    expect(overdue).toBe(false);
    expect(new Date(submittedAt).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(dueAt) - new Date(submittedAt)).toBe(hours * HOUR);
  });

  it('the same Idempotency-Key twice submits once and returns the same request', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await readyDraft({ doctor });
    const headers = { 'Idempotency-Key': 'submit-abc-1' };

    const first = await post(doctor, `/api/requests/${pa._id}/submit`, {}, headers);
    const second = await post(doctor, `/api/requests/${pa._id}/submit`, {}, headers);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.request.submittedAt).toBe(first.body.request.submittedAt);
    expect((await eventsFor(pa)).filter((e) => e.action === 'submit')).toHaveLength(1);
  });

  it('two simultaneous submits with the same key both succeed and submit once', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await readyDraft({ doctor });
    const headers = { 'Idempotency-Key': 'double-click' };

    const results = await Promise.all([
      post(doctor, `/api/requests/${pa._id}/submit`, {}, headers),
      post(doctor, `/api/requests/${pa._id}/submit`, {}, headers),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect((await eventsFor(pa)).filter((e) => e.action === 'submit')).toHaveLength(1);
  });

  it('a late retry of the original submit, after an information-request cycle, still returns 200 and submits once', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await readyDraft({ doctor });
    const headers = { 'Idempotency-Key': 'original-submit' };
    const url = `/api/requests/${pa._id}`;

    await post(doctor, `${url}/submit`, {}, headers);
    await post(reviewer, `${url}/claim`);
    await post(reviewer, `${url}/decision`, { outcome: 'request_info', message: 'Need the reflex exam' });
    await post(doctor, `${url}/respond`, { message: 'Added the exam notes' });

    const retry = await post(doctor, `${url}/submit`, {}, headers);
    expect(retry.status).toBe(200);
    expect(retry.body.request.status).toBe(STATUSES.SUBMITTED);
    expect((await eventsFor(pa)).filter((e) => e.action === 'submit')).toHaveLength(1);
  });

  it('reusing a key from another request returns 409 IDEMPOTENCY_KEY_REUSED and changes nothing', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const first = await readyDraft({ doctor });
    const second = await readyDraft({ doctor });
    const headers = { 'Idempotency-Key': 'used-once' };

    await post(doctor, `/api/requests/${first._id}/submit`, {}, headers);
    const res = await post(doctor, `/api/requests/${second._id}/submit`, {}, headers);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await PriorAuthRequest.findById(second._id)).status).toBe(STATUSES.DRAFT);
    expect(await eventsFor(second)).toHaveLength(0);
  });

  it('without a key, a second submit is rejected with 409 INVALID_TRANSITION', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await readyDraft({ doctor });
    await post(doctor, `/api/requests/${pa._id}/submit`);
    const res = await post(doctor, `/api/requests/${pa._id}/submit`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('a patient calling submit gets 403', async () => {
    const patient = await createUser(ROLES.PATIENT);
    const pa = await readyDraft({ patient });
    const res = await post(patient, `/api/requests/${pa._id}/submit`);
    expect(res.status).toBe(403);
  });
});

describe('claim', () => {
  it('moves SUBMITTED to IN_REVIEW and assigns the reviewer', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await readyDraft({ status: STATUSES.SUBMITTED, submittedAt: new Date(), dueAt: new Date() });

    const res = await post(reviewer, `/api/requests/${pa._id}/claim`);
    expect(res.status).toBe(200);
    expect(res.body.request.status).toBe(STATUSES.IN_REVIEW);
    expect(res.body.request.assignedReviewer._id).toBe(String(reviewer._id));
  });

  it('two reviewers claiming at once: one wins, the other gets 409', async () => {
    const [a, b] = [await createUser(ROLES.REVIEWER), await createUser(ROLES.REVIEWER)];
    const pa = await readyDraft({ status: STATUSES.SUBMITTED, submittedAt: new Date(), dueAt: new Date() });

    const results = await Promise.all([post(a, `/api/requests/${pa._id}/claim`), post(b, `/api/requests/${pa._id}/claim`)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await eventsFor(pa)).filter((e) => e.action === 'claim')).toHaveLength(1);
  });
});

describe('decide', () => {
  it('a reviewer of another specialty gets 403 SPECIALTY_MISMATCH on deny but can approve', async () => {
    const cardiology = await createUser(ROLES.REVIEWER, { specialty: 'Cardiology' });
    const pa = await inReview(cardiology); // an Orthopedics request

    const deny = await post(cardiology, `/api/requests/${pa._id}/decision`, DENY);
    expect(deny.status).toBe(403);
    expect(deny.body.error.code).toBe('SPECIALTY_MISMATCH');

    const approve = await post(cardiology, `/api/requests/${pa._id}/decision`, { outcome: 'approve' });
    expect(approve.status).toBe(200);
    expect(approve.body.request.status).toBe(STATUSES.APPROVED);
  });

  it('deny without a reasonCode returns 400 VALIDATION_ERROR', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await inReview(reviewer);
    const { reasonCode, ...withoutReason } = DENY;
    const res = await post(reviewer, `/api/requests/${pa._id}/decision`, withoutReason);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('deny stores the reason, criteria and notes', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await inReview(reviewer);
    const res = await post(reviewer, `/api/requests/${pa._id}/decision`, DENY);
    expect(res.status).toBe(200);
    expect(res.body.request).toMatchObject({
      status: STATUSES.DENIED,
      decision: { outcome: 'denied', reasonCode: DENY.reasonCode, criteria: DENY.criteria, notes: DENY.notes },
    });
  });

  it('only the reviewer who claimed it can decide (403 NOT_ASSIGNED)', async () => {
    const assigned = await createUser(ROLES.REVIEWER);
    const other = await createUser(ROLES.REVIEWER);
    const pa = await inReview(assigned);
    const res = await post(other, `/api/requests/${pa._id}/decision`, { outcome: 'approve' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('NOT_ASSIGNED');
  });

  it('approving a request nobody has claimed returns 409 INVALID_TRANSITION', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await readyDraft({ status: STATUSES.SUBMITTED, submittedAt: new Date(), dueAt: new Date() });
    const res = await post(reviewer, `/api/requests/${pa._id}/decision`, { outcome: 'approve' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('approving a DRAFT returns 404, because reviewers cannot see drafts', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await readyDraft();
    const res = await post(reviewer, `/api/requests/${pa._id}/decision`, { outcome: 'approve' });
    expect(res.status).toBe(404);
  });

  it('two simultaneous decisions: one 200, one 409, one decision event', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await inReview(reviewer);

    const results = await Promise.all([
      post(reviewer, `/api/requests/${pa._id}/decision`, { outcome: 'approve' }),
      post(reviewer, `/api/requests/${pa._id}/decision`, DENY),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const decisions = (await eventsFor(pa)).filter((e) => ['approve', 'deny'].includes(e.action));
    expect(decisions).toHaveLength(1);
  });

  it('returns 409 STATUS_CONFLICT when the status changes between read and write', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await inReview(reviewer);

    // The read sees IN_REVIEW, then another decision lands before our conditional write.
    const realFindOne = PriorAuthRequest.findOne.bind(PriorAuthRequest);
    vi.spyOn(PriorAuthRequest, 'findOne').mockImplementation(async (...args) => {
      const doc = await realFindOne(...args);
      await PriorAuthRequest.collection.updateOne({ _id: pa._id }, { $set: { status: STATUSES.APPROVED } });
      return doc;
    });

    const res = await post(reviewer, `/api/requests/${pa._id}/decision`, DENY);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('STATUS_CONFLICT');
    expect(await eventsFor(pa)).toHaveLength(0);
  });
});

describe('information requests', () => {
  it('respond merges evidence, restarts the clock and returns the request to the unclaimed queue', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const doctor = await createUser(ROLES.DOCTOR);
    const oldDue = new Date(Date.now() - HOUR);
    const pa = await inReview(reviewer, { doctor, urgency: 'urgent', dueAt: oldDue, overdue: true });

    await post(reviewer, `/api/requests/${pa._id}/decision`, { outcome: 'request_info', message: 'Attach the MRI-relevant exam notes' });
    const res = await post(doctor, `/api/requests/${pa._id}/respond`, {
      message: 'Exam notes attached',
      evidence: [{ key: 'physical_exam', note: 'Reduced reflexes at the left ankle' }],
    });

    expect(res.status).toBe(200);
    const view = res.body.request;
    expect(view.status).toBe(STATUSES.SUBMITTED);
    expect(view.assignedReviewer).toBeUndefined();
    expect(view.overdue).toBe(false);
    expect(new Date(view.dueAt) - Date.now()).toBeGreaterThan(71 * HOUR);
    expect(view.infoRequest).toMatchObject({ message: 'Attach the MRI-relevant exam notes', response: 'Exam notes attached' });
    expect(view.evidence).toHaveLength(4);
    expect(view.evidence.find((e) => e.key === 'physical_exam').note).toBe('Reduced reflexes at the left ankle');
  });

  it('withdraw works while waiting on information, but not once in review', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const doctor = await createUser(ROLES.DOCTOR);
    const waiting = await inReview(reviewer, { doctor, status: STATUSES.PENDING_INFO });
    const reviewing = await inReview(reviewer, { doctor });

    expect((await post(doctor, `/api/requests/${waiting._id}/withdraw`)).body.request.status).toBe(STATUSES.WITHDRAWN);
    const res = await post(doctor, `/api/requests/${reviewing._id}/withdraw`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });
});

describe('peer-to-peer review', () => {
  const denied = async (doctor) =>
    PriorAuthRequest.create({
      ...(await inReview(await createUser(ROLES.REVIEWER), { doctor })).toObject(),
      _id: undefined,
      requestNo: undefined,
      status: STATUSES.DENIED,
    });

  it('an overturned P2P approves the request and keeps the doctor’s reason', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const peer = await createUser(ROLES.REVIEWER);
    const pa = await denied(doctor);

    await post(doctor, `/api/requests/${pa._id}/p2p`, { reason: 'The exam findings were in the attached notes' });
    const res = await post(peer, `/api/requests/${pa._id}/p2p/outcome`, { outcome: 'overturned', notes: 'Agreed after call' });

    expect(res.status).toBe(200);
    expect(res.body.request.status).toBe(STATUSES.APPROVED);
    expect(res.body.request.p2p).toMatchObject({
      reason: 'The exam findings were in the attached notes',
      outcome: 'overturned',
      notes: 'Agreed after call',
    });
  });

  it('a P2P reviewer of another specialty gets 403 SPECIALTY_MISMATCH', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const cardiology = await createUser(ROLES.REVIEWER, { specialty: 'Cardiology' });
    const pa = await denied(doctor);
    await post(doctor, `/api/requests/${pa._id}/p2p`, { reason: 'Please discuss with an orthopedic peer' });

    const res = await post(cardiology, `/api/requests/${pa._id}/p2p/outcome`, { outcome: 'upheld', notes: 'Not my area' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('SPECIALTY_MISMATCH');
  });
});

describe('the full path', () => {
  it('every transition writes exactly one event, in order', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const reviewer = await createUser(ROLES.REVIEWER);

    const created = await post(doctor, '/api/requests', {
      patientId: String(patient._id),
      serviceCode: 'MRI_LUMBAR',
      justification: 'Radicular pain despite therapy',
      evidence: COMPLETE_MRI,
    });
    const url = `/api/requests/${created.body.request._id}`;

    const steps = [
      [doctor, '/submit', {}],
      [reviewer, '/claim', {}],
      [reviewer, '/decision', { outcome: 'request_info', message: 'Need the reflex exam' }],
      [doctor, '/respond', { message: 'Added', evidence: [{ key: 'physical_exam', note: 'Reflexes reduced' }] }],
      [reviewer, '/claim', {}],
      [reviewer, '/decision', DENY],
      [doctor, '/p2p', { reason: 'Reflex findings support imaging' }],
      [reviewer, '/p2p/outcome', { outcome: 'upheld', notes: 'Still does not meet policy' }],
      [doctor, '/appeal', {}],
    ];
    for (const [user, path, body] of steps) {
      const res = await post(user, url + path, body);
      expect(res.status, `${path}: ${JSON.stringify(res.body)}`).toBe(200);
    }

    const events = await eventsFor({ _id: created.body.request._id });
    expect(events.map((e) => `${e.action}:${e.to}`)).toEqual([
      'create:DRAFT',
      'submit:SUBMITTED',
      'claim:IN_REVIEW',
      'requestInfo:PENDING_INFO',
      'respond:SUBMITTED',
      'claim:IN_REVIEW',
      'deny:DENIED',
      'requestP2P:P2P_REQUESTED',
      'p2pUphold:DENIAL_UPHELD',
      'appeal:APPEAL_FILED',
    ]);
    // Each event's `from` is the previous event's `to`.
    events.slice(1).forEach((e, i) => expect(e.from).toBe(events[i].to));
  });
});
