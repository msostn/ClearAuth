const crypto = require('crypto');
const mongoose = require('mongoose');
const { STATUSES, URGENCY, SPECIALTIES, DENIAL_REASONS } = require('../domain/constants');
const { SERVICES } = require('../domain/serviceCatalog');

const { ObjectId } = mongoose.Schema.Types;

const evidenceSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    note: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const decisionSchema = new mongoose.Schema(
  {
    outcome: { type: String, enum: ['approved', 'denied'], required: true },
    reasonCode: { type: String, enum: Object.keys(DENIAL_REASONS) },
    criteria: { type: String, trim: true },
    notes: { type: String, trim: true }, // internal: hidden from patients
    by: { type: ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const infoRequestSchema = new mongoose.Schema(
  {
    message: { type: String, required: true, trim: true },
    by: { type: ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
    response: { type: String, trim: true },
    respondedAt: Date,
  },
  { _id: false },
);

const p2pSchema = new mongoose.Schema(
  {
    reason: { type: String, trim: true },
    requestedAt: Date,
    outcome: { type: String, enum: ['overturned', 'upheld'] },
    notes: { type: String, trim: true },
    by: { type: ObjectId, ref: 'User' },
    at: Date,
  },
  { _id: false },
);

const priorAuthRequestSchema = new mongoose.Schema(
  {
    requestNo: {
      type: String,
      unique: true,
      default: () => `PA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    },
    patient: { type: ObjectId, ref: 'User', required: true },
    doctor: { type: ObjectId, ref: 'User', required: true },
    hospital: { type: ObjectId, ref: 'Hospital', required: true },

    serviceCode: { type: String, enum: SERVICES.map((s) => s.code), required: true },
    specialty: { type: String, enum: SPECIALTIES, required: true }, // copied from the catalog at creation
    urgency: { type: String, enum: Object.values(URGENCY), default: URGENCY.STANDARD },
    diagnosis: { type: String, trim: true, maxlength: 200 }, // e.g. ICD-10 code + description
    justification: { type: String, trim: true, maxlength: 5000 },
    evidence: { type: [evidenceSchema], default: [] },

    status: { type: String, enum: Object.values(STATUSES), default: STATUSES.DRAFT },
    submittedAt: Date,
    dueAt: Date,
    overdue: { type: Boolean, default: false },
    assignedReviewer: { type: ObjectId, ref: 'User' },

    decision: decisionSchema,
    infoRequest: infoRequestSchema,
    p2p: p2pSchema,

    // Set from the Idempotency-Key header on submit, so a retried submit is recognised.
    idempotencyKey: { type: String },
  },
  { timestamps: true },
);

// Reviewer queue: by status, soonest deadline first.
priorAuthRequestSchema.index({ status: 1, dueAt: 1 });
// Hospital admin views and dashboard.
priorAuthRequestSchema.index({ hospital: 1, status: 1 });
// Doctor's "My Requests".
priorAuthRequestSchema.index({ doctor: 1, status: 1 });
// Patient's "My Authorizations".
priorAuthRequestSchema.index({ patient: 1, createdAt: -1 });
// Same key can never be attached to two requests.
priorAuthRequestSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('PriorAuthRequest', priorAuthRequestSchema);
