import { render, screen } from '@testing-library/react';
import StatusBadge from '../StatusBadge';
import DeadlineChip, { describeDeadline } from '../DeadlineChip';

describe('StatusBadge', () => {
  it('shows staff wording by default', () => {
    render(<StatusBadge status="PENDING_INFO" />);
    expect(screen.getByText('Pending info')).toBeInTheDocument();
  });

  it('shows plain language for patients', () => {
    render(<StatusBadge status="PENDING_INFO" audience="patient" />);
    expect(screen.getByText('Plan asked for more details')).toBeInTheDocument();
  });
});

describe('DeadlineChip', () => {
  const now = new Date('2026-03-02T09:00:00Z');

  it('describes days, hours and overdue', () => {
    expect(describeDeadline('2026-03-06T10:00:00Z', now)).toEqual({ text: 'Due in 4d 1h', tone: 'ok' });
    expect(describeDeadline('2026-03-06T09:00:00Z', now)).toEqual({ text: 'Due in 4d', tone: 'ok' });
    expect(describeDeadline('2026-03-05T08:59:00Z', now)).toEqual({ text: 'Due in 2d 23h', tone: 'ok' });
    expect(describeDeadline('2026-03-02T21:00:00Z', now)).toEqual({ text: 'Due in 12h', tone: 'soon' });
    expect(describeDeadline('2026-03-02T08:00:00Z', now)).toEqual({ text: 'Overdue', tone: 'overdue' });
  });

  it('renders a dash without a deadline', () => {
    render(<DeadlineChip dueAt={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
