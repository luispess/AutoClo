import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { api, getConnection, saveConnection, clearConnection } from '../api.js';

const Ctx = createContext(null);

// 'checking' | 'ok' (sessão válida) | 'auth' (sem sessão) | 'err' (rede/API fora)
export function ConnectionProvider({ children }) {
  const [connection, setConnection] = useState(getConnection());
  const [authStatus, setAuthStatus] = useState('checking');

  const verifyAuth = useCallback(async () => {
    try {
      const status = await api.auth.status();
      setAuthStatus(status?.authenticated ? 'ok' : 'auth');
      return Boolean(status?.authenticated);
    } catch {
      setAuthStatus('err');
      return false;
    }
  }, []);

  const login = useCallback(async (token) => {
    await api.auth.login(token);
    // Token nunca é persistido: a credencial do navegador é o cookie
    // httpOnly emitido pelo servidor.
    const persisted = getConnection();
    saveConnection({ hubUrl: persisted.hubUrl, token });
    setConnection({ hubUrl: persisted.hubUrl, token });
    setAuthStatus('ok');
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // mesmo se a chamada falhar, limpamos o estado local
    }
    // Mantém a URL do backend; só a credencial é descartada.
    const persisted = getConnection();
    clearConnection();
    if (persisted.hubUrl) saveConnection({ hubUrl: persisted.hubUrl });
    setConnection(getConnection());
    setAuthStatus('auth');
  }, []);

  // Migração transparente: quem já tinha o token no localStorage troca
  // por cookie uma vez e o token é removido do armazenamento.
  useEffect(() => {
    let cancelled = false;
    const legacyToken = getConnection().token;
    (async () => {
      if (legacyToken) {
        try {
          await login(legacyToken);
        } catch {
          // token antigo inválido: segue para a checagem normal
        }
      }
      if (!cancelled) await verifyAuth();
    })();
    return () => {
      cancelled = true;
    };
  }, [login, verifyAuth]);

  const update = useCallback((conn) => {
    saveConnection({ hubUrl: conn.hubUrl });
    setConnection({ hubUrl: conn.hubUrl });
  }, []);

  const reset = useCallback(() => {
    logout();
  }, [logout]);

  return (
    <Ctx.Provider
      value={{
        connection,
        update,
        reset,
        login,
        logout,
        authStatus,
        setAuthStatus,
        verifyAuth,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useConnection() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useConnection precisa estar dentro de <ConnectionProvider>.');
  return ctx;
}
