import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as api from '../api';
import { tokenStore } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // 'loading' while we check a saved token, 'ready' after, or 'offline' if the server could not be
  // reached (the token is kept, so the user is not logged out by a network blip).
  const [status, setStatus] = useState(tokenStore.get() ? 'loading' : 'ready');

  // Restore the session from a saved token.
  const restore = useCallback(() => {
    if (!tokenStore.get()) return;
    setStatus('loading');
    api
      .getMe()
      .then(({ user: me }) => {
        setUser(me);
        setStatus('ready');
      })
      .catch((err) => {
        // Only an invalid or expired token ends the session (the API client already cleared it).
        // Anything else (server down, 502 while restarting) keeps the token so a retry can succeed.
        setStatus(err.status === 401 ? 'ready' : 'offline');
      });
  }, []);

  useEffect(restore, [restore]);

  // The API client fires this on any 401.
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = useCallback(async (email, password) => {
    const { token, user: me } = await api.login(email, password);
    tokenStore.set(token);
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, status, login, logout, retry: restore }), [user, status, login, logout, restore]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
