const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const { createUser, authHeader, PASSWORD } = require('./helpers/factories');
const { ROLES } = require('../src/domain/constants');

const app = createApp();

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

describe('GET /api/health', () => {
  it('is public and returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('POST /api/auth/login', () => {
  it('returns a token and the user without the password hash', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const res = await request(app).post('/api/auth/login').send({ email: doctor.email, password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: doctor.email, role: ROLES.DOCTOR });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects a wrong password with 401 INVALID_CREDENTIALS', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const res = await request(app).post('/api/auth/login').send({ email: doctor.email, password: 'wrong-password' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects an invalid body with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toEqual(
      expect.arrayContaining(['body.email', 'body.password']),
    );
  });
});

describe('GET /api/auth/me', () => {
  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns the current user with a valid token', async () => {
    const reviewer = await createUser(ROLES.REVIEWER);
    const res = await request(app).get('/api/auth/me').set(authHeader(reviewer));
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(reviewer.email);
  });
});

describe('role guard', () => {
  it('returns 403 when a patient calls a doctor-only route', async () => {
    const patient = await createUser(ROLES.PATIENT);
    const res = await request(app).get('/api/patients').set(authHeader(patient));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
  });
});

describe('unknown routes', () => {
  it('returns 404 NOT_FOUND in the standard error shape', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
