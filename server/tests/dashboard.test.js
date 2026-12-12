// Phase 3: hospital dashboard, doctors list, and the demo seed data.
const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const User = require('../src/models/User');
const Event = require('../src/models/Event');
const PriorAuthRequest = require('../src/models/PriorAuthRequest');
const { createUser, createHospital, authHeader, createRequestDoc } = require('./helpers/factories');
const { seedDemoData, SCENARIOS } = require('../scripts/demo-data');
const { ROLES, STATUSES: S } = require('../src/domain/constants');

const app = createApp();
const HOUR = 3600_000;
const get = (user, url) => request(app).get(url).set(authHeader(user));

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

/** A submitted request at `doctor`'s hospital; times are hours relative to now. */
const submitted = (doctor, { submittedHoursAgo = 10, dueInHours = 100, ...fields } = {}) =>
  createRequestDoc({
    doctor,
    status: S.SUBMITTED,
    submittedAt: new Date(Date.now() - submittedHoursAgo * HOUR),
    dueAt: new Date(Date.now() + dueInHours * HOUR),
    ...fields,
  });

describe('GET /api/dashboard/hospital', () => {
  it('computes status counts, rates, timing and P2P numbers from submitted requests only', async () => {
    const hospital = await createHospital();
    const admin = await createUser(ROLES.HOSPITAL_ADMIN, { hospital: hospital._id });
    const doctor = await createUser(ROLES.DOCTOR, { hospital: hospital._id });
    const reviewer = await createUser(ROLES.REVIEWER);
    const decidedAfter = (hours, submittedHoursAgo = 100) => ({
      submittedHoursAgo,
      decision: {
        outcome: 'denied',
        reasonCode: 'INSUFFICIENT_DOCUMENTATION',
        by: reviewer._id,
        at: new Date(Date.now() - (submittedHoursAgo - hours) * HOUR),
      },
    });

    // Not counted: a draft, and a request at another hospital.
    await createRequestDoc({ doctor });
    await submitted(await createUser(ROLES.DOCTOR));

    await submitted(doctor, { dueInHours: 5 }); // open, due soon
    await submitted(doctor, { dueInHours: -2, overdue: true }); // open, overdue
    await submitted(doctor, { status: S.PENDING_INFO }); // open, waiting on the doctor
    await submitted(doctor, {
      status: S.APPROVED,
      ...decidedAfter(10),
      decision: { outcome: 'approved', by: reviewer._id, at: new Date(Date.now() - 90 * HOUR) },
    });
    await submitted(doctor, { status: S.DENIED, ...decidedAfter(20) });
    await submitted(doctor, {
      status: S.APPROVED, // overturned at P2P
      ...decidedAfter(30),
      p2p: { requestedAt: new Date(), outcome: 'overturned', at: new Date() },
    });
    await submitted(doctor, {
      status: S.DENIAL_UPHELD,
      ...decidedAfter(60),
      dueInHours: -60, // the deadline passed 40h after submission, before the decision at 60h
      p2p: { requestedAt: new Date(), outcome: 'upheld', at: new Date() },
    });

    const res = await get(admin, '/api/dashboard/hospital');
    expect(res.status).toBe(200);
    const { hospital: h, totals, byStatus, bySpecialty, denialReasons, peerToPeer } = res.body;

    expect(h.name).toBe(hospital.name);
    expect(byStatus).not.toHaveProperty('DRAFT');
    expect(byStatus).toMatchObject({ SUBMITTED: 2, PENDING_INFO: 1, APPROVED: 2, DENIED: 1, DENIAL_UPHELD: 1 });
    expect(totals).toEqual({
      submitted: 7,
      open: 3,
      overdue: 1,
      dueSoon: 1,
      approved: 2,
      refused: 2,
      approvalRate: 50,
      avgDecisionHours: 30, // (10 + 20 + 30 + 60) / 4
      decidedLate: 1,
    });
    expect(bySpecialty).toEqual([{ specialty: 'Orthopedics', total: 7, open: 3, overdue: 1, approved: 2, refused: 2 }]);
    expect(denialReasons).toEqual([{ reasonCode: 'INSUFFICIENT_DOCUMENTATION', label: 'Insufficient documentation', count: 3 }]);
    expect(peerToPeer).toEqual({ requested: 2, overturned: 1, upheld: 1, overturnRate: 50 });
  });

  it('returns zeros and nulls (not NaN) for a hospital with no submitted requests', async () => {
    const admin = await createUser(ROLES.HOSPITAL_ADMIN);
    const res = await get(admin, '/api/dashboard/hospital');
    expect(res.status).toBe(200);
    expect(res.body.totals).toMatchObject({ submitted: 0, approvalRate: null, avgDecisionHours: null });
    expect(res.body.peerToPeer.overturnRate).toBeNull();
    expect(res.body.denialReasons).toEqual([]);
  });

  it('is for hospital admins only', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    expect((await get(doctor, '/api/dashboard/hospital')).status).toBe(403);
  });
});

it('the Overdue count matches the overdue=true list (requests decided late are not overdue)', async () => {
  const hospital = await createHospital();
  const admin = await createUser(ROLES.HOSPITAL_ADMIN, { hospital: hospital._id });
  const doctor = await createUser(ROLES.DOCTOR, { hospital: hospital._id });
  const open = await submitted(doctor, { dueInHours: -5, overdue: true });
  await submitted(doctor, { status: S.APPROVED, dueInHours: -50, overdue: true }); // decided late

  const { totals } = (await get(admin, '/api/dashboard/hospital')).body;
  const list = (await get(admin, '/api/requests?overdue=true')).body;
  expect(totals.overdue).toBe(1);
  expect(list.total).toBe(1);
  expect(list.items[0]._id).toBe(String(open._id));
});

describe('GET /api/hospital/doctors', () => {
  it('lists the hospital’s doctors with their counts, including doctors with none', async () => {
    const hospital = await createHospital();
    const admin = await createUser(ROLES.HOSPITAL_ADMIN, { hospital: hospital._id });
    const busy = await createUser(ROLES.DOCTOR, { hospital: hospital._id, name: 'A Busy' });
    const idle = await createUser(ROLES.DOCTOR, { hospital: hospital._id, name: 'B Idle' });
    await createUser(ROLES.DOCTOR, { name: 'Elsewhere' }); // another hospital

    await submitted(busy, { overdue: true, dueInHours: -1 });
    await submitted(busy, { status: S.APPROVED });
    await createRequestDoc({ doctor: busy }); // draft: not counted

    const res = await get(admin, '/api/hospital/doctors');
    expect(res.status).toBe(200);
    expect(res.body.doctors.map((d) => d.name)).toEqual(['A Busy', 'B Idle']);
    expect(res.body.doctors[0]).toMatchObject({ total: 2, open: 1, overdue: 1, approved: 1, refused: 0 });
    expect(res.body.doctors[1]).toMatchObject({ _id: String(idle._id), total: 0, open: 0 });
    expect(res.body.doctors[0]).not.toHaveProperty('passwordHash');
  });
});

describe('demo seed data', () => {
  it('builds every status through the real services, with consistent backdated history', async () => {
    const now = new Date();
    const summary = await seedDemoData({ now });
    expect(summary.requests).toBe(SCENARIOS.length);

    const requests = await PriorAuthRequest.find().lean();
    const statuses = new Set(requests.map((r) => r.status));
    Object.values(S).forEach((status) => expect(statuses, status).toContain(status));

    for (const r of requests) {
      const events = await Event.find({ request: r._id }).sort({ at: 1, _id: 1 }).lean();
      // One event per step, in time order, all in the past, and each change starts where the last ended.
      expect(events.length).toBeGreaterThan(0);
      events.forEach((e) => expect(e.at.getTime()).toBeLessThanOrEqual(now.getTime()));
      events.slice(1).forEach((e, i) => {
        expect(e.at.getTime()).toBeGreaterThan(events[i].at.getTime());
        expect(e.from).toBe(events[i].to);
      });
      expect(events[events.length - 1].to).toBe(r.status);
      if (r.submittedAt) expect(r.submittedAt.getTime()).toBe(events.find((e) => e.action === 'submit').at.getTime());
    }

    // The scenarios promise at least one overdue, one due-soon and one decided-late request.
    const admin = await User.findOne({ role: ROLES.HOSPITAL_ADMIN });
    const { totals } = (await get(admin, '/api/dashboard/hospital')).body;
    expect(totals.submitted).toBe(SCENARIOS.length - 1); // all but the draft
    expect(totals.overdue).toBeGreaterThanOrEqual(2);
    expect(totals.dueSoon).toBeGreaterThanOrEqual(1);
    expect(totals.decidedLate).toBeGreaterThanOrEqual(1);
  });
});
