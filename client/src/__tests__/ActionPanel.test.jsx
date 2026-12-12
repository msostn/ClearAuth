import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ActionPanel from '../components/ActionPanel';
import * as api from '../api';

vi.mock('../api');

const REASONS = [{ code: 'INSUFFICIENT_DOCUMENTATION', label: 'Insufficient documentation' }];
const base = { _id: 'r1', requestNo: 'PA-1', serviceCode: 'TKA', specialty: 'Orthopedics' };
const renderPanel = (request, onDone = vi.fn()) => {
  render(
    <MemoryRouter>
      <ActionPanel request={request} reasons={REASONS} onDone={onDone} />
    </MemoryRouter>,
  );
  return onDone;
};

afterEach(() => vi.resetAllMocks());

describe('ActionPanel', () => {
  it('shows only the actions the server allows: no Deny for a reviewer of another specialty', () => {
    renderPanel({ ...base, status: 'IN_REVIEW', availableActions: ['approve', 'requestInfo'] });
    expect(screen.getByLabelText('Approve')).toBeInTheDocument();
    expect(screen.getByLabelText('Ask for more information')).toBeInTheDocument();
    expect(screen.queryByLabelText('Deny')).not.toBeInTheDocument();
    expect(screen.getByText('Only a Orthopedics reviewer can deny this request.')).toBeInTheDocument();
  });

  it('preselects no decision: submitting without a choice asks for one and sends nothing', async () => {
    renderPanel({ ...base, status: 'IN_REVIEW', availableActions: ['approve', 'requestInfo', 'deny'] });
    expect(screen.getByLabelText('Approve')).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Record decision' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a decision');
    expect(api.decideRequest).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Approve'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('preselects no P2P outcome either', () => {
    renderPanel({ ...base, status: 'P2P_REQUESTED', availableActions: ['p2pOverturn', 'p2pUphold'] });
    fireEvent.change(screen.getByLabelText('Call notes'), { target: { value: 'Discussed the exam findings' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record outcome' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose the outcome of the call');
    expect(api.recordP2POutcome).not.toHaveBeenCalled();
  });

  it('explains who the request is waiting on when the user has no actions', () => {
    renderPanel({ ...base, status: 'PENDING_INFO', availableActions: [] });
    expect(screen.getByText('Waiting for the doctor to send the requested information.')).toBeInTheDocument();
  });

  it('sends a denial with reason, criteria and notes', async () => {
    api.decideRequest.mockResolvedValue({ request: { ...base, status: 'DENIED' } });
    const onDone = renderPanel({ ...base, status: 'IN_REVIEW', availableActions: ['approve', 'requestInfo', 'deny'] });

    fireEvent.click(screen.getByLabelText('Deny'));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'INSUFFICIENT_DOCUMENTATION' } });
    fireEvent.change(screen.getByLabelText('Criteria applied'), { target: { value: 'Policy 4.2' } });
    fireEvent.change(screen.getByLabelText('Explanation for the doctor'), { target: { value: 'Therapy dates missing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.decideRequest).toHaveBeenCalledWith('r1', {
      outcome: 'deny',
      reasonCode: 'INSUFFICIENT_DOCUMENTATION',
      criteria: 'Policy 4.2',
      notes: 'Therapy dates missing',
    });
  });

  it('shows server validation messages next to the field', async () => {
    api.requestP2P.mockRejectedValue({ code: 'VALIDATION_ERROR', message: 'Some fields need attention', details: [{ field: 'body.reason', message: 'Too short' }] });
    const onDone = renderPanel({ ...base, status: 'DENIED', availableActions: ['requestP2P'] });

    fireEvent.change(screen.getByLabelText('Why should the decision be discussed?'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Request peer-to-peer review' }));

    expect(await screen.findByText('Too short')).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('on a conflict, asks the page to reload and passes a notice instead of showing a stale form', async () => {
    api.claimRequest.mockRejectedValue({ code: 'STATUS_CONFLICT', message: 'This request was changed by someone else.' });
    const onDone = renderPanel({ ...base, status: 'SUBMITTED', availableActions: ['claim'] });

    fireEvent.click(screen.getByRole('button', { name: 'Claim for review' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(null, expect.stringContaining('reloaded')));
  });

  it('asks for confirmation before withdrawing', async () => {
    api.withdrawRequest.mockResolvedValue({ request: { ...base, status: 'WITHDRAWN' } });
    renderPanel({ ...base, status: 'DRAFT', availableActions: ['withdraw'] });

    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(api.withdrawRequest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    await waitFor(() => expect(api.withdrawRequest).toHaveBeenCalledWith('r1'));
  });
});
