const asyncHandler = require('../utils/asyncHandler');
const dashboardService = require('../services/dashboard.service');

const hospital = asyncHandler(async (req, res) => {
  res.json(await dashboardService.hospitalDashboard(req.user));
});

const doctors = asyncHandler(async (req, res) => {
  res.json(await dashboardService.hospitalDoctors(req.user));
});

module.exports = { hospital, doctors };
