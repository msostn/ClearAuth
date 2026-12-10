const cron = require('node-cron');
const PriorAuthRequest = require('../models/PriorAuthRequest');
const { CLOCK_RUNNING_STATUSES } = require('../domain/constants');

/**
 * Flags requests whose decision deadline has passed while the plan still owes a decision.
 * One updateMany, safe to run repeatedly (idempotent).
 * @returns number of requests newly flagged
 */
async function markOverdue(now = new Date()) {
  const result = await PriorAuthRequest.updateMany(
    { status: { $in: CLOCK_RUNNING_STATUSES }, dueAt: { $lt: now }, overdue: false },
    { $set: { overdue: true } },
  );
  return result.modifiedCount;
}

// Every 15 minutes. Returns the task so the server can stop it on shutdown.
function startOverdueJob(schedule = '*/15 * * * *') {
  return cron.schedule(schedule, () => {
    markOverdue().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('Overdue job failed:', err);
    });
  });
}

module.exports = { markOverdue, startOverdueJob };
