// Phase 1: creating and editing drafts, role-scoped lists, role-shaped views, and the timeline.
const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const Event = require('../src/models/Event');
const PriorAuthRequest = require('../src/models/PriorAuthRequest');
const { createUser, createHospital, authHeader, createRequestDoc } = require('./helpers/factories');
const { ROLES, STATUSES } = require('../src/domain/constants');

const app = createApp();
const api = (user) => ({
  get: (url) => request(app).get(url).set(authHeader(user)),
  post: (url, body) => request(app).post(url).set(authHeader(user)).send(body),
  patch: (url, body) => request(app).patch(url).set(authHeader(user)).send(body),
});

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

describe('POST /api/requests (create draft)', () => {
  it('creates a DRAFT with specialty from the catalog, hospital from the doctor, and a create event', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);

    const res = await api(doctor).post('/api/requests', {
      patientId: String(patient._id),
      serviceCode: 'NUC_STRESS',
      urgency: 'urgent',
      evidence: [{ key: 'resting_ecg', note: 'Sinus rhythm, no ST changes' }],
    });

    expect(res.status).toBe(201);
    const pa = res.body.request;
    expect(pa).toMatchObject({
      status: STATUSES.DRAFT,
      specialty: 'Cardiology',
      serviceName: 'Nuclear Cardiac Stress Test',
      urgency: 'urgent',
    });
    expect(pa.hospital._id).toBe(String(doctor.hospital));
    expect(pa.patient.name).toBe(patient.name);
    expect(pa.availableActions.sort()).toEqual(['submit', 'withdraw']);

    const events = await Event.find({ request: pa._id });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'create', to: STATUSES.DRAFT, role: ROLES.DOCTOR });
  });

  it('retries when the generated requestNo collides with an existing one', async () => {
    const crypto = require('crypto');
    const clash = Buffer.from('abcdef', 'hex');
    const existing = await createRequestDoc({ requestNo: 'PA-ABCDEF' });
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);

    // The first requestNo generated during the POST repeats the existing one; later ones are random.
    const realRandomBytes = crypto.randomBytes;
    let clashed = false;
    vi.spyOn(crypto, 'randomBytes').mockImplementation((size, ...rest) => {
      if (size === 3 && !clashed) {
        clashed = true;
        return clash;
      }
      return realRandomBytes(size, ...rest);
    });

    try {
      const res = await api(doctor).post('/api/requests', { patientId: String(patient._id), serviceCode: 'TKA' });
      expect(clashed).toBe(true);
      expect(res.status).toBe(201);
      expect(res.body.request.requestNo).not.toBe(existing.requestNo);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('rejects a patientId that is not a patient with 400 INVALID_PATIENT', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const res = await api(doctor).post('/api/requests', { patientId: String(doctor._id), serviceCode: 'TKA' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_PATIENT');
  });

  it('rejects evidence keys the service does not define with 400 UNKNOWN_EVIDENCE', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const res = await api(doctor).post('/api/requests', {
      patientId: String(patient._id),
      serviceCode: 'TKA',
      evidence: [{ key: 'resting_ecg', note: 'belongs to a different service' }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'UNKNOWN_EVIDENCE', details: ['resting_ecg'] });
  });

  it('keeps one note per evidence key (the last one)', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const res = await api(doctor).post('/api/requests', {
      patientId: String(patient._id),
      serviceCode: 'TKA',
      evidence: [
        { key: 'xray_oa', note: 'first version' },
        { key: 'xray_oa', note: 'corrected version' },
      ],
    });
    expect(res.body.request.evidence).toEqual([{ key: 'xray_oa', note: 'corrected version' }]);
  });

  it('is doctor-only: a reviewer gets 403', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const patient = await createUser(ROLES.PATIENT);
    const res = await api(reviewer).post('/api/requests', { patientId: String(patient._id), serviceCode: 'TKA' });
    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/requests/:id (edit draft)', () => {
  it('updates fields on the doctor’s own draft', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor });
    const res = await api(doctor).patch(`/api/requests/${pa._id}`, { justification: 'Pain for 10 weeks despite PT' });
    expect(res.status).toBe(200);
    expect(res.body.request.justification).toBe('Pain for 10 weeks despite PT');
  });

  it('an edit that leaves out urgency keeps it (regression: Zod 4 .partial() kept the default)', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor, urgency: 'urgent' });
    const res = await api(doctor).patch(`/api/requests/${pa._id}`, { justification: 'Worsening weakness' });
    expect(res.status).toBe(200);
    expect(res.body.request.urgency).toBe('urgent');
  });

  it('changing the service updates the specialty and drops evidence that no longer applies', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor, evidence: [{ key: 'prior_xray', note: 'Degenerative changes L4-5' }] });
    const res = await api(doctor).patch(`/api/requests/${pa._id}`, { serviceCode: 'NUC_STRESS' });
    expect(res.status).toBe(200);
    expect(res.body.request).toMatchObject({ serviceCode: 'NUC_STRESS', specialty: 'Cardiology', evidence: [] });
  });

  it('returns 409 INVALID_TRANSITION once the request is no longer a draft', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor, status: STATUSES.SUBMITTED, submittedAt: new Date() });
    const res = await api(doctor).patch(`/api/requests/${pa._id}`, { diagnosis: 'M54.5 Low back pain' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('returns 409 STATUS_CONFLICT when the draft is submitted between read and write', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor });

    // Simulate another request submitting this draft in the window between updateDraft's
    // initial read (getRequestForUser) and its atomic, conditional write: findOne resolves
    // with the still-DRAFT doc, but the real row flips to SUBMITTED before the write lands.
    const originalFindOne = PriorAuthRequest.findOne.bind(PriorAuthRequest);
    vi.spyOn(PriorAuthRequest, 'findOne').mockImplementation(async (...args) => {
      const doc = await originalFindOne(...args);
      await PriorAuthRequest.updateOne(
        { _id: pa._id },
        { $set: { status: STATUSES.SUBMITTED, submittedAt: new Date() } },
      );
      return doc;
    });

    try {
      const res = await api(doctor).patch(`/api/requests/${pa._id}`, { diagnosis: 'M54.5 Low back pain' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('STATUS_CONFLICT');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('returns 404 for another doctor’s draft', async () => {
    const pa = await createRequestDoc();
    const otherDoctor = await createUser(ROLES.DOCTOR);
    const res = await api(otherDoctor).patch(`/api/requests/${pa._id}`, { diagnosis: 'x' });
    expect(res.status).toBe(404);
  });

  it('rejects unknown fields with 400 VALIDATION_ERROR', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor });
    const res = await api(doctor).patch(`/api/requests/${pa._id}`, { status: 'APPROVED' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/requests (list)', () => {
  it('scopes by role: doctor = own, admin = own hospital once submitted, patient = own, reviewer = submitted only', async () => {
    const hospital = await createHospital();
    const doctorA = await createUser(ROLES.DOCTOR, { hospital: hospital._id });
    const doctorB = await createUser(ROLES.DOCTOR, { hospital: hospital._id });
    const outsider = await createUser(ROLES.DOCTOR); // another hospital
    const patient = await createUser(ROLES.PATIENT);
    const admin = await createUser(ROLES.HOSPITAL_ADMIN, { hospital: hospital._id });
    const reviewer = await createUser(ROLES.REVIEWER);

    await createRequestDoc({ doctor: doctorA, patient }); // draft
    await createRequestDoc({ doctor: doctorB, status: STATUSES.SUBMITTED, submittedAt: new Date(), dueAt: new Date() });
    await createRequestDoc({ doctor: outsider, status: STATUSES.SUBMITTED, submittedAt: new Date(), dueAt: new Date() });

    const total = async (user) => (await api(user).get('/api/requests')).body.total;
    expect(await total(doctorA)).toBe(1);
    expect(await total(admin)).toBe(1); // doctorB's submitted request; doctorA's draft stays private
    expect(await total(patient)).toBe(0); // their only request is still a draft
    expect(await total(reviewer)).toBe(2); // the two submitted ones, never the draft
  });

  it('patients never see drafts, in the list or by id (404)', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const draft = await createRequestDoc({ doctor, patient });
    await createRequestDoc({ doctor, patient, status: STATUSES.SUBMITTED, submittedAt: new Date(), dueAt: new Date() });

    const list = await api(patient).get('/api/requests');
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].status).toBe(STATUSES.SUBMITTED);
    expect((await api(patient).get(`/api/requests/${draft._id}`)).status).toBe(404);
    expect((await api(patient).get(`/api/requests/${draft._id}/events`)).status).toBe(404);
  });

  it('reviewer queue=unclaimed lists SUBMITTED only, overdue first, then soonest deadline', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const now = Date.now();
    const submitted = (dueOffsetHours, extra = {}) =>
      createRequestDoc({
        status: STATUSES.SUBMITTED,
        submittedAt: new Date(now),
        dueAt: new Date(now + dueOffsetHours * 3600_000),
        ...extra,
      });

    const later = await submitted(48);
    const soon = await submitted(5);
    const overdue = await submitted(-1, { overdue: true });
    await createRequestDoc({ status: STATUSES.APPROVED, submittedAt: new Date(now), dueAt: new Date(now) });

    const res = await api(reviewer).get('/api/requests?queue=unclaimed');
    expect(res.status).toBe(200);
    expect(res.body.items.map((r) => r._id)).toEqual([overdue, soon, later].map((r) => String(r._id)));
  });

  it('reviewer queue=mine lists only requests this reviewer claimed', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const other = await createUser(ROLES.REVIEWER);
    const inReview = { status: STATUSES.IN_REVIEW, submittedAt: new Date(), dueAt: new Date() };
    const mine = await createRequestDoc({ ...inReview, assignedReviewer: reviewer._id });
    await createRequestDoc({ ...inReview, assignedReviewer: other._id });

    const res = await api(reviewer).get('/api/requests?queue=mine');
    expect(res.body.items.map((r) => r._id)).toEqual([String(mine._id)]);
  });

  it('rejects the queue filter for non-reviewers with 400', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const res = await api(doctor).get('/api/requests?queue=unclaimed');
    expect(res.status).toBe(400);
  });

  it('paginates and reports totals', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    for (let i = 0; i < 5; i += 1) await createRequestDoc({ doctor });

    const res = await api(doctor).get('/api/requests?limit=2&page=3');
    expect(res.body).toMatchObject({ page: 3, limit: 2, total: 5, totalPages: 3 });
    expect(res.body.items).toHaveLength(1);
  });
});

describe('role-shaped views', () => {
  const denied = (doctor, patient, reviewer) =>
    createRequestDoc({
      doctor,
      patient,
      status: STATUSES.DENIED,
      submittedAt: new Date(),
      dueAt: new Date(),
      justification: 'Clinical reasoning',
      evidence: [{ key: 'prior_xray', note: 'Private clinical note' }],
      assignedReviewer: reviewer._id,
      decision: {
        outcome: 'denied',
        reasonCode: 'INSUFFICIENT_DOCUMENTATION',
        criteria: 'Plan policy 4.2',
        notes: 'Internal reviewer note',
        by: reviewer._id,
      },
      idempotencyKey: 'key-123',
    });

  it('patients get no evidence, justification, reviewer notes, criteria or reviewer identity', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await denied(doctor, patient, reviewer);

    const res = await api(patient).get(`/api/requests/${pa._id}`);
    expect(res.status).toBe(200);
    const view = res.body.request;
    expect(view.evidence).toBeUndefined();
    expect(view.justification).toBeUndefined();
    expect(view.assignedReviewer).toBeUndefined();
    expect(view.idempotencyKey).toBeUndefined();
    expect(view.decision).toEqual({ outcome: 'denied', reasonCode: 'INSUFFICIENT_DOCUMENTATION', at: expect.any(String) });
    expect(JSON.stringify(view)).not.toMatch(/Internal reviewer note|Private clinical note/);
  });

  it('the doctor sees the full decision and the P2P action', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await denied(doctor, patient, reviewer);

    const view = (await api(doctor).get(`/api/requests/${pa._id}`)).body.request;
    expect(view.decision.notes).toBe('Internal reviewer note');
    expect(view.evidence).toHaveLength(1);
    expect(view.idempotencyKey).toBeUndefined();
    expect(view.availableActions).toEqual(['requestP2P']);
  });

  it('only the assigned reviewer is offered approve, deny and request-info', async () => {
    const assigned = await createUser(ROLES.REVIEWER);
    const other = await createUser(ROLES.REVIEWER);
    const pa = await createRequestDoc({
      status: STATUSES.IN_REVIEW,
      submittedAt: new Date(),
      dueAt: new Date(),
      assignedReviewer: assigned._id,
    });

    const actions = async (user) => (await api(user).get(`/api/requests/${pa._id}`)).body.request.availableActions;
    expect((await actions(assigned)).sort()).toEqual(['approve', 'deny', 'requestInfo']);
    expect(await actions(other)).toEqual([]);
  });
});

describe('GET /api/requests/:id/events (timeline)', () => {
  it('returns events newest first with the actor’s name', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await createRequestDoc({ doctor });
    await Event.create({ request: pa._id, actor: doctor._id, role: doctor.role, action: 'create', at: new Date(1000) });
    await Event.create({ request: pa._id, actor: doctor._id, role: doctor.role, action: 'submit', at: new Date(2000) });

    const res = await api(doctor).get(`/api/requests/${pa._id}/events`);
    expect(res.status).toBe(200);
    expect(res.body.events.map((e) => e.action)).toEqual(['submit', 'create']);
    expect(res.body.events[0].actor.name).toBe(doctor.name);
  });

  it('hides event meta from patients', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const pa = await createRequestDoc({ doctor, patient, status: STATUSES.SUBMITTED, submittedAt: new Date(), dueAt: new Date() });
    await Event.create({ request: pa._id, actor: doctor._id, role: doctor.role, action: 'create', meta: { note: 'internal' } });

    const res = await api(patient).get(`/api/requests/${pa._id}/events`);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].meta).toBeUndefined();
  });

  it('shows reviewer actions to patients as "Your health plan", not the reviewer’s name', async () => {
    const patient = await createUser(ROLES.PATIENT);
    const reviewer = await createUser(ROLES.REVIEWER, { name: 'Dr. Hidden Reviewer' });
    const pa = await createRequestDoc({ patient, status: STATUSES.IN_REVIEW, submittedAt: new Date(), dueAt: new Date() });
    await Event.create({ request: pa._id, actor: reviewer._id, role: reviewer.role, action: 'claim' });

    const res = await api(patient).get(`/api/requests/${pa._id}/events`);
    expect(res.body.events[0].actor).toEqual({ name: 'Your health plan' });
    expect(JSON.stringify(res.body)).not.toContain('Dr. Hidden Reviewer');
  });

  it('returns 404 for a request outside the user’s scope', async () => {
    const pa = await createRequestDoc();
    const otherDoctor = await createUser(ROLES.DOCTOR);
    const res = await api(otherDoctor).get(`/api/requests/${pa._id}/events`);
    expect(res.status).toBe(404);
  });
});

// Phase 5: the four gaps Code0 listed in log entry 4.
describe('gaps from Code0 log entry 4', () => {
  it('a draft’s patient can be changed, but only to a real patient', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const draft = await createRequestDoc({ doctor });
    const newPatient = await createUser(ROLES.PATIENT);
    const notAPatient = await createUser(ROLES.REVIEWER);

    const ok = await api(doctor).patch(`/api/requests/${draft._id}`, { patientId: String(newPatient._id) });
    expect(ok.status).toBe(200);
    expect(String((await PriorAuthRequest.findById(draft._id)).patient)).toBe(String(newPatient._id));

    const bad = await api(doctor).patch(`/api/requests/${draft._id}`, { patientId: String(notAPatient._id) });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_PATIENT');
    expect(String((await PriorAuthRequest.findById(draft._id)).patient)).toBe(String(newPatient._id));
  });

  it('sending evidence on an edit replaces the whole list (documented limitation)', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const draft = await createRequestDoc({
      doctor,
      evidence: [
        { key: 'prior_xray', note: 'X-ray note' },
        { key: 'physical_exam', note: 'Exam note' },
      ],
    });
    const res = await api(doctor).patch(`/api/requests/${draft._id}`, {
      evidence: [{ key: 'symptom_duration', note: '8 weeks' }],
    });
    expect(res.status).toBe(200);
    // The form always sends every item, so this is safe from the UI; an API client must do the same.
    expect(res.body.request.evidence.map((e) => e.key)).toEqual(['symptom_duration']);
  });

  it('list filters: status, specialty and overdue narrow the results and combine', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const past = new Date(Date.now() - 3600e3);
    const submitted = (fields) => createRequestDoc({ doctor, submittedAt: past, dueAt: new Date(Date.now() + 864e5), ...fields });
    await submitted({ status: STATUSES.SUBMITTED });
    await submitted({ status: STATUSES.SUBMITTED, overdue: true, dueAt: past });
    await submitted({ status: STATUSES.IN_REVIEW, specialty: 'Cardiology', serviceCode: 'NUC_STRESS' });
    await submitted({ status: STATUSES.APPROVED, overdue: true, dueAt: past }); // decided late: not "overdue"

    const count = async (qs) => (await api(doctor).get(`/api/requests?${qs}`)).body.total;
    expect(await count('status=SUBMITTED')).toBe(2);
    expect(await count('specialty=Cardiology')).toBe(1);
    expect(await count('overdue=true')).toBe(1);
    expect(await count('overdue=true&status=APPROVED')).toBe(1); // an explicit status still wins
    expect(await count('overdue=false')).toBe(2);
    expect(await count('status=SUBMITTED&specialty=Cardiology')).toBe(0);

    const bad = await api(doctor).get('/api/requests?status=NOT_A_STATUS');
    expect(bad.status).toBe(400);
  });

  it('reviewer queue=p2p lists only requests waiting for a peer-to-peer outcome', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const base = { submittedAt: new Date(), dueAt: new Date() };
    const p2p = await createRequestDoc({ ...base, status: STATUSES.P2P_REQUESTED, p2p: { reason: 'r', requestedAt: new Date() } });
    await createRequestDoc({ ...base, status: STATUSES.DENIED });

    const res = await api(reviewer).get('/api/requests?queue=p2p');
    expect(res.body.items.map((r) => r._id)).toEqual([String(p2p._id)]);
  });

  it('patients see when a P2P was requested and its outcome, but not the doctor’s reason or reviewer notes', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const patient = await createUser(ROLES.PATIENT);
    const reviewer = await createUser(ROLES.REVIEWER);
    const pa = await createRequestDoc({
      doctor,
      patient,
      status: STATUSES.APPROVED,
      submittedAt: new Date(),
      dueAt: new Date(),
      p2p: {
        reason: 'Doctor’s private argument',
        requestedAt: new Date(),
        outcome: 'overturned',
        notes: 'Reviewer’s private call notes',
        by: reviewer._id,
        at: new Date(),
      },
    });

    const view = (await api(patient).get(`/api/requests/${pa._id}`)).body.request;
    expect(view.p2p).toEqual({ requestedAt: expect.any(String), outcome: 'overturned', at: expect.any(String) });

    const doctorView = (await api(doctor).get(`/api/requests/${pa._id}`)).body.request;
    expect(doctorView.p2p.reason).toBe('Doctor’s private argument');
  });
});
