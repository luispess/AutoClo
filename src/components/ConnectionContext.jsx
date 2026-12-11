import { createContext, useContext, useState, useCallback } from 'react';
import { getConnection, saveConnection, clearConnection } from '../api.js';

const Ctx = createContext(null);

export function ConnectionProvider({ children }) {
  const [connection, setConnection] = useState(getConnection());

  const update = useCallback((conn) => {
    saveConnection(conn);
    setConnection(conn);
  }, []);

  const reset = useCallback(() => {
    clearConnection();
    setConnection({ hubUrl: '', token: '' });
  }, []);

  return <Ctx.Provider value={{ connection, update, reset }}>{children}</Ctx.Provider>;
}

export function useConnection() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useConnection precisa estar dentro de <ConnectionProvider>.');
  return ctx;
}
