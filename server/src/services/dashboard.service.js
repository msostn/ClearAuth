// Hospital admin numbers. Both functions only count requests that have been submitted:
// drafts are the doctor's working notes and stay out of the admin's view (see scopeFilter).
const PriorAuthRequest = require('../models/PriorAuthRequest');
const Hospital = require('../models/Hospital');
const User = require('../models/User');
const { ROLES, STATUSES: S, CLOCK_RUNNING_STATUSES, DENIAL_REASONS } = require('../domain/constants');

const HOUR_MS = 60 * 60 * 1000;

// Waiting on someone: the plan (SUBMITTED, IN_REVIEW, P2P_REQUESTED) or the doctor (PENDING_INFO).
const OPEN = [S.SUBMITTED, S.IN_REVIEW, S.PENDING_INFO, S.P2P_REQUESTED];
// Where the request ended up refused. APPROVED includes denials overturned at peer-to-peer.
const REFUSED = [S.DENIED, S.DENIAL_UPHELD, S.APPEAL_FILED];

// Small expression helpers for $group: count documents where `condition` is true.
const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
const statusIn = (statuses) => ({ $in: ['$status', statuses] });

const submittedAt = (user) => ({ hospital: user.hospital, submittedAt: { $exists: true } });
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Hospital KPIs in one aggregation: $facet runs several pipelines over the same matched
 * documents in a single round trip, so every number on the dashboard comes from one snapshot.
 */
async function hospitalDashboard(user, now = new Date()) {
  const [[facets], hospital] = await Promise.all([
    PriorAuthRequest.aggregate([
      { $match: submittedAt(user) },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          bySpecialty: [
            {
              $group: {
                _id: '$specialty',
                total: { $sum: 1 },
                open: countIf(statusIn(OPEN)),
                overdue: countIf({ $and: [statusIn(OPEN), '$overdue'] }),
                approved: countIf({ $eq: ['$status', S.APPROVED] }),
                refused: countIf(statusIn(REFUSED)),
              },
            },
            { $sort: { _id: 1 } },
          ],
          // Reasons given at the first decision, including denials later overturned.
          denialReasons: [
            { $match: { 'decision.outcome': 'denied' } },
            { $group: { _id: '$decision.reasonCode', count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
          ],
          // Time from submission to the plan's first decision; "late" means the deadline passed first.
          decisions: [
            { $match: { 'decision.at': { $exists: true } } },
            {
              $group: {
                _id: null,
                count: { $sum: 1 },
                avgMs: { $avg: { $subtract: ['$decision.at', '$submittedAt'] } },
                late: countIf({ $gt: ['$decision.at', '$dueAt'] }),
              },
            },
          ],
          peerToPeer: [
            { $match: { 'p2p.requestedAt': { $exists: true } } },
            {
              $group: {
                _id: null,
                requested: { $sum: 1 },
                overturned: countIf({ $eq: ['$p2p.outcome', 'overturned'] }),
                upheld: countIf({ $eq: ['$p2p.outcome', 'upheld'] }),
              },
            },
          ],
          // Clock running, not yet overdue, but due within 24 hours.
          dueSoon: [
            {
              $match: {
                status: { $in: CLOCK_RUNNING_STATUSES },
                overdue: false,
                dueAt: { $gte: now, $lte: new Date(now.getTime() + 24 * HOUR_MS) },
              },
            },
            { $count: 'count' },
          ],
        },
      },
    ]),
    Hospital.findById(user.hospital).select('name').lean(),
  ]);

  const byStatus = Object.fromEntries(
    Object.values(S)
      .filter((status) => status !== S.DRAFT)
      .map((status) => [status, 0]),
  );
  facets.byStatus.forEach(({ _id, count }) => (byStatus[_id] = count));

  const sum = (statuses) => statuses.reduce((total, status) => total + byStatus[status], 0);
  const approved = byStatus[S.APPROVED];
  const refused = sum(REFUSED);
  const decisions = facets.decisions[0];
  const { _id, ...p2p } = facets.peerToPeer[0] || { requested: 0, overturned: 0, upheld: 0 };
  const p2pDecided = p2p.overturned + p2p.upheld;

  return {
    hospital: hospital ? { _id: hospital._id, name: hospital.name } : null,
    generatedAt: now,
    totals: {
      submitted: sum(Object.keys(byStatus)),
      open: sum(OPEN),
      overdue: facets.bySpecialty.reduce((total, s) => total + s.overdue, 0),
      dueSoon: facets.dueSoon[0] ? facets.dueSoon[0].count : 0,
      approved,
      refused,
      // Share of finished requests that ended approved. null until something has finished.
      approvalRate: approved + refused ? round1((approved / (approved + refused)) * 100) : null,
      avgDecisionHours: decisions ? round1(decisions.avgMs / HOUR_MS) : null,
      decidedLate: decisions ? decisions.late : 0,
    },
    byStatus,
    bySpecialty: facets.bySpecialty.map(({ _id, ...counts }) => ({ specialty: _id, ...counts })),
    denialReasons: facets.denialReasons.map(({ _id, count }) => ({
      reasonCode: _id,
      label: DENIAL_REASONS[_id] || _id,
      count,
    })),
    peerToPeer: {
      ...p2p,
      overturnRate: p2pDecided ? round1((p2p.overturned / p2pDecided) * 100) : null,
    },
  };
}

/** Doctors at the admin's hospital with their submitted-request counts (zeros for doctors with none). */
async function hospitalDoctors(user) {
  const [doctors, stats] = await Promise.all([
    User.find({ role: ROLES.DOCTOR, hospital: user.hospital }).select('name email specialty').sort({ name: 1 }).lean(),
    PriorAuthRequest.aggregate([
      { $match: submittedAt(user) },
      {
        $group: {
          _id: '$doctor',
          total: { $sum: 1 },
          open: countIf(statusIn(OPEN)),
          overdue: countIf({ $and: [statusIn(OPEN), '$overdue'] }),
          pendingInfo: countIf({ $eq: ['$status', S.PENDING_INFO] }),
          approved: countIf({ $eq: ['$status', S.APPROVED] }),
          refused: countIf(statusIn(REFUSED)),
        },
      },
    ]),
  ]);

  const byDoctor = new Map(stats.map(({ _id, ...counts }) => [String(_id), counts]));
  const empty = { total: 0, open: 0, overdue: 0, pendingInfo: 0, approved: 0, refused: 0 };
  return { doctors: doctors.map((d) => ({ ...d, ...(byDoctor.get(String(d._id)) || empty) })) };
}

module.exports = { hospitalDashboard, hospitalDoctors, OPEN, REFUSED };
