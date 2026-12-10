// Decision deadlines from CMS-0057-F (in effect from 2026 for Medicare Advantage and Medicaid):
// urgent (expedited) requests within 72 hours, standard requests within 7 calendar days.
const { URGENCY } = require('./constants');

const HOUR_MS = 60 * 60 * 1000;
const DEADLINE_HOURS = Object.freeze({
  [URGENCY.URGENT]: 72,
  [URGENCY.STANDARD]: 7 * 24,
});

function computeDueAt(urgency, from = new Date()) {
  const hours = DEADLINE_HOURS[urgency];
  if (!hours) throw new Error(`Unknown urgency: ${urgency}`);
  return new Date(from.getTime() + hours * HOUR_MS);
}

function isOverdue(dueAt, now = new Date()) {
  return Boolean(dueAt) && new Date(dueAt).getTime() < now.getTime();
}

module.exports = { DEADLINE_HOURS, computeDueAt, isOverdue };
