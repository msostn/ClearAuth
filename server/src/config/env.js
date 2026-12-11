// Loads and validates environment variables once, at startup.
// Failing fast here beats a confusing crash later (e.g. jwt.sign with an undefined secret).
require('dotenv').config();
const { z } = require('zod');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/clearauth'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
});

// Tests set their own values so they never depend on a local .env file.
const raw =
  process.env.NODE_ENV === 'test'
    ? { ...process.env, JWT_SECRET: process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-123' }
    : process.env;

const parsed = schema.safeParse(raw);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

module.exports = parsed.data;
