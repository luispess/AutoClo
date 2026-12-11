import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { api, getConnection, saveConnection, clearConnection } from '../api.js';

const Ctx = createContext(null);

export function ConnectionProvider({ children }) {
  const [connection, setConnection] = useState(getConnection());
  const [connStatus, setConnStatus] = useState('testing'); // 'ok' | 'err' | 'testing'

  const verifyHealth = useCallback(async () => {
    setConnStatus('testing');
    try {
      await api.health();
      setConnStatus('ok');
    } catch {
      setConnStatus('err');
    }
  }, []);

  useEffect(() => {
    verifyHealth();
  }, [verifyHealth]);

  const update = useCallback((conn) => {
    saveConnection(conn);
    setConnection(conn);
  }, []);

  const reset = useCallback(() => {
    clearConnection();
    const fresh = getConnection();
    setConnection(fresh);
    setConnStatus('err');
  }, []);

  return (
    <Ctx.Provider value={{ connection, update, reset, connStatus, setConnStatus, verifyHealth }}>
      {children}
    </Ctx.Provider>
  );
}

export function useConnection() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useConnection precisa estar dentro de <ConnectionProvider>.');
  return ctx;
}
