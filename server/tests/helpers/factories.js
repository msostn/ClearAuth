// Small builders so each test sets up only what it needs.
const Hospital = require('../../src/models/Hospital');
const User = require('../../src/models/User');
const { signToken } = require('../../src/services/auth.service');
const { ROLES } = require('../../src/domain/constants');

const PASSWORD = 'Test@12345';
let counter = 0;

async function createHospital(name) {
  counter += 1;
  return Hospital.create({ name: name || `Test Hospital ${counter}` });
}

async function createUser(role, overrides = {}) {
  counter += 1;
  const base = {
    name: `${role} ${counter}`,
    email: `${role}${counter}@example.test`,
    role,
    passwordHash: await User.hashPassword(PASSWORD),
  };
  if (role === ROLES.DOCTOR || role === ROLES.HOSPITAL_ADMIN) {
    base.hospital = overrides.hospital || (await createHospital())._id;
  }
  if (role === ROLES.DOCTOR || role === ROLES.REVIEWER) base.specialty = 'Orthopedics';
  if (role === ROLES.PATIENT) base.memberId = `EHP-${100000 + counter}`;

  return User.create({ ...base, ...overrides });
}

const authHeader = (user) => ({ Authorization: `Bearer ${signToken(user)}` });

/**
 * Inserts a request directly (bypassing the API), for tests that need a given starting state.
 * Pass `doctor` / `patient` users to control ownership; anything else overrides fields.
 */
async function createRequestDoc({ doctor, patient, ...fields } = {}) {
  const PriorAuthRequest = require('../../src/models/PriorAuthRequest');
  const owner = doctor || (await createUser(ROLES.DOCTOR));
  const person = patient || (await createUser(ROLES.PATIENT));
  return PriorAuthRequest.create({
    patient: person._id,
    doctor: owner._id,
    hospital: owner.hospital,
    serviceCode: 'MRI_LUMBAR',
    specialty: 'Orthopedics',
    ...fields,
  });
}

module.exports = { PASSWORD, createHospital, createUser, authHeader, createRequestDoc };
