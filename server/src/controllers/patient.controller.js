const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const { ROLES } = require('../domain/constants');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Doctor's patient picker: search by name or member ID.
const searchPatients = asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim().slice(0, 50);
  const filter = { role: ROLES.PATIENT };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { memberId: rx }];
  }
  const patients = await User.find(filter).select('name memberId').sort({ name: 1 }).limit(20).lean();
  res.json({ patients });
});

module.exports = { searchPatients };
