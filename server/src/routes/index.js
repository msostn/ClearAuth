const express = require('express');
const rateLimit = require('express-rate-limit');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { idParams } = require('../validators/common');
const { loginBody } = require('../validators/auth.validators');
const v = require('../validators/request.validators');
const { createDoctorBody } = require('../validators/hospital.validators');
const { ROLES } = require('../domain/constants');

const auth = require('../controllers/auth.controller');
const catalog = require('../controllers/catalog.controller');
const patients = require('../controllers/patient.controller');
const requests = require('../controllers/request.controller');
const dashboard = require('../controllers/dashboard.controller');
const hospital = require('../controllers/hospital.controller');

const { DOCTOR, REVIEWER, HOSPITAL_ADMIN } = ROLES;
const router = express.Router();

// Brute-force protection on login.
// 50 login attempts per IP per 15 minutes. The handler sends the block through the error middleware,
// so it arrives in the standard { error: { code, message } } shape like every other error.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(new ApiError(429, 'RATE_LIMITED', 'Too many sign-in attempts. Try again in 15 minutes.')),
});

router.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Auth
router.post('/auth/login', loginLimiter, validate({ body: loginBody }), auth.login);
router.get('/auth/me', authenticate, auth.me);

// These prefixes require a valid token. Scoped to prefixes (not router.use(authenticate))
// so an unknown /api route still returns 404 instead of 401.
router.use(['/catalog', '/patients', '/requests', '/dashboard', '/hospital'], authenticate);

// Catalog
router.get('/catalog/services', catalog.listServices);
router.get('/catalog/denial-reasons', catalog.listDenialReasons);

// Patients (doctor's patient picker)
router.get('/patients', requireRole(DOCTOR), patients.searchPatients);

// Requests
const byId = validate({ params: idParams });
router.get('/requests', validate({ query: v.listQuery }), requests.list);
router.post('/requests', requireRole(DOCTOR), validate({ body: v.createRequestBody }), requests.create);
router.get('/requests/:id', byId, requests.getOne);
router.patch('/requests/:id', requireRole(DOCTOR), byId, validate({ body: v.updateDraftBody }), requests.updateDraft);
router.get('/requests/:id/events', byId, requests.events);

// Workflow actions (role is checked again inside assertTransition)
router.post('/requests/:id/submit', requireRole(DOCTOR), byId, requests.submit);
router.post('/requests/:id/claim', requireRole(REVIEWER), byId, requests.claim);
router.post('/requests/:id/decision', requireRole(REVIEWER), byId, validate({ body: v.decisionBody }), requests.decide);
router.post('/requests/:id/respond', requireRole(DOCTOR), byId, validate({ body: v.respondBody }), requests.respond);
router.post('/requests/:id/p2p', requireRole(DOCTOR), byId, validate({ body: v.p2pRequestBody }), requests.requestP2P);
router.post('/requests/:id/p2p/outcome', requireRole(REVIEWER), byId, validate({ body: v.p2pOutcomeBody }), requests.recordP2POutcome);
router.post('/requests/:id/withdraw', requireRole(DOCTOR), byId, requests.withdraw);
router.post('/requests/:id/appeal', requireRole(DOCTOR), byId, requests.appeal);

// Hospital admin
router.get('/dashboard/hospital', requireRole(HOSPITAL_ADMIN), dashboard.hospital);
router.get('/hospital/doctors', requireRole(HOSPITAL_ADMIN), dashboard.doctors);
router.post('/hospital/doctors', requireRole(HOSPITAL_ADMIN), validate({ body: createDoctorBody }), hospital.createDoctor);

module.exports = router;
