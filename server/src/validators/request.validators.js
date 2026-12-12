const { z } = require('zod');
const { objectId } = require('./common');
const { STATUSES, URGENCY, DENIAL_REASONS, SPECIALTIES } = require('../domain/constants');
const { SERVICES } = require('../domain/serviceCatalog');

const serviceCode = z.enum(SERVICES.map((s) => s.code));
const evidenceItem = z.object({
  key: z.string().trim().min(1),
  note: z.string().trim().min(3, 'Evidence note is too short').max(2000),
});

const draftFields = {
  patientId: objectId,
  serviceCode,
  urgency: z.enum(Object.values(URGENCY)),
  diagnosis: z.string().trim().max(200),
  justification: z.string().trim().max(5000),
  evidence: z.array(evidenceItem).max(20),
};

const createRequestBody = z
  .object({
    ...draftFields,
    urgency: draftFields.urgency.default(URGENCY.STANDARD),
    diagnosis: draftFields.diagnosis.optional(),
    justification: draftFields.justification.optional(),
    evidence: draftFields.evidence.optional(),
  })
  .strict();

// Draft edits: any subset of the fields, with NO defaults. Built from draftFields rather than
// createRequestBody.partial(), because in Zod 4 .partial() keeps defaults: an edit that left out
// urgency came back as urgency 'standard' and silently downgraded urgent requests.
const updateDraftBody = z.object(draftFields).partial().strict();

const listQuery = z
  .object({
    status: z.enum(Object.values(STATUSES)).optional(),
    overdue: z.enum(['true', 'false']).optional(),
    queue: z.enum(['unclaimed', 'mine', 'p2p']).optional(), // reviewer only
    specialty: z.enum(SPECIALTIES).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

const decisionBody = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('approve'), notes: z.string().trim().max(2000).optional() }),
  z.object({
    outcome: z.literal('deny'),
    reasonCode: z.enum(Object.keys(DENIAL_REASONS), { error: 'Choose a denial reason' }),
    criteria: z.string().trim().min(5, 'Cite the criteria used').max(500),
    notes: z.string().trim().min(5, 'Explain the denial').max(2000),
  }),
  z.object({
    outcome: z.literal('request_info'),
    message: z.string().trim().min(5, 'Say what information is needed').max(2000),
  }),
]);

const respondBody = z
  .object({
    message: z.string().trim().min(5).max(2000),
    evidence: z.array(evidenceItem).max(20).optional(),
  })
  .strict();

const p2pRequestBody = z.object({ reason: z.string().trim().min(5).max(2000) }).strict();

const p2pOutcomeBody = z
  .object({
    outcome: z.enum(['overturned', 'upheld']),
    notes: z.string().trim().min(5).max(2000),
  })
  .strict();

module.exports = {
  createRequestBody,
  updateDraftBody,
  listQuery,
  decisionBody,
  respondBody,
  p2pRequestBody,
  p2pOutcomeBody,
};
