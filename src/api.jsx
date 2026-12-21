import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const AuthContext = createContext(null);

export async function fetchJson(path, options = {}) {
  const response = await fetch('/api' + path, { credentials: 'same-origin', ...options });
  let data;
  try { data = await response.json(); } catch { throw new Error('Сервер недоступен. Попробуйте позже.'); }
  if (!response.ok) {
    const error = new Error(data.error || 'Не удалось выполнить запрос.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const csrf = useRef('');
  const refresh = useCallback(async (signal) => {
    setLoading(true); setError('');
    try {
      const data = await fetchJson('/session', { signal });
      if (signal?.aborted) return;
      csrf.current = data.csrf;
      setUser(data.user);
    } catch (err) {
      if (!signal?.aborted) setError(err.message);
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const api = useCallback(async (path, method = 'GET', body = {}, signal) => {
    const options = { method, signal };
    if (method !== 'GET') {
      options.headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.current };
      options.body = JSON.stringify(body);
    }
    const result = await fetchJson(path, options);
    if (result.csrf) csrf.current = result.csrf;
    if ('user' in result) setUser(result.user);
    return result;
  }, []);
  return <AuthContext.Provider value={{ user, loading, error, refresh, api }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
