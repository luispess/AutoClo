import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import { getGoogleDriveAccessToken, googleDriveSignIn, initGoogleDriveAuth } from '../auth/googleDriveAuth.js';
import ErrorBox from '../components/ErrorBox.jsx';
import GoogleSignInButton from '../components/GoogleSignInButton.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

function MessageBlock({ message }) {
  return (
    <div className={`msg-block ${message.role}`}>
      <div className="role">{message.role}</div>
      {message.content.map((block, i) => {
        if (block.type === 'text') return <p key={i} style={{ margin: '4px 0' }}>{block.text}</p>;
        if (block.type === 'tool_use') {
          return (
            <div key={i}>
              <strong>chamou ferramenta:</strong> {block.name}
              <pre>{JSON.stringify(block.input, null, 2)}</pre>
            </div>
          );
        }
        if (block.type === 'tool_result') {
          return (
            <div key={i}>
              <strong>{block.is_error ? 'erro da ferramenta:' : 'resultado da ferramenta:'}</strong>
              <pre>{typeof block.content === 'string' ? block.content : JSON.stringify(block.content, null, 2)}</pre>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

export default function TaskDetail() {
  const { id } = useParams();
  const [task, setTask] = useState(null);
  const [agents, setAgents] = useState([]);
  const [run, setRun] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hasDriveToken, setHasDriveToken] = useState(Boolean(getGoogleDriveAccessToken()));
  const [driveLoggingIn, setDriveLoggingIn] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, a] = await Promise.all([api.tasks.get(id), api.agents.list()]);
      setTask(t);
      setAgents(a);
    } catch (err) { setError(err); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      () => setHasDriveToken(true),
      () => setHasDriveToken(false)
    );
    return () => unsub();
  }, []);

  async function handleAssign(agentId) {
    try { await api.tasks.assign(id, agentId); await load(); } catch (err) { setError(err); }
  }

  async function handleStartRun() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.runs.create(id);
      setRun(r);
      await load();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  async function handleStep() {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.runs.step(run.id);
      setRun(r);
      await load();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  async function handleAutoRun() {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      let r = run;
      let guard = 0;
      while (r.status === 'running' && guard < 20) {
        r = await api.runs.step(r.id);
        setRun(r);
        guard++;
      }
      await load();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  if (!task) return <div><ErrorBox error={error} /><p className="muted">Carregando...</p></div>;

  const assignedAgent = agents.find((a) => a.id === task.agent_id);
  const needsGoogleDriveAuth =
    Boolean(assignedAgent?.permissions?.connectors?.includes('google_drive')) && !hasDriveToken;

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

  return (
    <div>
      <h2>{task.title}</h2>
      <ErrorBox error={error} />

      {needsGoogleDriveAuth && (
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <strong>Autorização do Google Drive necessária</strong>
            <Link className="link" to="/drive">Abrir Drive →</Link>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            O agente designado usa o conector <code>google_drive</code>. Conecte sua conta Google nesta sessão antes de avançar a execução.
          </p>
          <GoogleSignInButton onClick={handleDriveConnect} loading={driveLoggingIn} />
        </div>
      )}

      <div className="card">
        <div className="task-header-grid">
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ marginTop: 0 }}><strong>Status:</strong> <StatusBadge status={task.status} /></p>
            <p className="muted" style={{ maxWidth: 560, marginBottom: 0 }}>{task.instructions}</p>
          </div>
          <div className="col task-agent-select">
            <label>Agente designado</label>
            <select value={task.agent_id || ''} onChange={(e) => handleAssign(e.target.value)}>
              <option value="">— nenhum —</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.provider})</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Execução</h3>
        {!run ? (
          <button onClick={handleStartRun} disabled={busy || !task.agent_id}>
            {task.agent_id ? 'Iniciar execução' : 'Designe um agente primeiro'}
          </button>
        ) : (
          <>
            <p style={{ overflowWrap: 'anywhere' }}>
              <strong>Run:</strong> {run.id} — <StatusBadge status={run.status} /> ({run.step_count} passos)
            </p>
            {run.error && <div className="error-box">{run.error}</div>}
            {run.result && <p className="muted"><strong>Resumo:</strong> {run.result.summary}</p>}
            <div className="row btn-row-mobile" style={{ marginBottom: 14 }}>
              <button onClick={handleStep} disabled={busy || run.status !== 'running'}>Avançar um passo</button>
              <button className="secondary" onClick={handleAutoRun} disabled={busy || run.status !== 'running'}>
                Rodar até terminar
              </button>
            </div>
            <div>
              {run.messages.map((m, i) => <MessageBlock key={i} message={m} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
