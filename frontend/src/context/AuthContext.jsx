import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, SessionStore } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => SessionStore.getUser());
  const [token, setToken] = useState(() => SessionStore.getToken());
  const [loading, setLoading] = useState(() => Boolean(SessionStore.getToken()));

  const clearAuth = useCallback(() => {
    SessionStore.clear();
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const storedToken = SessionStore.getToken();
    if (!storedToken) {
      setUser(null);
      setToken(null);
      setLoading(false);
      return null;
    }

    try {
      const res = await api.auth.me();
      if (res?.success && res?.user) {
        SessionStore.save(storedToken, res.user);
        setToken(storedToken);
        setUser(res.user);
        return res.user;
      }
      clearAuth();
      return null;
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        clearAuth();
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearAuth]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email, password) => {
    const res = await api.auth.login({
      email: email.trim().toLowerCase(),
      password,
    });
    if (res?.success && res?.token && res?.user) {
      SessionStore.save(res.token, res.user);
      setToken(res.token);
      setUser(res.user);
    }
    return res;
  }, []);

  const register = useCallback(async ({ name, email, phone, password }) => {
    const res = await api.auth.register({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      password,
    });
    if (res?.success && res?.token && res?.user) {
      SessionStore.save(res.token, res.user);
      setToken(res.token);
      setUser(res.user);
    }
    return res;
  }, []);

  const logout = useCallback(() => {
    clearAuth();
  }, [clearAuth]);

  const value = {
    user,
    token,
    loading,
    isAuthenticated: Boolean(token && user),
    isAdmin: user?.role === 'admin',
    login,
    register,
    logout,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
