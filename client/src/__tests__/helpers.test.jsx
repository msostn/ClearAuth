import { render, screen } from '@testing-library/react';
import DeadlineChip from '../components/DeadlineChip';
import { formErrorsFrom } from '../utils/errors';

describe('DeadlineChip with a status', () => {
  const soon = new Date(Date.now() + 5 * 3600_000).toISOString();

  it('counts down while the plan owes a decision', () => {
    render(<DeadlineChip dueAt={soon} status="IN_REVIEW" />);
    expect(screen.getByText(/Due in \dh/)).toBeInTheDocument();
  });

  it('shows the clock as paused while waiting on the doctor', () => {
    render(<DeadlineChip dueAt={soon} status="PENDING_INFO" />);
    expect(screen.getByText('Clock paused')).toBeInTheDocument();
  });

  it('shows nothing once decided, even for a past deadline', () => {
    render(<DeadlineChip dueAt="2020-01-01T00:00:00Z" status="APPROVED" />);
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
  });
});

describe('formErrorsFrom', () => {
  it('maps validation and missing-evidence details onto form fields', () => {
    expect(
      formErrorsFrom({ code: 'VALIDATION_ERROR', message: 'x', details: [{ field: 'body.criteria', message: 'Cite the criteria used' }, { field: 'body.evidence.1.note', message: 'Too short' }] }).fields,
    ).toEqual({ criteria: 'Cite the criteria used', evidence: 'Too short' });
    expect(formErrorsFrom({ code: 'MISSING_EVIDENCE', message: 'x', details: [{ key: 'xray_oa' }, { key: 'justification' }] }).fields).toEqual({
      'evidence.xray_oa': 'Required before submitting',
      justification: 'Required before submitting',
    });
  });
});
