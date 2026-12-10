const ApiError = require('../utils/ApiError');
// const PriorAuthRequest = require('../models/PriorAuthRequest');

// TODO (F15): hospital KPIs with one aggregation pipeline, scoped to user.hospital:
// - counts by status ($group on status)
// - open (not in a final status), overdue (overdue: true)
// - approval rate = approved / (approved + denied + denial upheld)
// - average decision hours = avg(decision.at - submittedAt)
// - P2P overturns = count of p2p.outcome === 'overturned'
// Tip: $facet runs several of these in one round trip.
async function hospitalDashboard(_user) {
  throw ApiError.notImplemented('hospital dashboard');
}

module.exports = { hospitalDashboard };
