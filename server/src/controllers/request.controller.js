const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/request.service');

// Thin HTTP layer: read input, call the service, shape the response.

const list = asyncHandler(async (req, res) => {
  res.json(await service.listRequests(req.user, req.query));
});

const create = asyncHandler(async (req, res) => {
  const request = await service.createDraft(req.user, req.body);
  res.status(201).json({ request: await service.toView(req.user, request) });
});

const getOne = asyncHandler(async (req, res) => {
  const request = await service.getRequestForUser(req.user, req.params.id);
  res.json({ request: await service.toView(req.user, request) });
});

const updateDraft = asyncHandler(async (req, res) => {
  const request = await service.updateDraft(req.user, req.params.id, req.body);
  res.json({ request: await service.toView(req.user, request) });
});

const submit = asyncHandler(async (req, res) => {
  const key = req.get('Idempotency-Key');
  const request = await service.submit(req.user, req.params.id, key);
  res.json({ request: await service.toView(req.user, request) });
});

// Builds a handler for actions shaped (user, id, body) -> request.
const action = (fn) =>
  asyncHandler(async (req, res) => {
    const request = await fn(req.user, req.params.id, req.body);
    res.json({ request: await service.toView(req.user, request) });
  });

const events = asyncHandler(async (req, res) => {
  res.json({ events: await service.listEvents(req.user, req.params.id) });
});

module.exports = {
  list,
  create,
  getOne,
  updateDraft,
  submit,
  claim: action(service.claim),
  decide: action(service.decide),
  respond: action(service.respond),
  requestP2P: action(service.requestP2P),
  recordP2POutcome: action(service.recordP2POutcome),
  withdraw: action(service.withdraw),
  appeal: action(service.appeal),
  events,
};
