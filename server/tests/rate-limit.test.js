// Phase 5: login rate limiting. In its own file because the limiter's counter lives in the routes
// module, and Vitest gives each test file fresh modules: no other test's logins count here.
const db = require('./helpers/testDb');
const request = require('supertest');
const createApp = require('../src/app');
const { createUser, PASSWORD } = require('./helpers/factories');
const { ROLES } = require('../src/domain/constants');

const app = createApp();

beforeAll(db.connect);
afterAll(db.close);

describe('login rate limit', () => {
  it('rate-limits login attempts with 429 in the standard error shape', async () => {
    const user = await createUser(ROLES.PATIENT);
    const attempt = () => request(app).post('/api/auth/login').send({ email: user.email, password: 'wrong' });

    for (let i = 0; i < 50; i += 1) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // Even the right password is refused until the window passes.
    const right = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    expect(right.status).toBe(429);
  });
});
