const { z } = require('zod');
const mongoose = require('mongoose');

const objectId = z
  .string()
  .refine((v) => mongoose.Types.ObjectId.isValid(v), { message: 'Invalid id' });

const idParams = z.object({ id: objectId });

module.exports = { objectId, idParams };
