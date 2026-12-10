const { SERVICES } = require('../domain/serviceCatalog');
const { DENIAL_REASONS } = require('../domain/constants');

const listServices = (_req, res) => res.json({ services: SERVICES });

const listDenialReasons = (_req, res) =>
  res.json({
    reasons: Object.entries(DENIAL_REASONS).map(([code, label]) => ({ code, label })),
  });

module.exports = { listServices, listDenialReasons };
