const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { ROLES } = require('../domain/constants');

const emailTaken = () =>
  ApiError.conflict('EMAIL_TAKEN', 'An account with this email already exists', [
    { field: 'body.email', message: 'An account with this email already exists' },
  ]);

/**
 * A hospital admin adds a doctor to their own hospital. The admin sets a temporary password and
 * passes it on; the doctor signs in with it. Returns the doctor in the doctors-table shape.
 */
async function createDoctor(admin, { name, email, specialty, password }) {
  if (await User.exists({ email })) throw emailTaken();
  try {
    const doctor = await User.create({
      name,
      email,
      specialty,
      role: ROLES.DOCTOR,
      hospital: admin.hospital,
      passwordHash: await User.hashPassword(password),
    });
    return { _id: doctor._id, name: doctor.name, email: doctor.email, specialty: doctor.specialty };
  } catch (err) {
    // Two admins adding the same email at once: the unique index stops the second one.
    if (err.code === 11000) throw emailTaken();
    throw err;
  }
}

module.exports = { createDoctor };
