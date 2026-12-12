// Phase 5: error handling at the edges. Every failure must come back in the one error shape
// { error: { code, message, details? } } with the right status, and never leak internals.
const jwt = require('jsonwebtoken');
const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const env = require('../src/config/env');
const User = require('../src/models/User');
const requestService = require('../src/services/request.service');
const { createUser, authHeader } = require('./helpers/factories');
const { ROLES } = require('../src/domain/constants');

const app = createApp();

beforeAll(db.connect);
afterEach(async () => {
  vi.restoreAllMocks();
  await db.clear();
});
afterAll(db.close);

describe('request bodies', () => {
  it('malformed JSON returns 400 INVALID_JSON', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
  });

  it('a body over 100 kB returns 413 PAYLOAD_TOO_LARGE', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const res = await request(app)
      .post('/api/requests')
      .set(authHeader(doctor))
      .send({ justification: 'x'.repeat(120 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('an object where a string is expected (NoSQL injection attempt) is rejected by validation', async () => {
    await createUser(ROLES.DOCTOR, { email: 'target@example.test' });
    const res = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('unknown query parameters are rejected rather than silently ignored', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const res = await request(app).get('/api/requests?doctor=someone-else').set(authHeader(doctor));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('tokens', () => {
  const callMe = (token) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

  it('rejects a token signed with another secret', async () => {
    const user = await createUser(ROLES.DOCTOR);
    const forged = jwt.sign({ sub: String(user._id), role: 'doctor' }, 'not-the-real-secret');
    const res = await callMe(forged);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects an unsigned token (alg "none")', async () => {
    const user = await createUser(ROLES.DOCTOR);
    const unsigned = jwt.sign({ sub: String(user._id), role: 'reviewer' }, null, { algorithm: 'none' });
    expect((await callMe(unsigned)).status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const user = await createUser(ROLES.DOCTOR);
    const expired = jwt.sign({ sub: String(user._id), role: 'doctor', exp: Math.floor(Date.now() / 1000) - 60 }, env.JWT_SECRET);
    const res = await callMe(expired);
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Session is invalid or has expired');
  });

  it('stops working once the user is deleted', async () => {
    const user = await createUser(ROLES.DOCTOR);
    const headers = authHeader(user);
    await User.deleteOne({ _id: user._id });
    expect((await request(app).get('/api/auth/me').set(headers)).status).toBe(401);
  });

  it('uses the role from the database, not the token: a doctor cannot claim to be a reviewer', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    const lying = jwt.sign({ sub: String(doctor._id), role: 'reviewer' }, env.JWT_SECRET);
    const res = await request(app).get('/api/requests?queue=unclaimed').set('Authorization', `Bearer ${lying}`);
    expect(res.status).toBe(400); // treated as a doctor: the reviewer-only queue filter is refused
  });
});

describe('unexpected errors', () => {
  it('return 500 INTERNAL_ERROR without the internal message or stack', async () => {
    const doctor = await createUser(ROLES.DOCTOR);
    vi.spyOn(requestService, 'listRequests').mockRejectedValue(new Error('secret connection string leaked'));
    const res = await request(app).get('/api/requests').set(authHeader(doctor));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
  });
});

// No route reaches these branches today: Zod checks input before Mongoose sees it, and no endpoint
// inserts a unique value a client controls. They are forced through a mocked service so the mapping
// is still proven if a future route does reach them (Code0 log entry 10).
describe('database errors mapped by the error middleware', () => {
  const mongoose = require('mongoose');
  const validationError = () => {
    const err = new mongoose.Error.ValidationError();
    err.addError('urgency', new mongoose.Error.ValidatorError({ path: 'urgency', message: 'Invalid urgency' }));
    return err;
  };
  const duplicate = Object.assign(new Error('E11000 duplicate key'), { code: 11000, keyValue: { requestNo: 'PA-1' } });
  const castError = new mongoose.Error.CastError('ObjectId', 'nope', '_id');

  it.each([
    ['Mongoose validation', validationError(), 400, { code: 'VALIDATION_ERROR', message: 'Data validation failed', details: [{ field: 'urgency', message: 'Invalid urgency' }] }],
    ['duplicate key', duplicate, 409, { code: 'DUPLICATE', message: 'A record with this value already exists', details: { requestNo: 'PA-1' } }],
    ['cast error', castError, 404, { code: 'NOT_FOUND', message: expect.any(String) }],
  ])('%s becomes the standard error shape', async (_name, thrown, status, error) => {
    const doctor = await createUser(ROLES.DOCTOR);
    vi.spyOn(requestService, 'listRequests').mockRejectedValue(thrown);
    const res = await request(app).get('/api/requests').set(authHeader(doctor));
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error });
  });
});

describe('security headers and limits', () => {
  it('sets helmet security headers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('validation messages a user can read', () => {
  const v = require('../src/validators/request.validators');
  const messages = (schema, body) => schema.safeParse(body).error.issues.map((i) => i.message);
  const RAW = /Too small|Too big|expected|Invalid input|received/;

  it.each([
    ['respond', v.respondBody, {}],
    ['P2P request', v.p2pRequestBody, { reason: ' ' }],
    ['P2P outcome', v.p2pOutcomeBody, {}],
    ['deny', v.decisionBody, { outcome: 'deny' }],
    ['request info', v.decisionBody, { outcome: 'request_info', message: 'x'.repeat(2001) }],
  ])('%s: no raw Zod wording', (_name, schema, body) => {
    const found = messages(schema, body);
    expect(found.length).toBeGreaterThan(0);
    for (const m of found) expect(m).not.toMatch(RAW);
  });
});
