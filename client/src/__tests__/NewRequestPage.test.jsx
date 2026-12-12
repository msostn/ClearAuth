import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NewRequestPage from '../pages/doctor/NewRequestPage';
import * as api from '../api';

vi.mock('../api');

const SERVICES = [
  { code: 'TKA', name: 'Total Knee Replacement', specialty: 'Orthopedics', requiredEvidence: [{ key: 'xray_oa', label: 'X-ray showing osteoarthritis' }, { key: 'functional_score', label: 'Functional score' }] },
  { code: 'PSG', name: 'Sleep Study', specialty: 'Pulmonology', requiredEvidence: [{ key: 'stop_bang', label: 'STOP-BANG score' }] },
];
const PATIENT = { _id: 'p1', name: 'Linda Park', memberId: 'EHP-1' };

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/doctor/requests/new']}>
      <Routes>
        <Route path="/doctor/requests/new" element={<NewRequestPage />} />
        <Route path="/requests/:id" element={<p>Detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillBasics() {
  fireEvent.click(await screen.findByRole('button', { name: /Linda Park/ }));
  fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'TKA' } });
}

beforeEach(() => {
  api.getServices.mockResolvedValue({ services: SERVICES });
  api.searchPatients.mockResolvedValue({ patients: [PATIENT] });
});
afterEach(() => vi.resetAllMocks());

describe('NewRequestPage', () => {
  it('shows the evidence items for the chosen service', async () => {
    renderPage();
    await fillBasics();
    expect(screen.getByLabelText('X-ray showing osteoarthritis')).toBeInTheDocument();
    expect(screen.getByLabelText('Functional score')).toBeInTheDocument();
  });

  it('blocks submit with missing evidence before calling the server', async () => {
    renderPage();
    await fillBasics();
    fireEvent.click(screen.getByRole('button', { name: 'Submit to plan' }));
    expect(await screen.findAllByText('Required before submitting')).toHaveLength(3); // 2 evidence + justification
    // Announced to screen readers through the alert banner, not only shown next to each field.
    expect(screen.getByRole('alert')).toHaveTextContent('Fix the 3 highlighted fields before continuing.');
    expect(api.createRequest).not.toHaveBeenCalled();
  });

  it('sends only notes for the current service after the service changes', async () => {
    api.createRequest.mockResolvedValue({ request: { _id: 'r1' } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Linda Park/ }));
    fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'PSG' } });
    fireEvent.change(screen.getByLabelText('STOP-BANG score'), { target: { value: 'Score 6' } });
    fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'TKA' } });
    fireEvent.change(screen.getByLabelText('Functional score'), { target: { value: 'KOOS 38' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(api.createRequest).toHaveBeenCalled());
    expect(api.createRequest.mock.calls[0][0].evidence).toEqual([{ key: 'functional_score', note: 'KOOS 38' }]);
    expect(await screen.findByText('Detail page')).toBeInTheDocument();
  });

  it('keeps the draft and says so when only the submit step fails', async () => {
    api.createRequest.mockResolvedValue({ request: { _id: 'r1' } });
    api.submitRequest.mockRejectedValue({ code: 'MISSING_EVIDENCE', message: 'Add the missing evidence before submitting', details: [{ key: 'xray_oa' }] });
    renderPage();
    await fillBasics();
    fireEvent.change(screen.getByLabelText('X-ray showing osteoarthritis'), { target: { value: 'Grade 4' } });
    fireEvent.change(screen.getByLabelText('Functional score'), { target: { value: 'KOOS 38' } });
    fireEvent.change(screen.getByLabelText('Clinical justification'), { target: { value: 'End-stage OA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit to plan' }));

    expect(await screen.findByText(/Draft saved, but not submitted/)).toBeInTheDocument();
    expect(screen.getByText('Required before submitting')).toBeInTheDocument();
    expect(api.submitRequest).toHaveBeenCalledWith('r1', expect.any(String));

    // A second attempt updates the same draft instead of creating another one.
    api.updateRequest.mockResolvedValue({ request: { _id: 'r1' } });
    api.submitRequest.mockResolvedValue({ request: { _id: 'r1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit to plan' }));
    await waitFor(() => expect(api.updateRequest).toHaveBeenCalledWith('r1', expect.any(Object)));
    expect(api.createRequest).toHaveBeenCalledTimes(1);
  });
});
