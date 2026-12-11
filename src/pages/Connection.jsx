import { useState } from 'react';
import { useConnection } from '../components/ConnectionContext.jsx';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

export default function Connection() {
  const { connection, update, reset } = useConnection();
  const [hubUrl, setHubUrl] = useState(connection.hubUrl || (typeof window !== 'undefined' ? window.location.origin : ''));
  const [token, setToken] = useState(connection.token || '');
  const [status, setStatus] = useState(null); // 'ok' | 'err' | null
  const [error, setError] = useState(null);
  const [testing, setTesting] = useState(false);

  async function handleTest(e) {
    e.preventDefault();
    setTesting(true);
    setError(null);
    setStatus(null);
    update({ hubUrl, token });
    try {
      await api.health();
      await api.agents.list(); // valida o token
      setStatus('ok');
    } catch (err) {
      setStatus('err');
      setError(err);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div>
      <h2>Conexão com o backend</h2>
      <p className="muted">
        Informe a URL do seu backend (local ou já publicado na Vercel) e o <code>HUB_API_TOKEN</code>{' '}
        definido no <code>.env</code> dele. Fica salvo só neste navegador.
      </p>
      <form className="card" onSubmit={handleTest}>
        <div className="col" style={{ marginBottom: 14 }}>
          <label>URL do backend</label>
          <input
            placeholder="https://seu-backend.vercel.app"
            value={hubUrl}
            onChange={(e) => setHubUrl(e.target.value)}
            required
          />
        </div>
        <div className="col" style={{ marginBottom: 14 }}>
          <label>HUB_API_TOKEN</label>
          <input
            type="password"
            placeholder="token configurado no backend (opcional se não definido)"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </div>
        <div className="row btn-row-mobile">
          <button type="submit" disabled={testing}>{testing ? 'Testando...' : 'Salvar e testar conexão'}</button>
          <button type="button" className="secondary" onClick={() => { reset(); setHubUrl(''); setToken(''); setStatus(null); }}>
            Limpar
          </button>
        </div>
        {status === 'ok' && <p style={{ color: 'var(--ok)', marginTop: 10 }}>Conectado com sucesso.</p>}
        {status === 'err' && <div style={{ marginTop: 10 }}><ErrorBox error={error} /></div>}
      </form>
    </div>
  );
}
