const { z } = require('zod');
const { objectId, text } = require('./common');
const { STATUSES, URGENCY, DENIAL_REASONS, SPECIALTIES } = require('../domain/constants');
const { SERVICES } = require('../domain/serviceCatalog');

const serviceCode = z.enum(SERVICES.map((s) => s.code));
const evidenceItem = z.object({
  key: z.string().trim().min(1),
  note: text(3, 2000, 'Evidence note is too short'),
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
    criteria: text(5, 500, 'Cite the criteria used'),
    notes: text(5, 2000, 'Explain the denial'),
  }),
  z.object({
    outcome: z.literal('request_info'),
    message: text(5, 2000, 'Say what information is needed'),
  }),
]);

const respondBody = z
  .object({
    message: text(5, 2000, 'Answer the reviewer’s question'),
    evidence: z.array(evidenceItem).max(20).optional(),
  })
  .strict();

const p2pRequestBody = z.object({ reason: text(5, 2000, 'Say why the decision should be discussed') }).strict();

const p2pOutcomeBody = z
  .object({
    outcome: z.enum(['overturned', 'upheld'], { error: 'Choose the outcome of the call' }),
    notes: text(5, 2000, 'Summarise the call'),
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
