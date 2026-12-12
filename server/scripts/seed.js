/* eslint-disable no-console */
// Resets the database to a known demo state. Fictional people and organisations only.
// Run: npm run seed
const env = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedDemoData } = require('./demo-data');

async function seed() {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database');

  await connectDB(env.MONGODB_URI);
  const summary = await seedDemoData();

  console.log(`Seeded ${summary.hospital.name}, ${summary.users.length} users and ${summary.requests} requests.`);
  console.log(`Demo password for every account: ${summary.password}`);
  summary.users.forEach((u) => console.log(`  ${u.role.padEnd(15)} ${u.email}`));
}

seed()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(disconnectDB);
