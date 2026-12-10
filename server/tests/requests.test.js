// API tests for the request workflow. Each test.todo maps to a PRD test case;
// turn them into real tests as you implement request.service.js (Day 1).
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

// ---- To implement (PRD: Testing and known limitations) ----
describe('workflow (TODO)', () => {
  test.todo('POST /requests creates a DRAFT and writes a create event');
  test.todo('submit with a missing evidence item returns 400 MISSING_EVIDENCE listing it');
  test.todo('submit sets dueAt to +72h for urgent and +7d for standard');
  test.todo('the same Idempotency-Key twice creates one Submitted event');
  test.todo('a patient calling submit gets 403');
  test.todo('a mismatched-specialty reviewer gets 403 on deny but can approve');
  test.todo('deny without reasonCode returns 400');
  test.todo('two parallel decisions: one 200, one 409 STATUS_CONFLICT');
  test.todo('approving a DRAFT returns 409 INVALID_TRANSITION');
  test.todo('every transition writes exactly one event');
  test.todo('patient view contains no decision notes or evidence notes');
  test.todo('reviewer queue=unclaimed lists SUBMITTED, overdue first then by dueAt');
});
