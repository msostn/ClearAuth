// Pure unit tests: no database, no HTTP.
process.env.NODE_ENV = 'test';

const { assertTransition, availableActions } = require('../src/domain/transitions');
const { computeDueAt, isOverdue } = require('../src/domain/deadlines');
const { ROLES, STATUSES } = require('../src/domain/constants');

const doctor = { role: ROLES.DOCTOR, specialty: 'Orthopedics' };
const orthoReviewer = { role: ROLES.REVIEWER, specialty: 'Orthopedics' };
const cardioReviewer = { role: ROLES.REVIEWER, specialty: 'Cardiology' };
const req = (status) => ({ status, specialty: 'Orthopedics' });

describe('assertTransition', () => {
  it('allows a doctor to submit a draft', () => {
    expect(assertTransition('submit', req(STATUSES.DRAFT), doctor).to).toBe(STATUSES.SUBMITTED);
  });

  it('rejects the wrong role with 403 FORBIDDEN_ROLE', () => {
    expect(() => assertTransition('approve', req(STATUSES.IN_REVIEW), doctor)).toThrow(
      expect.objectContaining({ status: 403, code: 'FORBIDDEN_ROLE' }),
    );
  });

  it('rejects a move from the wrong status with 409 INVALID_TRANSITION', () => {
    expect(() => assertTransition('approve', req(STATUSES.DRAFT), orthoReviewer)).toThrow(
      expect.objectContaining({ status: 409, code: 'INVALID_TRANSITION' }),
    );
  });

  it('lets any reviewer approve but only a same-specialty reviewer deny', () => {
    expect(() => assertTransition('approve', req(STATUSES.IN_REVIEW), cardioReviewer)).not.toThrow();
    expect(() => assertTransition('deny', req(STATUSES.IN_REVIEW), cardioReviewer)).toThrow(
      expect.objectContaining({ status: 403, code: 'SPECIALTY_MISMATCH' }),
    );
    expect(() => assertTransition('deny', req(STATUSES.IN_REVIEW), orthoReviewer)).not.toThrow();
  });

  it('lists available actions for the UI', () => {
    expect(availableActions(req(STATUSES.IN_REVIEW), cardioReviewer).sort()).toEqual(['approve', 'requestInfo']);
    expect(availableActions(req(STATUSES.DRAFT), doctor).sort()).toEqual(['submit', 'withdraw']);
  });
});

describe('deadlines', () => {
  const t0 = new Date('2026-03-02T09:00:00Z');

  it('gives urgent requests 72 hours', () => {
    expect(computeDueAt('urgent', t0).toISOString()).toBe('2026-03-05T09:00:00.000Z');
  });

  it('gives standard requests 7 calendar days', () => {
    expect(computeDueAt('standard', t0).toISOString()).toBe('2026-03-09T09:00:00.000Z');
  });

  it('detects overdue', () => {
    expect(isOverdue(t0, new Date('2026-03-02T09:00:01Z'))).toBe(true);
    expect(isOverdue(t0, new Date('2026-03-02T08:59:59Z'))).toBe(false);
    expect(isOverdue(null)).toBe(false);
  });
});
