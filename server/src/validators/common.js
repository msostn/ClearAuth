const { z } = require('zod');
const mongoose = require('mongoose');

const objectId = z
  .string()
  .refine((v) => mongoose.Types.ObjectId.isValid(v), { message: 'Invalid id' });

const idParams = z.object({ id: objectId });

/**
 * Free text with messages a user can read. Zod's defaults ("Too small: expected string to have >=5
 * characters", "expected string, received undefined") would reach the form as-is, so every text field
 * the UI shows an error for is built here: `prompt` is used when the field is missing or too short.
 */
const text = (min, max, prompt) =>
  z
    .string({ error: prompt })
    .trim()
    .min(min, prompt)
    .max(max, `Keep this under ${max} characters`);

module.exports = { objectId, idParams, text };
