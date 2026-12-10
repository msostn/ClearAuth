/* eslint-disable no-console */
// Resets the database to a known demo state. Fictional people and organisations only.
// Run: npm run seed
const env = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const Hospital = require('../src/models/Hospital');
const User = require('../src/models/User');
const PriorAuthRequest = require('../src/models/PriorAuthRequest');
const Event = require('../src/models/Event');
const { ROLES } = require('../src/domain/constants');

// Shared demo password for every seeded account (shown on the login page's demo buttons).
const DEMO_PASSWORD = 'Demo@12345';
const PLAN = 'Evergreen Health Plan (Medicare Advantage)';

async function seed() {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database');

  await connectDB(env.MONGODB_URI);
  await Promise.all([Hospital.deleteMany({}), User.deleteMany({}), PriorAuthRequest.deleteMany({}), Event.deleteMany({})]);

  const hospital = await Hospital.create({ name: 'Riverside General Hospital' });
  const passwordHash = await User.hashPassword(DEMO_PASSWORD);

  const users = [
    { name: 'Dr. Maya Chen', email: 'maya.chen@riverside.test', role: ROLES.DOCTOR, specialty: 'Orthopedics', hospital: hospital._id },
    { name: 'Dr. Samuel Okafor', email: 'samuel.okafor@riverside.test', role: ROLES.DOCTOR, specialty: 'Cardiology', hospital: hospital._id },
    { name: 'Grace Hill', email: 'admin@riverside.test', role: ROLES.HOSPITAL_ADMIN, hospital: hospital._id },
    { name: 'Dr. Alan Brooks', email: 'alan.brooks@evergreen.test', role: ROLES.REVIEWER, specialty: 'Orthopedics', organization: PLAN },
    { name: 'Dr. Priya Raman', email: 'priya.raman@evergreen.test', role: ROLES.REVIEWER, specialty: 'Cardiology', organization: PLAN },
    { name: 'Robert Diaz', email: 'robert.diaz@patient.test', role: ROLES.PATIENT, memberId: 'EHP-104233' },
    { name: 'Linda Park', email: 'linda.park@patient.test', role: ROLES.PATIENT, memberId: 'EHP-118902' },
    { name: 'James Walker', email: 'james.walker@patient.test', role: ROLES.PATIENT, memberId: 'EHP-120451' },
  ];

  await User.insertMany(users.map((u) => ({ ...u, passwordHash })));
  // Build indexes now so unique constraints apply from the first request.
  await Promise.all([User.syncIndexes(), PriorAuthRequest.syncIndexes(), Event.syncIndexes()]);

  console.log(`Seeded 1 hospital and ${users.length} users. Demo password: ${DEMO_PASSWORD}`);
  users.forEach((u) => console.log(`  ${u.role.padEnd(15)} ${u.email}`));
  // TODO (Day 1): once the request service works, seed ~12 requests covering every status.
}

seed()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(disconnectDB);
