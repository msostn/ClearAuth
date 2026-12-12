import { render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import * as api from '../api';
import { tokenStore } from '../api/client';

vi.mock('../api');

function Probe() {
  const { user, status } = useAuth();
  return <p>{`${status}:${user ? user.name : 'none'}`}</p>;
}

beforeEach(() => tokenStore.set('saved-token'));
afterEach(() => {
  vi.resetAllMocks();
  tokenStore.clear();
});

describe('AuthProvider session restore', () => {
  it('restores the user from a saved token', async () => {
    api.getMe.mockResolvedValue({ user: { name: 'Dr. Maya Chen' } });
    render(<AuthProvider><Probe /></AuthProvider>);
    expect(await screen.findByText('ready:Dr. Maya Chen')).toBeInTheDocument();
  });

  it('keeps the token when the server cannot be reached (regression: a 502 logged users out)', async () => {
    api.getMe.mockRejectedValue({ status: 502, code: 'UNKNOWN_ERROR', message: 'Bad gateway' });
    render(<AuthProvider><Probe /></AuthProvider>);
    expect(await screen.findByText('offline:none')).toBeInTheDocument();
    expect(tokenStore.get()).toBe('saved-token');
  });

  it('ends the session on 401', async () => {
    api.getMe.mockRejectedValue({ status: 401, code: 'UNAUTHENTICATED', message: 'Expired' });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText('ready:none')).toBeInTheDocument());
  });
});
