// Demo data: one hospital, eight users and fourteen requests covering every status.
// Fictional people and organisations only. Used by `npm run seed` and by tests/demo-data.test.js.
//
// Requests are built by calling the real service functions (createDraft, submit, claim, decide...),
// so every rule applies: evidence checks, specialty matching, assignment, one event per change.
// Services stamp everything "now", so afterwards backdate() spreads each request's history over the
// past days. That is the only place history is rewritten, and only in this demo script: it writes
// to the raw collections because the app itself blocks event edits.
const Hospital = require('../src/models/Hospital');
const User = require('../src/models/User');
const PriorAuthRequest = require('../src/models/PriorAuthRequest');
const Event = require('../src/models/Event');
const service = require('../src/services/request.service');
const { getService } = require('../src/domain/serviceCatalog');
const { computeDueAt } = require('../src/domain/deadlines');
const { ROLES, STATUSES, CLOCK_RUNNING_STATUSES } = require('../src/domain/constants');

const DEMO_PASSWORD = 'Demo@12345';
const PLAN = 'Evergreen Health Plan (Medicare Advantage)';
const HOUR_MS = 60 * 60 * 1000;

const USERS = [
  { key: 'chen', name: 'Dr. Maya Chen', email: 'maya.chen@riverside.test', role: ROLES.DOCTOR, specialty: 'Orthopedics' },
  { key: 'okafor', name: 'Dr. Samuel Okafor', email: 'samuel.okafor@riverside.test', role: ROLES.DOCTOR, specialty: 'Cardiology' },
  { key: 'admin', name: 'Grace Hill', email: 'admin@riverside.test', role: ROLES.HOSPITAL_ADMIN },
  { key: 'brooks', name: 'Dr. Alan Brooks', email: 'alan.brooks@evergreen.test', role: ROLES.REVIEWER, specialty: 'Orthopedics', organization: PLAN },
  { key: 'raman', name: 'Dr. Priya Raman', email: 'priya.raman@evergreen.test', role: ROLES.REVIEWER, specialty: 'Cardiology', organization: PLAN },
  { key: 'diaz', name: 'Robert Diaz', email: 'robert.diaz@patient.test', role: ROLES.PATIENT, memberId: 'EHP-104233' },
  { key: 'park', name: 'Linda Park', email: 'linda.park@patient.test', role: ROLES.PATIENT, memberId: 'EHP-118902' },
  { key: 'walker', name: 'James Walker', email: 'james.walker@patient.test', role: ROLES.PATIENT, memberId: 'EHP-120451' },
];

// Plausible (simplified, non-real) clinical notes for each evidence item in the catalog.
const NOTES = {
  conservative_therapy: '8 weeks of physical therapy and NSAIDs with no lasting relief',
  physical_exam: 'Positive straight-leg raise on the left; reduced ankle reflex',
  symptom_duration: 'Low back pain radiating to the left leg for 10 weeks',
  prior_xray: 'Lumbar X-ray: degenerative changes at L4-5, no fracture',
  xray_oa: 'Weight-bearing X-ray: severe medial joint-space loss, osteophytes (grade 4)',
  failed_conservative: 'PT, bracing and two steroid injections over 5 months',
  functional_score: 'KOOS score 38; cannot walk more than one block',
  resting_ecg: 'Resting ECG: sinus rhythm, nonspecific ST changes',
  symptoms: 'Exertional chest pressure for 3 weeks, relieved by rest',
  risk_factors: 'Type 2 diabetes, hypertension, former smoker',
  stop_bang: 'STOP-BANG score 6 (high risk)',
  symptom_history: 'Loud snoring, witnessed apneas, daytime sleepiness (Epworth 15)',
};

const DIAGNOSES = {
  MRI_LUMBAR: 'M54.16 Radiculopathy, lumbar region',
  TKA: 'M17.11 Primary osteoarthritis, right knee',
  NUC_STRESS: 'I20.9 Angina pectoris, unspecified',
  PSG: 'G47.33 Obstructive sleep apnea',
};

const JUSTIFICATION = {
  MRI_LUMBAR: 'Persistent radicular symptoms with a neurological finding after 8 weeks of conservative care.',
  TKA: 'End-stage osteoarthritis with severe functional limitation after failed conservative treatment.',
  NUC_STRESS: 'Intermediate pre-test probability of coronary disease; resting ECG is not diagnostic.',
  PSG: 'High STOP-BANG score with witnessed apneas; diagnosis needed before treatment.',
};

const DENY = {
  outcome: 'deny',
  reasonCode: 'INSUFFICIENT_DOCUMENTATION',
  criteria: 'Plan imaging and procedure policy, section 4.2',
  notes: 'Conservative therapy dates and response are not documented in enough detail.',
};
const DENY_NECESSITY = {
  outcome: 'deny',
  reasonCode: 'NOT_MEDICALLY_NECESSARY',
  criteria: 'Plan cardiac imaging policy, section 2.1',
  notes: 'Exercise ECG should be tried first; patient can exercise.',
};

/**
 * Each scenario: who, what, and a list of steps. A step is [hoursAgo, action, ...args].
 * Every step writes exactly one event, so step i lines up with event i when backdating.
 */
const SCENARIOS = [
  // Still a draft: evidence incomplete, so it cannot be submitted yet.
  { doctor: 'chen', patient: 'diaz', serviceCode: 'MRI_LUMBAR', urgency: 'standard', evidence: ['symptom_duration', 'prior_xray'], steps: [[3, 'create']] },
  // Unclaimed, urgent, due within the next 24 hours.
  { doctor: 'okafor', patient: 'park', serviceCode: 'NUC_STRESS', urgency: 'urgent', steps: [[55, 'create'], [54, 'submit']] },
  // Unclaimed and overdue: the standard 7-day clock ran out.
  { doctor: 'chen', patient: 'walker', serviceCode: 'TKA', urgency: 'standard', steps: [[200, 'create'], [196, 'submit']] },
  // In review, on time.
  { doctor: 'chen', patient: 'park', serviceCode: 'MRI_LUMBAR', urgency: 'standard', steps: [[30, 'create'], [28, 'submit'], [5, 'claim', 'brooks']] },
  // In review and overdue (urgent, 72 hours passed).
  { doctor: 'okafor', patient: 'walker', serviceCode: 'NUC_STRESS', urgency: 'urgent', steps: [[90, 'create'], [86, 'submit'], [60, 'claim', 'raman']] },
  // Waiting on the doctor: the reviewer asked for more information.
  { doctor: 'okafor', patient: 'diaz', serviceCode: 'PSG', urgency: 'standard', steps: [[70, 'create'], [68, 'submit'], [40, 'claim', 'raman'], [38, 'requestInfo', 'raman', 'Please attach the overnight oximetry results if available.']] },
  // Approved on the first review.
  { doctor: 'chen', patient: 'park', serviceCode: 'TKA', urgency: 'standard', steps: [[150, 'create'], [148, 'submit'], [120, 'claim', 'brooks'], [118, 'approve', 'brooks']] },
  // Approved after an information request (the clock restarted when the doctor answered).
  { doctor: 'okafor', patient: 'diaz', serviceCode: 'NUC_STRESS', urgency: 'standard', steps: [[260, 'create'], [258, 'submit'], [230, 'claim', 'raman'], [228, 'requestInfo', 'raman', 'Please add the date of the last exercise ECG, if any.'], [200, 'respond', 'No prior exercise ECG; patient has knee arthritis limiting treadmill use.'], [180, 'claim', 'raman'], [176, 'approve', 'raman']] },
  // Denied: the doctor can now ask for a peer-to-peer review.
  { doctor: 'chen', patient: 'walker', serviceCode: 'MRI_LUMBAR', urgency: 'urgent', steps: [[50, 'create'], [49, 'submit'], [30, 'claim', 'brooks'], [26, 'deny', 'brooks', DENY]] },
  // Denied, then the doctor asked for a peer-to-peer review (waiting in the reviewer's P2P queue).
  { doctor: 'chen', patient: 'diaz', serviceCode: 'TKA', urgency: 'standard', steps: [[170, 'create'], [168, 'submit'], [140, 'claim', 'brooks'], [100, 'deny', 'brooks', DENY], [80, 'requestP2P', 'Therapy notes from both clinics are attached; happy to walk through them.']] },
  // Denied, then overturned at peer-to-peer (ends APPROVED).
  { doctor: 'okafor', patient: 'park', serviceCode: 'NUC_STRESS', urgency: 'standard', steps: [[300, 'create'], [296, 'submit'], [270, 'claim', 'raman'], [250, 'deny', 'raman', DENY_NECESSITY], [240, 'requestP2P', 'Patient cannot exercise because of knee arthritis, so exercise ECG is not an option.'], [220, 'p2pOverturn', 'raman', 'Agreed after the call: pharmacologic stress test is appropriate.']] },
  // Denial upheld at peer-to-peer.
  { doctor: 'chen', patient: 'park', serviceCode: 'MRI_LUMBAR', urgency: 'standard', steps: [[400, 'create'], [396, 'submit'], [300, 'claim', 'brooks'], [290, 'deny', 'brooks', DENY], [270, 'requestP2P', 'Symptoms worsened despite therapy.'], [250, 'p2pUphold', 'brooks', 'Policy requires 6 weeks of documented therapy; only 4 are documented.']] },
  // Denial upheld and then appealed (decided late: the deadline passed before the decision).
  { doctor: 'okafor', patient: 'walker', serviceCode: 'NUC_STRESS', urgency: 'urgent', steps: [[500, 'create'], [496, 'submit'], [430, 'claim', 'raman'], [410, 'deny', 'raman', DENY_NECESSITY], [400, 'requestP2P', 'Chest pain now occurs at rest.'], [390, 'p2pUphold', 'raman', 'Criteria not met on the information provided.'], [380, 'appeal']] },
  // Withdrawn while waiting on information.
  { doctor: 'chen', patient: 'walker', serviceCode: 'TKA', urgency: 'standard', steps: [[350, 'create'], [348, 'submit'], [330, 'claim', 'brooks'], [328, 'requestInfo', 'brooks', 'Please send the functional score form signed by the patient.'], [300, 'withdraw']] },
];

/** Runs one step through the real service. Returns nothing; the service records the event. */
function runStep(users, pa, [, action, ...args]) {
  const doctor = users[pa.doctorKey];
  const id = pa.id;
  switch (action) {
    case 'submit':
      return service.submit(doctor, id);
    case 'claim':
      return service.claim(users[args[0]], id);
    case 'approve':
      return service.decide(users[args[0]], id, { outcome: 'approve' });
    case 'deny':
      return service.decide(users[args[0]], id, args[1]);
    case 'requestInfo':
      return service.decide(users[args[0]], id, { outcome: 'request_info', message: args[1] });
    case 'respond':
      return service.respond(doctor, id, { message: args[0] });
    case 'requestP2P':
      return service.requestP2P(doctor, id, { reason: args[0] });
    case 'p2pOverturn':
      return service.recordP2POutcome(users[args[0]], id, { outcome: 'overturned', notes: args[1] });
    case 'p2pUphold':
      return service.recordP2POutcome(users[args[0]], id, { outcome: 'upheld', notes: args[1] });
    case 'withdraw':
      return service.withdraw(doctor, id);
    case 'appeal':
      return service.appeal(doctor, id);
    default:
      throw new Error(`Unknown demo step: ${action}`);
  }
}

/**
 * Moves one request's history into the past: event i gets time `times[i]`, and the request's own
 * timestamps (submittedAt, dueAt, decision.at...) follow the matching events. The overdue flag is
 * recomputed for the new times, as the overdue job would have set it.
 */
async function backdate(id, times, now) {
  const events = await Event.find({ request: id }).sort({ at: 1, _id: 1 }).lean();
  if (events.length !== times.length) throw new Error(`Expected ${times.length} events, found ${events.length}`);

  const request = await PriorAuthRequest.findById(id).lean();
  const set = { createdAt: times[0], updatedAt: times[times.length - 1] };
  let decisionAt = null;

  for (let i = 0; i < events.length; i += 1) {
    const at = times[i];
    await Event.collection.updateOne({ _id: events[i]._id }, { $set: { at } });
    switch (events[i].action) {
      case 'submit':
        Object.assign(set, { submittedAt: at, dueAt: computeDueAt(request.urgency, at) });
        break;
      case 'requestInfo':
        set['infoRequest.at'] = at;
        break;
      case 'respond':
        Object.assign(set, { 'infoRequest.respondedAt': at, dueAt: computeDueAt(request.urgency, at) });
        break;
      case 'approve':
      case 'deny':
        set['decision.at'] = at;
        decisionAt = decisionAt || at;
        break;
      case 'requestP2P':
        set['p2p.requestedAt'] = at;
        break;
      case 'p2pOverturn':
      case 'p2pUphold':
        set['p2p.at'] = at;
        break;
      default:
    }
  }

  // Overdue if the clock ran out before the first decision, or is still running and has run out.
  const clockEnd = decisionAt || (CLOCK_RUNNING_STATUSES.includes(request.status) ? now : null);
  set.overdue = Boolean(set.dueAt && clockEnd && set.dueAt < clockEnd);
  await PriorAuthRequest.collection.updateOne({ _id: request._id }, { $set: set });
}

/** Clears the database and loads the demo data. Returns a summary for logging and tests. */
async function seedDemoData({ now = new Date() } = {}) {
  await Promise.all([Hospital.deleteMany({}), User.deleteMany({}), PriorAuthRequest.deleteMany({}), Event.deleteMany({})]);
  // Build indexes first so unique constraints (email, requestNo, idempotencyKey) apply from the start.
  await Promise.all([Hospital.syncIndexes(), User.syncIndexes(), PriorAuthRequest.syncIndexes(), Event.syncIndexes()]);

  const hospital = await Hospital.create({ name: 'Riverside General Hospital' });
  const passwordHash = await User.hashPassword(DEMO_PASSWORD);
  const users = {};
  for (const { key, ...fields } of USERS) {
    const needsHospital = fields.role === ROLES.DOCTOR || fields.role === ROLES.HOSPITAL_ADMIN;
    users[key] = await User.create({ ...fields, passwordHash, ...(needsHospital && { hospital: hospital._id }) });
  }

  for (const scenario of SCENARIOS) {
    const catalogEntry = getService(scenario.serviceCode);
    const evidenceKeys = scenario.evidence || catalogEntry.requiredEvidence.map((e) => e.key);
    const doc = await service.createDraft(users[scenario.doctor], {
      patientId: users[scenario.patient]._id,
      serviceCode: scenario.serviceCode,
      urgency: scenario.urgency,
      diagnosis: DIAGNOSES[scenario.serviceCode],
      justification: scenario.evidence ? undefined : JUSTIFICATION[scenario.serviceCode],
      evidence: evidenceKeys.map((key) => ({ key, note: NOTES[key] })),
    });

    const pa = { id: doc._id, doctorKey: scenario.doctor };
    for (const step of scenario.steps.slice(1)) await runStep(users, pa, step);
    await backdate(doc._id, scenario.steps.map(([hoursAgo]) => new Date(now.getTime() - hoursAgo * HOUR_MS)), now);
  }

  return {
    hospital,
    users: USERS.map(({ name, email, role }) => ({ name, email, role })),
    requests: SCENARIOS.length,
    password: DEMO_PASSWORD,
  };
}

module.exports = { seedDemoData, DEMO_PASSWORD, SCENARIOS };
