// Append-only audit trail: one document per status change or notable action.
// Events are never edited, which is what makes the timeline trustworthy.
const mongoose = require('mongoose');
const { ROLES, STATUSES } = require('../domain/constants');

const { ObjectId } = mongoose.Schema.Types;

const eventSchema = new mongoose.Schema(
  {
    request: { type: ObjectId, ref: 'PriorAuthRequest', required: true },
    actor: { type: ObjectId, ref: 'User', required: true },
    role: { type: String, enum: Object.values(ROLES), required: true },
    action: { type: String, required: true }, // e.g. 'create', 'submit', 'deny'
    from: { type: String, enum: Object.values(STATUSES) },
    to: { type: String, enum: Object.values(STATUSES) },
    meta: { type: mongoose.Schema.Types.Mixed },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

eventSchema.index({ request: 1, at: -1 });

// Block every update path so events stay immutable.
function rejectUpdate() {
  throw new Error('Events are append-only and cannot be modified');
}
eventSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'], rejectUpdate);

module.exports = mongoose.model('Event', eventSchema);
