import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection } from '../components/ConnectionContext.jsx';
import { api } from '../api.js';
import {
  getGoogleDriveAccessToken,
  getGoogleDriveUser,
  googleDriveLogout,
  googleDriveSignIn,
  initGoogleDriveAuth,
} from '../auth/googleDriveAuth.js';
import ErrorBox from '../components/ErrorBox.jsx';
import GoogleSignInButton from '../components/GoogleSignInButton.jsx';

const VERCEL_CALLBACK_URL = 'https://autoclo.vercel.app/api/auth/callback/github';
const VERCEL_WEBHOOK_URL = 'https://autoclo.vercel.app/api/webhooks/github';

function CopyField({ label, value }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="col" style={{ marginBottom: 12 }}>
      <label>{label}</label>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input value={value} readOnly aria-label={label} onFocus={(e) => e.target.select()} />
        <button type="button" className="secondary" style={{ flexShrink: 0 }} onClick={handleCopy}>
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
    </div>
  );
}

export default function Connection() {
  const { connection, update, reset } = useConnection();
  const [hubUrl, setHubUrl] = useState(
    connection.hubUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  );
  const [token, setToken] = useState(connection.token || '');
  const [status, setStatus] = useState(null); // 'ok' | 'err' | null
  const [error, setError] = useState(null);
  const [testing, setTesting] = useState(false);

  const [ghStatus, setGhStatus] = useState(null);
  const [ghError, setGhError] = useState(null);
  const [ghBusy, setGhBusy] = useState(false);
  const [webhookEvents, setWebhookEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [infraStatus, setInfraStatus] = useState(null);
  const [driveNeedsAuth, setDriveNeedsAuth] = useState(!getGoogleDriveAccessToken());
  const [driveUser, setDriveUser] = useState(getGoogleDriveUser());
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveError, setDriveError] = useState(null);

  const popupRef = useRef(null);
  const pollTimerRef = useRef(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadGithub = useCallback(async () => {
    try {
      const s = await api.github.status();
      setGhStatus(s);
    } catch {
      // Backend customizado pode não estar acessível ainda
    }
  }, []);

  const loadInfraStatus = useCallback(async () => {
    try {
      const st = await api.storage.status();
      setInfraStatus(st);
    } catch {
      setInfraStatus(null);
    }
  }, []);

  const loadWebhookEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      const list = await api.github.webhookEvents();
      setWebhookEvents(Array.isArray(list) ? list : []);
    } catch {
      setWebhookEvents([]);
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGithub();
    loadWebhookEvents();
    loadInfraStatus();
    const unsubDrive = initGoogleDriveAuth(
      (signedUser) => {
        setDriveUser(signedUser);
        setDriveNeedsAuth(false);
      },
      () => {
        setDriveNeedsAuth(true);
      }
    );
    return () => unsubDrive();
  }, [loadGithub, loadWebhookEvents, loadInfraStatus]);

  useEffect(() => {
    function handleMessage(event) {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setGhBusy(false);
        setGhError(null);
        loadGithub();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setGhBusy(false);
        setGhError(new Error(event.data.error || 'Falha na autenticação com o GitHub.'));
      }
    }

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [loadGithub, stopPolling]);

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
      await Promise.all([loadGithub(), loadWebhookEvents(), loadInfraStatus()]);
    } catch (err) {
      setStatus('err');
      setError(err);
    } finally {
      setTesting(false);
    }
  }

  async function handleConnectGithub() {
    setGhError(null);
    setGhBusy(true);
    try {
      const { url } = await api.github.authUrl();
      const popup = window.open(url, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setGhBusy(false);
        setGhError(new Error('Permita pop-ups neste navegador para conectar sua conta do GitHub.'));
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setGhBusy(false);
        await loadGithub();
      }, 500);
    } catch (err) {
      setGhBusy(false);
      setGhError(err);
    }
  }

  async function handleDisconnectGithub() {
    setGhError(null);
    setGhBusy(true);
    try {
      await api.github.logout();
      await loadGithub();
    } catch (err) {
      setGhError(err);
    } finally {
      setGhBusy(false);
    }
  }

  async function handleConnectDrive() {
    setDriveError(null);
    setDriveBusy(true);
    try {
      const res = await googleDriveSignIn();
      if (res) {
        setDriveUser(res.user);
        setDriveNeedsAuth(false);
      }
    } catch (err) {
      setDriveError(err);
    } finally {
      setDriveBusy(false);
    }
  }

  async function handleDisconnectDrive() {
    setDriveError(null);
    await googleDriveLogout();
    setDriveUser(null);
    setDriveNeedsAuth(true);
  }

  const runtimeCallbackUrl =
    ghStatus?.urls?.callbackUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/api/auth/callback/github` : VERCEL_CALLBACK_URL);
  const runtimeWebhookUrl =
    ghStatus?.urls?.webhookUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/github` : VERCEL_WEBHOOK_URL);

  const showPreviewUrls = runtimeCallbackUrl !== VERCEL_CALLBACK_URL;

  return (
    <div>
      <h2>Conexão com o backend</h2>
      <p className="muted">
        Informe a URL do seu backend (local ou publicado em <code>https://autoclo.vercel.app</code>) e o{' '}
        <code>HUB_API_TOKEN</code> definido no <code>.env</code> dele. Fica salvo só neste navegador.
      </p>
      <form className="card" onSubmit={handleTest}>
        <div className="col" style={{ marginBottom: 14 }}>
          <label>URL do backend</label>
          <input
            placeholder="https://autoclo.vercel.app"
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
          <button type="submit" disabled={testing}>
            {testing ? 'Testando...' : 'Salvar e testar conexão'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              reset();
              setHubUrl('');
              setToken('');
              setStatus(null);
            }}
          >
            Limpar
          </button>
        </div>
        {status === 'ok' && <p style={{ color: 'var(--ok)', marginTop: 10 }}>Conectado com sucesso.</p>}
        {status === 'err' && (
          <div style={{ marginTop: 10 }}>
            <ErrorBox error={error} />
          </div>
        )}
      </form>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Infraestrutura: Neon DB &amp; R2 Storage</h3>
          <Link className="link" to="/storage">Abrir Storage →</Link>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <span
            className={`badge ${
              infraStatus?.db?.provider === 'neon' && infraStatus?.db?.connected
                ? 'ok'
                : infraStatus?.db?.configured
                  ? 'err'
                  : 'waiting_input'
            }`}
          >
            DB: {infraStatus?.db?.provider === 'neon'
              ? infraStatus.db.connected
                ? 'Neon conectado'
                : 'Neon com erro'
              : 'Memória (configure DATABASE_URL)'}
          </span>
          <span className={`badge ${infraStatus?.r2?.configured ? 'ok' : 'waiting_input'}`}>
            R2: {infraStatus?.r2?.configured ? `Bucket ${infraStatus.r2.bucket}` : 'Não configurado'}
          </span>
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Google Drive (OAuth)</h3>
          <div className="row" style={{ gap: 10 }}>
            <span className={`badge ${!driveNeedsAuth ? 'ok' : 'waiting_input'}`}>
              {!driveNeedsAuth ? 'Conectado na sessão' : 'Não conectado'}
            </span>
            <Link className="link" to="/drive">Abrir Drive →</Link>
          </div>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Faça login com sua conta Google para navegar e gerenciar arquivos do Google Drive ou permitir que agentes com o conector <code>google_drive</code> operem em seu nome.
        </p>
        {driveError && <ErrorBox error={driveError} />}
        {driveNeedsAuth ? (
          <GoogleSignInButton onClick={handleConnectDrive} loading={driveBusy} />
        ) : (
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted">
              Conectado como <strong>{driveUser?.email || driveUser?.displayName || 'Usuário Google'}</strong>
            </span>
            <button type="button" className="danger" onClick={handleDisconnectDrive}>
              Desconectar Google
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>GitHub App &amp; Webhook</h3>
          <span className={`badge ${ghStatus?.connected ? 'ok' : 'pending'}`}>
            {ghStatus?.connected ? 'GitHub conectado' : 'Aguardando conexão'}
          </span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Use as URLs abaixo ao criar seu GitHub App em{' '}
          <a className="link" href="https://github.com/settings/apps" target="_blank" rel="noreferrer">
            github.com/settings/apps
          </a>{' '}
          e configure <code>GITHUB_CLIENT_ID</code>, <code>GITHUB_CLIENT_SECRET</code> e{' '}
          <code>GITHUB_WEBHOOK_SECRET</code> nas variáveis de ambiente do servidor.
        </p>

        <CopyField label="Callback URL (Redirecionamento — Produção Vercel)" value={VERCEL_CALLBACK_URL} />
        <CopyField label="Webhook URL (Produção Vercel)" value={VERCEL_WEBHOOK_URL} />

        {showPreviewUrls && (
          <>
            <CopyField label="Callback URL (Preview atual)" value={runtimeCallbackUrl} />
            <CopyField label="Webhook URL (Preview atual)" value={runtimeWebhookUrl} />
          </>
        )}

        {ghError && <ErrorBox error={ghError} />}

        {ghStatus?.connected && ghStatus.user ? (
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
            <div className="row" style={{ gap: 10 }}>
              {ghStatus.user.avatar_url && (
                <img
                  src={ghStatus.user.avatar_url}
                  alt={ghStatus.user.login}
                  referrerPolicy="no-referrer"
                  style={{ width: 34, height: 34, borderRadius: '50%', border: '1px solid var(--border)' }}
                />
              )}
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>@{ghStatus.user.login}</div>
                <div className="muted">{ghStatus.user.name}</div>
              </div>
            </div>
            <button type="button" className="danger" onClick={handleDisconnectGithub} disabled={ghBusy}>
              {ghBusy ? 'Saindo...' : 'Desconectar GitHub'}
            </button>
          </div>
        ) : (
          <div className="row btn-row-mobile" style={{ marginTop: 12 }}>
            <button type="button" onClick={handleConnectGithub} disabled={ghBusy}>
              {ghBusy ? 'Conectando...' : 'Conectar com GitHub'}
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Eventos de Webhook recebidos</h3>
          <button type="button" className="secondary" onClick={loadWebhookEvents} disabled={eventsLoading}>
            {eventsLoading ? 'Atualizando...' : 'Atualizar'}
          </button>
        </div>
        {webhookEvents.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            Nenhum evento de webhook recebido ainda. Quando o GitHub enviar um evento <code>ping</code>,{' '}
            <code>push</code> ou <code>pull_request</code> para <code>/api/webhooks/github</code>, ele aparecerá aqui.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Evento</th>
                  <th>Repositório</th>
                  <th>Resumo</th>
                  <th>Recebido em</th>
                </tr>
              </thead>
              <tbody>
                {webhookEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td data-label="Evento">{ev.event}</td>
                    <td data-label="Repositório">{ev.repository || '—'}</td>
                    <td data-label="Resumo">{ev.summary}</td>
                    <td data-label="Recebido em">{new Date(ev.created_at).toLocaleString('pt-BR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
