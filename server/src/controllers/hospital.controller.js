const asyncHandler = require('../utils/asyncHandler');
const hospitalService = require('../services/hospital.service');

const createDoctor = asyncHandler(async (req, res) => {
  res.status(201).json({ doctor: await hospitalService.createDoctor(req.user, req.body) });
});

module.exports = { createDoctor };
