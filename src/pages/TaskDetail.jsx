import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import { getGoogleDriveAccessToken, googleDriveSignIn, initGoogleDriveAuth } from '../auth/googleDriveAuth.js';
import ErrorBox from '../components/ErrorBox.jsx';
import GoogleSignInButton from '../components/GoogleSignInButton.jsx';
import Icon from '../components/Icon.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

function MessageBlock({ message }) {
  return (
    <>
      {message.content.map((block, i) => {
        if (block.type === 'text') {
          return (
            <div key={i} className={`msg ${message.role === 'user' ? 'user' : ''}`}>
              <div className="who">{message.role === 'user' ? 'Tarefa' : 'Agente'}</div>
              <p>{block.text}</p>
            </div>
          );
        }
        if (block.type === 'tool_use') {
          return (
            <div key={i} className="msg tool">
              <div className="who">
                <Icon name="wand" size="xs" />
                chamou <b style={{ color: 'var(--cyan)' }}>{block.name}</b>
              </div>
              <pre>{JSON.stringify(block.input, null, 2)}</pre>
            </div>
          );
        }
        if (block.type === 'tool_result') {
          return (
            <div key={i} className={`msg ${block.is_error ? 'err' : 'tool'}`}>
              <div className="who">{block.is_error ? 'erro da ferramenta' : 'resultado'}</div>
              <pre>
                {typeof block.content === 'string'
                  ? block.content
                  : JSON.stringify(block.content, null, 2)}
              </pre>
            </div>
          );
        }
        return null;
      })}
    </>
  );
}

export default function TaskDetail() {
  const { id } = useParams();
  const [task, setTask] = useState(null);
  const [agents, setAgents] = useState([]);
  const [run, setRun] = useState(null);
  const [runs, setRuns] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const autoStopRef = useRef(false);
  const [hasDriveToken, setHasDriveToken] = useState(Boolean(getGoogleDriveAccessToken()));
  const [driveLoggingIn, setDriveLoggingIn] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, a, history] = await Promise.all([
        api.tasks.get(id),
        api.agents.list(),
        api.runs.list(id),
      ]);
      setTask(t);
      setAgents(a);
      setRuns(Array.isArray(history) ? history : []);

      // Hidrata a execução mais recente do servidor: recarregar a página
      // não perde mais o andamento nem o histórico.
      const latest = Array.isArray(history) ? history[0] : null;
      if (latest) {
        const full = await api.runs.get(latest.id);
        setRun(full);
      } else {
        setRun(null);
      }
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      () => setHasDriveToken(true),
      () => setHasDriveToken(false)
    );
    return () => unsub();
  }, []);

  async function handleAssign(agentId) {
    try {
      await api.tasks.assign(id, agentId || null);
      await load();
    } catch (err) {
      setError(err);
    }
  }

  async function handleStartRun() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.runs.create(id);
      setRun(r);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleStep() {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.runs.step(run.id);
      setRun(r);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleAutoRun() {
    if (!run) return;
    setBusy(true);
    setAutoRunning(true);
    autoStopRef.current = false;
    setError(null);
    try {
      let r = run;
      let guard = 0;
      while (!autoStopRef.current && r.status === 'running' && guard < 20) {
        r = await api.runs.step(r.id);
        setRun(r);
        guard++;
      }
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setAutoRunning(false);
      setBusy(false);
    }
  }

  async function handleOpenRun(runId) {
    try {
      const full = await api.runs.get(runId);
      setRun(full);
    } catch (err) {
      setError(err);
    }
  }

  async function handleCancel() {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.runs.cancel(run.id);
      setRun(r);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDriveConnect() {
    setDriveLoggingIn(true);
    setError(null);
    try {
      await googleDriveSignIn();
      setHasDriveToken(true);
    } catch (err) {
      setError(err);
    } finally {
      setDriveLoggingIn(false);
    }
  }

  if (!task) {
    return (
      <section className="view on">
        <ErrorBox error={error} />
        <div className="sk" />
        <div className="sk" />
      </section>
    );
  }

  const assignedAgent = agents.find((a) => a.id === task.agent_id);
  const needsGoogleDriveAuth =
    Boolean(assignedAgent?.permissions?.connectors?.includes('google_drive')) && !hasDriveToken;

  return (
    <section className="view on">
      <div className="card">
        <div className="ct-row">
          <Link className="lnk" to={task.project_id ? `/projects/${task.project_id}` : '/projects'}>
            ← Tarefas
          </Link>
          <StatusBadge status={task.status} />
        </div>
        <h3 className="ct mt" style={{ overflowWrap: 'anywhere' }}>
          {task.title}
        </h3>
        <p className="sub" style={{ whiteSpace: 'pre-wrap', marginBottom: 14 }}>
          {task.instructions}
        </p>

        <div className="field">
          <label htmlFor="td-agent">Agente designado</label>
          <select
            id="td-agent"
            className="inp"
            value={task.agent_id || ''}
            onChange={(e) => handleAssign(e.target.value)}
          >
            <option value="">— nenhum —</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.provider})
              </option>
            ))}
          </select>
        </div>

        {(task.resource_scope || []).length > 0 && (
          <div className="mt">
            <h4 className="h-label" style={{ marginTop: 14 }}>
              Escopo de recursos
            </h4>
            <div className="events">
              {task.resource_scope.map((s, idx) => (
                <div key={idx} className="ev">
                  <Icon name="shield" size="xs" />
                  <code>{s.connector}</code>
                  <span style={{ color: 'var(--ink)' }}>{s.pathPrefix || '(qualquer caminho)'}</span>
                  <span>{(s.actions || []).join(', ')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ErrorBox error={error} />

      {needsGoogleDriveAuth && (
        <div className="card">
          <div className="ct-row">
            <h3 className="ct">
              <Icon name="google" />
              Autorização do Google Drive necessária
            </h3>
            <Link className="lnk" to="/drive">
              Abrir Drive <Icon name="arrow" size="sm" />
            </Link>
          </div>
          <p className="sub">
            O agente designado usa o conector <code>google_drive</code>. Conecte sua conta Google nesta sessão antes de avançar a execução.
          </p>
          <GoogleSignInButton onClick={handleDriveConnect} loading={driveLoggingIn} />
        </div>
      )}

      <div className="card">
        <h3 className="ct">
          <Icon name="play" />
          Execução
        </h3>
        {!run ? (
          <button
            type="button"
            className="btn pri block mt"
            onClick={handleStartRun}
            disabled={busy || !task.agent_id}
          >
            <Icon name="play" size="sm" />
            {task.agent_id ? 'Iniciar execução' : 'Designe um agente primeiro'}
          </button>
        ) : (
          <div className="mt">
            <div className="ct-row" style={{ marginBottom: 12 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StatusBadge status={run.status} />
                <small style={{ color: 'var(--mute)' }}>{run.step_count} passo(s)</small>
              </span>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {run.status === 'running' ? (
                  autoRunning ? (
                    <button
                      type="button"
                      className="btn danger sm"
                      onClick={() => {
                        autoStopRef.current = true;
                      }}
                    >
                      <Icon name="stop" size="xs" />
                      Parar
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={handleStep}
                        disabled={busy}
                      >
                        <Icon name="step" size="xs" />
                        1 passo
                      </button>
                      <button
                        type="button"
                        className="btn pri sm"
                        onClick={handleAutoRun}
                        disabled={busy}
                      >
                        <Icon name="play" size="xs" />
                        Rodar tudo
                      </button>
                      <button
                        type="button"
                        className="btn danger sm"
                        onClick={handleCancel}
                        disabled={busy}
                      >
                        <Icon name="stop" size="xs" />
                        Cancelar
                      </button>
                    </>
                  )
                ) : run.status === 'waiting_input' ? (
                  <button
                    type="button"
                    className="btn danger sm"
                    onClick={handleCancel}
                    disabled={busy}
                  >
                    <Icon name="stop" size="xs" />
                    Cancelar
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={handleStartRun}
                    disabled={busy}
                  >
                    <Icon name="refresh" size="xs" />
                    Nova execução
                  </button>
                )}
              </span>
            </div>

            {run.error && (
              <div className="msg err" style={{ marginBottom: 10 }}>
                <div className="who">Erro</div>
                <p>{run.error}</p>
              </div>
            )}

            {run.result && (
              <div className="msg" style={{ borderColor: 'rgba(52, 211, 153, .5)', marginBottom: 10 }}>
                <div className="who">Resumo final</div>
                <p>{run.result.summary}</p>
              </div>
            )}

            <div className="log">
              {run.messages.map((m, i) => (
                <MessageBlock key={i} message={m} />
              ))}
            </div>
          </div>
        )}

        {runs.length > 0 && (
          <div className="mt">
            <h4 className="h-label">Histórico de execuções</h4>
            <div className="events">
              {runs.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  className="ev"
                  onClick={() => handleOpenRun(r.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    background: r.id === run?.id ? 'rgba(34, 211, 238, .06)' : 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <StatusBadge status={r.status} />
                  <code>{new Date(r.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</code>
                  <span>{r.step_count} passo(s)</span>
                  <span>{r.result?.summary ? String(r.result.summary).slice(0, 60) : r.error || '—'}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
