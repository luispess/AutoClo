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
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import GoogleSignInButton from '../components/GoogleSignInButton.jsx';
import Icon from '../components/Icon.jsx';
import RobotMascot from '../components/RobotMascot.jsx';

const VERCEL_CALLBACK_URL = 'https://autoclo.vercel.app/api/auth/callback/github';
const VERCEL_WEBHOOK_URL = 'https://autoclo.vercel.app/api/webhooks/github';

const PROVIDERS = [
  { value: 'grok', label: 'Grok (xAI)', models: ['grok-3', 'grok-3-mini', 'grok-4'] },
  { value: 'gemini', label: 'Gemini (Google)', models: ['gemini-2.5-pro', 'gemini-2.5-flash'] },
  { value: 'deepseek', label: 'DeepSeek', models: ['deepseek-chat', 'deepseek-reasoner'] },
  {
    value: 'cloudflare_workers',
    label: 'Cloudflare Workers AI',
    models: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'],
  },
  { value: 'openrouter', label: 'OpenRouter', models: ['openrouter/auto', 'openai/gpt-4o-mini'] },
];

const CONNECTORS = ['google_drive', 'github', 'device_bridge', 'r2'];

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
    <div className="field">
      <label>{label}</label>
      <div className="wrap">
        <input
          className="inp"
          value={value}
          readOnly
          aria-label={label}
          onFocus={(e) => e.target.select()}
        />
        <button
          type="button"
          className="tail"
          onClick={handleCopy}
          aria-label={`Copiar ${label}`}
          title={copied ? 'Copiado!' : 'Copiar'}
        >
          <Icon name={copied ? 'check' : 'copy'} size="sm" />
        </button>
      </div>
    </div>
  );
}

export default function Connection() {
  const { connection, update, reset, login, authStatus, verifyAuth } = useConnection();
  const [hubUrl, setHubUrl] = useState(
    connection.hubUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  );
  const [token, setToken] = useState(connection.token || '');
  const [showToken, setShowToken] = useState(false);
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

  const [agents, setAgents] = useState([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentError, setAgentError] = useState(null);
  const [agentSaving, setAgentSaving] = useState(false);
  const [agentForm, setAgentForm] = useState({
    name: '',
    provider: 'grok',
    model: PROVIDERS[0].models[0],
    customModel: '',
    systemPrompt: '',
    create: true,
    modify: true,
    delete: false,
    connectors: [...CONNECTORS],
  });
  const [confirmAgent, setConfirmAgent] = useState(null);
  const [deletingAgent, setDeletingAgent] = useState(false);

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
      // Diagnóstico autenticado: distingue "não configurado" de "sem
      // sessão". O endpoint devolve 200 mesmo quando há avisos.
      const deep = await api.healthDeep();
      setInfraStatus({
        db: deep?.checks?.database,
        r2: deep?.checks?.storage,
        deep,
      });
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

  const loadAgents = useCallback(async () => {
    setAgentsLoading(true);
    try {
      const list = await api.agents.list();
      setAgents(Array.isArray(list) ? list : []);
    } catch {
      setAgents([]);
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authStatus === 'ok') {
      loadGithub();
      loadWebhookEvents();
      loadInfraStatus();
      loadAgents();
    }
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
  }, [authStatus, loadGithub, loadWebhookEvents, loadInfraStatus, loadAgents]);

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
    try {
      update({ hubUrl });
      const typedToken = token.trim();
      if (typedToken) {
        await login(typedToken);
        setToken('');
      } else if (!(await verifyAuth())) {
        throw new Error('Informe o HUB_API_TOKEN para iniciar a sessão neste navegador.');
      }
      await loadInfraStatus();
      setStatus('ok');
      await Promise.all([loadGithub(), loadWebhookEvents(), loadAgents()]);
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

  function toggleConnector(c) {
    setAgentForm((f) => ({
      ...f,
      connectors: f.connectors.includes(c)
        ? f.connectors.filter((x) => x !== c)
        : [...f.connectors, c],
    }));
  }

  async function handleCreateAgent(e) {
    e.preventDefault();
    const resolvedModel =
      agentForm.model === '__custom' ? agentForm.customModel.trim() : agentForm.model;
    if (!resolvedModel) {
      setAgentError(new Error('Informe o nome do modelo.'));
      return;
    }
    setAgentSaving(true);
    setAgentError(null);
    try {
      await api.agents.create({
        name: agentForm.name.trim(),
        provider: agentForm.provider,
        model: resolvedModel,
        systemPrompt: agentForm.systemPrompt.trim(),
        permissions: {
          create: agentForm.create,
          modify: agentForm.modify,
          delete: agentForm.delete,
          connectors: agentForm.connectors,
        },
      });
      setAgentForm((f) => ({ ...f, name: '', systemPrompt: '', customModel: '' }));
      await loadAgents();
    } catch (err) {
      setAgentError(err);
    } finally {
      setAgentSaving(false);
    }
  }

  async function confirmDeleteAgent() {
    if (!confirmAgent) return;
    setDeletingAgent(true);
    setAgentError(null);
    try {
      await api.agents.remove(confirmAgent.id);
      setConfirmAgent(null);
      await loadAgents();
    } catch (err) {
      setAgentError(err);
    } finally {
      setDeletingAgent(false);
    }
  }

  const runtimeCallbackUrl =
    ghStatus?.urls?.callbackUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/api/auth/callback/github`
      : VERCEL_CALLBACK_URL);
  const runtimeWebhookUrl =
    ghStatus?.urls?.webhookUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/github`
      : VERCEL_WEBHOOK_URL);

  const showPreviewUrls = runtimeCallbackUrl !== VERCEL_CALLBACK_URL;
  const activeProviderCfg = PROVIDERS.find((p) => p.value === agentForm.provider) || PROVIDERS[0];

  return (
    <section className="view on">
      {/* Hero com robô e card de destaque */}
      <div className="hero">
        <RobotMascot />
        <div className="hero-card">
          <h2>
            Seu Hub de
            <br />
            Automação IA
          </h2>
          <p>Controle total de agentes e conectores</p>
          <span className="tag" id="hero-tag">
            {authStatus === 'err'
              ? 'SEM CONEXÃO'
              : authStatus === 'checking'
                ? 'CONECTANDO...'
                : authStatus === 'auth'
                  ? 'SEM SESSÃO'
                  : 'SISTEMA PRONTO · ATIVO'}
          </span>
        </div>
      </div>

      {/* Conexão com o backend */}
      <section className="card" id="c-conn">
        <h3 className="ct">
          <Icon name="link" />
          Conexão com o backend
        </h3>
        <p className="sub">
          Informe a URL do seu backend e o <code>HUB_API_TOKEN</code> definido no .env. O token vira uma
          sessão em cookie <code>httpOnly</code> por 7 dias e <b>não fica salvo</b> no navegador.
        </p>
        <form className="g2" onSubmit={handleTest} autoComplete="off" noValidate>
          <div className="field">
            <label htmlFor="in-base">URL do backend</label>
            <div className="wrap">
              <input
                id="in-base"
                className="inp"
                inputMode="url"
                spellCheck={false}
                autoCapitalize="off"
                placeholder="https://autoclo.vercel.app"
                value={hubUrl}
                onChange={(e) => setHubUrl(e.target.value)}
                required
              />
              <span className="tail">
                <Icon name="globe" size="sm" />
              </span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="in-token">HUB_API_TOKEN</label>
            <div className="wrap">
              <input
                id="in-token"
                className="inp"
                type={showToken ? 'text' : 'password'}
                spellCheck={false}
                autoCapitalize="off"
                placeholder={authStatus === 'ok' ? 'sessão ativa — preencha só para renovar' : '••••••••••••••••••••••••••••'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <button
                type="button"
                className="tail"
                onClick={() => setShowToken((v) => !v)}
                aria-label="Mostrar ou ocultar token"
                title="Mostrar/ocultar"
              >
                <Icon name={showToken ? 'eye' : 'lock'} size="sm" />
              </button>
            </div>
          </div>
          <div className="btnrow span2">
            <button className="btn pri" type="submit" disabled={testing}>
              {testing ? <span className="spin" /> : 'Salvar e testar conexão'}
            </button>
            <button
              className="btn ghost"
              type="button"
              onClick={() => {
                reset();
                setHubUrl('');
                setToken('');
                setStatus(null);
                setError(null);
              }}
            >
              Limpar
            </button>
          </div>
        </form>
        {status === 'ok' && (
          <div className="status" role="status" aria-live="polite">
            <span>
              <Icon name="check" size="sm" />
              Sessão iniciada com sucesso.
            </span>
          </div>
        )}
        {status === 'err' && <ErrorBox error={error} />}
      </section>

      {/* Infraestrutura */}
      <section className="card" id="c-infra">
        <div className="ct-row">
          <h3 className="ct">
            <Icon name="db" />
            Infraestrutura: Neon DB &amp; R2 Storage
          </h3>
          <Link className="lnk" to="/storage">
            Abrir Storage <Icon name="arrow" size="sm" />
          </Link>
        </div>
        <div className="badges">
          <span
            className={`badge ${
              !infraStatus
                ? 'm'
                : infraStatus.db?.provider === 'neon' && infraStatus.db?.connected
                  ? 'g'
                  : infraStatus.db?.provider === 'neon'
                    ? 'r'
                    : 'a'
            }`}
          >
            DB:{' '}
            {!infraStatus
              ? 'entre para ver'
              : infraStatus.db?.provider === 'neon'
                ? infraStatus.db.connected
                  ? 'Neon conectado'
                  : 'Neon com erro'
                : 'Memória (não persistente)'}
          </span>
          <span className={`badge ${!infraStatus ? 'm' : infraStatus.r2?.configured ? 'c' : 'm'}`}>
            R2:{' '}
            {!infraStatus
              ? 'entre para ver'
              : infraStatus.r2?.configured
                ? `Bucket ${infraStatus.r2.bucket}`
                : 'Não configurado'}
          </span>
          <span
            className={`badge ${
              !infraStatus
                ? 'm'
                : infraStatus.deep?.checks?.github?.connectorReady
                  ? 'g'
                  : 'a'
            }`}
          >
            GitHub:{' '}
            {!infraStatus
              ? 'entre para ver'
              : infraStatus.deep?.checks?.github?.connectorReady
                ? infraStatus.deep.checks.github.webhookSecret
                  ? 'OAuth + webhook'
                  : 'OAuth (sem webhook)'
                : 'sem credencial'}
          </span>
          <span
            className={`badge ${
              !infraStatus ? 'm' : infraStatus.deep?.checks?.android?.available ? 'c' : 'a'
            }`}
          >
            APK:{' '}
            {!infraStatus
              ? 'entre para ver'
              : infraStatus.deep?.checks?.android?.available
                ? 'disponível'
                : 'não publicado'}
          </span>
        </div>
        {infraStatus?.deep?.errors?.length > 0 && (
          <div className="msg err" style={{ marginTop: 12 }}>
            <div className="who">Bloqueadores</div>
            {infraStatus.deep.errors.map((e, i) => (
              <p key={i}>{e}</p>
            ))}
          </div>
        )}
        {infraStatus?.deep?.warnings?.length > 0 && (
          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: 'pointer', color: 'var(--mute)', fontSize: 13 }}>
              {infraStatus.deep.warnings.length} aviso(s) de configuração
            </summary>
            <ul style={{ margin: '8px 0 0 18px', color: 'var(--mute)', fontSize: 13 }}>
              {infraStatus.deep.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* Google Drive (OAuth) */}
      <section className="card" id="c-google">
        <div className="ct-row">
          <h3 className="ct">
            <Icon name="google" />
            Google Drive (OAuth)
          </h3>
          <div className="ct-row" style={{ gap: 10 }}>
            <span className={!driveNeedsAuth ? 'ok-t' : 'warn-t'}>
              {!driveNeedsAuth
                ? `Conectado${driveUser?.email ? ` · ${driveUser.email}` : ''}`
                : 'Não conectado'}
            </span>
            <Link className="lnk" to="/drive">
              Abrir Drive <Icon name="arrow" size="sm" />
            </Link>
          </div>
        </div>
        <p className="sub">
          Faça login com sua conta Google para navegar e gerenciar arquivos do Google Drive ou permitir que agentes com o conector <code>google_drive</code> operem em seu nome.
        </p>
        {driveError && <ErrorBox error={driveError} />}
        {driveNeedsAuth ? (
          <GoogleSignInButton onClick={handleConnectDrive} loading={driveBusy} />
        ) : (
          <button type="button" className="btn google" onClick={handleDisconnectDrive}>
            Desconectar Google ({driveUser?.email || driveUser?.displayName || 'Sessão ativa'})
          </button>
        )}
      </section>

      {/* GitHub App & Webhook */}
      <section className="card" id="c-github">
        <div className="gh-head">
          <h3 className="ct">
            <Icon name="gh" />
            GitHub App &amp; Webhook
          </h3>
          <span className={`badge ${ghStatus?.connected ? 'g' : 'a'}`}>
            {ghStatus?.connected ? 'GitHub conectado' : 'GitHub não conectado'}
          </span>
        </div>

        <div style={{ margin: '14px 0 4px', display: 'flex', justifyContent: 'flex-end' }}>
          {ghStatus?.connected && ghStatus.user ? (
            <div className="gh-user">
              {ghStatus.user.avatar_url ? (
                <img
                  src={ghStatus.user.avatar_url}
                  alt={ghStatus.user.login}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="avatar">{(ghStatus.user.login || '?')[0].toUpperCase()}</span>
              )}
              <span>@{ghStatus.user.login}</span>
              <button
                type="button"
                className="btn danger sm"
                onClick={handleDisconnectGithub}
                disabled={ghBusy}
              >
                {ghBusy ? <span className="spin" /> : 'Desconectar GitHub'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn ghost sm"
              onClick={handleConnectGithub}
              disabled={ghBusy}
            >
              <Icon name="gh" size="sm" />
              {ghBusy ? 'Conectando...' : 'Conectar GitHub'}
            </button>
          )}
        </div>

        <div className="g2 mt">
          <CopyField label="Callback URL (Produção Vercel)" value={VERCEL_CALLBACK_URL} />
          <CopyField label="Webhook URL (Produção Vercel)" value={VERCEL_WEBHOOK_URL} />
        </div>

        {showPreviewUrls && (
          <div className="g2 mt">
            <CopyField label="Callback URL (Preview atual)" value={runtimeCallbackUrl} />
            <CopyField label="Webhook URL (Preview atual)" value={runtimeWebhookUrl} />
          </div>
        )}

        {ghError && <ErrorBox error={ghError} />}

        <div className="hook">
          <div>
            <b>Eventos de Webhook recebidos</b>
            <small>
              {webhookEvents.length
                ? `${webhookEvents.length} evento(s) recentes`
                : 'Nenhum evento de webhook recebido ainda.'}
            </small>
          </div>
          <button
            type="button"
            className="btn ghost sm"
            onClick={loadWebhookEvents}
            disabled={eventsLoading}
          >
            <Icon name="refresh" size="xs" />
            {eventsLoading ? '...' : 'Atualizar'}
          </button>
        </div>

        {webhookEvents.length > 0 && (
          <div className="events">
            {webhookEvents.slice(0, 6).map((ev) => (
              <div key={ev.id} className="ev">
                <Icon name="gh" size="xs" />
                <code>{ev.event}</code>
                <span>{ev.repository || ev.summary || '—'}</span>
                <span>{new Date(ev.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Novo agente (rápido) */}
      <section className="card" id="c-agent">
        <h3 className="ct">
          <Icon name="bot" />
          Novo agente
        </h3>
        {agentError && <ErrorBox error={agentError} />}
        <form className="stack mt" onSubmit={handleCreateAgent} autoComplete="off">
          <div className="g3">
            <div className="field">
              <label htmlFor="in-name">Nome</label>
              <input
                id="in-name"
                className="inp"
                required
                placeholder="ex: grok-organizador"
                maxLength={60}
                value={agentForm.name}
                onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="in-prov">Provedor</label>
              <select
                id="in-prov"
                className="inp"
                value={agentForm.provider}
                onChange={(e) => {
                  const nextProv = PROVIDERS.find((p) => p.value === e.target.value) || PROVIDERS[0];
                  setAgentForm({
                    ...agentForm,
                    provider: e.target.value,
                    model: nextProv.models[0] || '__custom',
                    customModel: '',
                  });
                }}
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="in-model">Modelo</label>
              <select
                id="in-model"
                className="inp"
                value={agentForm.model}
                onChange={(e) => setAgentForm({ ...agentForm, model: e.target.value })}
              >
                {activeProviderCfg.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                <option value="__custom">Outro…</option>
              </select>
            </div>
          </div>

          {agentForm.model === '__custom' && (
            <input
              className="inp"
              placeholder="Nome do modelo (ex: grok-3-fast)"
              value={agentForm.customModel}
              onChange={(e) => setAgentForm({ ...agentForm, customModel: e.target.value })}
              required
            />
          )}

          <div className="chks">
            <span className="lbl">Conectores liberados</span>
            {CONNECTORS.map((c) => (
              <label key={c} className="chk">
                <input
                  type="checkbox"
                  checked={agentForm.connectors.includes(c)}
                  onChange={() => toggleConnector(c)}
                />
                <i />
                {c}
              </label>
            ))}
          </div>

          <textarea
            className="inp"
            rows={3}
            placeholder="System prompt (como o agente deve se comportar)"
            value={agentForm.systemPrompt}
            onChange={(e) => setAgentForm({ ...agentForm, systemPrompt: e.target.value })}
          />

          <div className="chks">
            <span className="lbl">Permissões</span>
            <label className="chk">
              <input
                type="checkbox"
                checked={agentForm.create}
                onChange={(e) => setAgentForm({ ...agentForm, create: e.target.checked })}
              />
              <i />
              criar arquivos
            </label>
            <label className="chk">
              <input
                type="checkbox"
                checked={agentForm.modify}
                onChange={(e) => setAgentForm({ ...agentForm, modify: e.target.checked })}
              />
              <i />
              modificar arquivos
            </label>
            <label className="chk">
              <input
                type="checkbox"
                checked={agentForm.delete}
                onChange={(e) => setAgentForm({ ...agentForm, delete: e.target.checked })}
              />
              <i />
              excluir arquivos
            </label>
          </div>

          <button className="btn pri block" type="submit" disabled={agentSaving}>
            {agentSaving ? <span className="spin" /> : 'Criar agente'}
          </button>
        </form>

        <h4 className="h-label">Agentes cadastrados</h4>
        {agentsLoading ? (
          <div className="sk" />
        ) : agents.length === 0 ? (
          <div className="empty">
            <Icon name="bot" />
            <b>Nenhum agente ainda</b>
            Preencha o formulário acima para criar o primeiro.
          </div>
        ) : (
          agents.map((a) => (
            <div key={a.id} className="arow">
              <div className="cell">
                <span className="k">Nome</span>
                <Link to={`/agents/${a.id}`} className="lnk" style={{ fontSize: 14 }}>
                  <b>{a.name}</b>
                </Link>
              </div>
              <div className="cell">
                <span className="k">Provedor</span>
                {a.provider}
              </div>
              <div className="cell">
                <span className="k">Modelo</span>
                {a.model}
              </div>
              <div className="cell">
                <span className="k">Ativo</span>
                {a.is_active ? 'sim' : 'não'}
              </div>
              <button
                type="button"
                className="btn danger sm"
                onClick={() => setConfirmAgent(a)}
              >
                Excluir
              </button>
            </div>
          ))
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmAgent)}
        title="Excluir agente?"
        message={`"${confirmAgent?.name || ''}" será removido. Tarefas designadas a ele ficarão sem agente.`}
        confirmLabel="Excluir"
        danger
        busy={deletingAgent}
        onConfirm={confirmDeleteAgent}
        onCancel={() => setConfirmAgent(null)}
      />
    </section>
  );
}
