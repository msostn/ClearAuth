// API tests for scoping, the overdue job and the append-only timeline.
// Workflow actions are in workflow.test.js; drafts, lists and views in drafts-and-views.test.js.
const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const PriorAuthRequest = require('../src/models/PriorAuthRequest');
const Event = require('../src/models/Event');
const { markOverdue } = require('../src/jobs/overdue.job');
const { createUser, authHeader } = require('./helpers/factories');
const { ROLES, STATUSES } = require('../src/domain/constants');

const app = createApp();

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

async function makeRequest(overrides = {}) {
  const doctor = overrides.doctorUser || (await createUser(ROLES.DOCTOR));
  const patient = await createUser(ROLES.PATIENT);
  return PriorAuthRequest.create({
    patient: patient._id,
    doctor: doctor._id,
    hospital: doctor.hospital,
    serviceCode: 'MRI_LUMBAR',
    specialty: 'Orthopedics',
    ...overrides,
  });
}

describe('scoping', () => {
  it('returns 404 when a doctor from another hospital opens a request', async () => {
    const pa = await makeRequest();
    const otherDoctor = await createUser(ROLES.DOCTOR);
    const res = await request(app).get(`/api/requests/${pa._id}`).set(authHeader(otherDoctor));
    expect(res.status).toBe(404);
  });

  it('returns the request to its own doctor', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const pa = await makeRequest({ doctorUser: doctor });
    const res = await request(app).get(`/api/requests/${pa._id}`).set(authHeader(doctor));
    expect(res.status).toBe(200);
    expect(res.body.request.requestNo).toBe(pa.requestNo);
  });

  it('hides drafts from reviewers', async () => {
    const pa = await makeRequest();
    const reviewer = await createUser(ROLES.REVIEWER);
    const res = await request(app).get(`/api/requests/${pa._id}`).set(authHeader(reviewer));
    expect(res.status).toBe(404);
  });

  it('returns 400 VALIDATION_ERROR for a malformed id instead of 500', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const res = await request(app).get('/api/requests/not-an-id').set(authHeader(doctor));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('overdue job', () => {
  it('flags only past-due requests that still await a decision', async () => {
    const past = new Date(Date.now() - 60_000);
    const late = await makeRequest({ status: STATUSES.SUBMITTED, submittedAt: past, dueAt: past });
    const decided = await makeRequest({ status: STATUSES.APPROVED, submittedAt: past, dueAt: past });

    expect(await markOverdue()).toBe(1);
    expect((await PriorAuthRequest.findById(late._id)).overdue).toBe(true);
    expect((await PriorAuthRequest.findById(decided._id)).overdue).toBe(false);
  });
});

describe('audit events', () => {
  it('cannot be modified once written', async () => {
    const pa = await makeRequest();
    const doctor = await createUser(ROLES.DOCTOR);
    const ev = await Event.create({ request: pa._id, actor: doctor._id, role: doctor.role, action: 'create' });
    await expect(Event.updateOne({ _id: ev._id }, { action: 'tampered' })).rejects.toThrow(/append-only/);
  });
});

