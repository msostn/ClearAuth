const { z } = require('zod');
const { text } = require('./common');
const { SPECIALTIES } = require('../domain/constants');

// A hospital admin adding a doctor. Strict: the hospital and role come from the admin's account,
// never from the body, so an admin cannot create a reviewer or a doctor at another hospital.
const createDoctorBody = z
  .object({
    name: text(3, 100, 'Enter the doctor’s full name'),
    email: z.string({ error: 'Enter a valid email' }).trim().toLowerCase().email('Enter a valid email').max(200),
    specialty: z.enum(SPECIALTIES, { error: 'Choose a specialty' }),
    password: z
      .string({ error: 'Set a temporary password' })
      .min(10, 'Use at least 10 characters')
      .max(100, 'Keep this under 100 characters')
      .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use letters and at least one number'),
  })
  .strict();

module.exports = { createDoctorBody };
