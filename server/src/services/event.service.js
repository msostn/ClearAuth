const Event = require('../models/Event');

/**
 * Appends one audit event. Call it after every successful status change.
 * @param {{ request, actor, action, from?, to?, meta? }} input — request/actor may be docs or ids
 */
function recordEvent({ request, actor, action, from, to, meta }) {
  return Event.create({
    request: request._id || request,
    actor: actor._id || actor,
    role: actor.role,
    action,
    from,
    to,
    meta,
  });
}

module.exports = { recordEvent };
