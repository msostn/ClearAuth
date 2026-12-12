// Hospital admins add doctors to their own hospital.
const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const User = require('../src/models/User');
const { createUser, createHospital, authHeader } = require('./helpers/factories');
const { ROLES } = require('../src/domain/constants');

const app = createApp();
const addDoctor = (user, body) => request(app).post('/api/hospital/doctors').set(authHeader(user)).send(body);
const valid = { name: 'Dr. Nina Patel', email: 'Nina.Patel@Riverside.test', specialty: 'Cardiology', password: 'Welcome2026' };

beforeAll(async () => {
  await db.connect();
  await User.init(); // build the unique email index before the race test relies on it
});
afterEach(db.clear);
afterAll(db.close);

describe('POST /api/hospital/doctors', () => {
  it('creates a doctor at the admin’s hospital who can sign in and appears in the doctors table', async () => {
    const hospital = await createHospital();
    const admin = await createUser(ROLES.HOSPITAL_ADMIN, { hospital: hospital._id });

    const res = await addDoctor(admin, valid);
    expect(res.status).toBe(201);
    expect(res.body.doctor).toEqual({ _id: expect.any(String), name: 'Dr. Nina Patel', email: 'nina.patel@riverside.test', specialty: 'Cardiology' });

    const stored = await User.findById(res.body.doctor._id).select('+passwordHash');
    expect(stored.role).toBe(ROLES.DOCTOR);
    expect(String(stored.hospital)).toBe(String(hospital._id));
    expect(stored.passwordHash).not.toBe('Welcome2026');

    const login = await request(app).post('/api/auth/login').send({ email: 'nina.patel@riverside.test', password: 'Welcome2026' });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe(ROLES.DOCTOR);

    const list = await request(app).get('/api/hospital/doctors').set(authHeader(admin));
    expect(list.body.doctors.map((d) => d.name)).toContain('Dr. Nina Patel');
  });

  it('refuses a role or hospital in the body, so an admin cannot create a reviewer or staff another hospital', async () => {
    const admin = await createUser(ROLES.HOSPITAL_ADMIN);
    const other = await createHospital();
    for (const extra of [{ role: ROLES.REVIEWER }, { hospital: String(other._id) }]) {
      const res = await addDoctor(admin, { ...valid, ...extra });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await User.countDocuments({ role: ROLES.DOCTOR })).toBe(0);
  });

  it('returns 409 EMAIL_TAKEN on the email field for an existing email, in any letter case', async () => {
    const admin = await createUser(ROLES.HOSPITAL_ADMIN);
    await createUser(ROLES.PATIENT, { email: 'nina.patel@riverside.test' });

    const res = await addDoctor(admin, valid);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'EMAIL_TAKEN',
      details: [{ field: 'body.email', message: 'An account with this email already exists' }],
    });
    expect(await User.countDocuments({ role: ROLES.DOCTOR })).toBe(0);
  });

  it('two admins adding the same email at once: one account, one 409', async () => {
    const admin = await createUser(ROLES.HOSPITAL_ADMIN);
    const results = await Promise.all([addDoctor(admin, valid), addDoctor(admin, valid)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    // The loser passed the "email exists?" check too; the unique index stopped it, and it still gets
    // the field-level EMAIL_TAKEN error, not the generic DUPLICATE one.
    expect(results.find((r) => r.status === 409).body.error.code).toBe('EMAIL_TAKEN');
    expect(await User.countDocuments({ email: 'nina.patel@riverside.test' })).toBe(1);
  });

  it('checks the password and the other fields with readable messages', async () => {
    const admin = await createUser(ROLES.HOSPITAL_ADMIN);
    const message = async (body) => (await addDoctor(admin, body)).body.error.details.map((d) => d.message);

    expect(await message({ ...valid, password: 'short1' })).toEqual(['Use at least 10 characters']);
    expect(await message({ ...valid, password: 'nonumbershere' })).toEqual(['Use letters and at least one number']);
    expect(await message({ ...valid, specialty: 'Dermatology' })).toEqual(['Choose a specialty']);
    expect(await message({})).toEqual([
      'Enter the doctor’s full name',
      'Enter a valid email',
      'Choose a specialty',
      'Set a temporary password',
    ]);
  });

  it('is for hospital admins only', async () => {
    for (const role of [ROLES.DOCTOR, ROLES.REVIEWER, ROLES.PATIENT]) {
      const res = await addDoctor(await createUser(role), valid);
      expect(res.status).toBe(403);
    }
  });
});
