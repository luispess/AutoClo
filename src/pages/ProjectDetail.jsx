import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const CONNECTORS = ['google_drive', 'github', 'device_bridge', 'r2'];
const ACTIONS = ['create', 'read', 'modify', 'delete', 'list'];

export default function ProjectDetail() {
  const { id } = useParams();
  const [tasks, setTasks] = useState([]);
  const [agents, setAgents] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({ title: '', instructions: '', agentId: '', dependsOn: [] });
  const [scopeRules, setScopeRules] = useState([]);

  async function load() {
    try {
      const [t, a] = await Promise.all([api.projects.tasks(id), api.agents.list()]);
      setTasks(t);
      setAgents(a);
    } catch (err) { setError(err); }
  }
  useEffect(() => { load(); }, [id]);

  function addScopeRule() {
    setScopeRules((r) => [...r, { connector: 'google_drive', pathPrefix: '', actions: ['read', 'create', 'modify', 'list'] }]);
  }
  function updateScopeRule(i, patch) {
    setScopeRules((r) => r.map((rule, idx) => (idx === i ? { ...rule, ...patch } : rule)));
  }
  function toggleScopeAction(i, action) {
    setScopeRules((r) => r.map((rule, idx) => {
      if (idx !== i) return rule;
      const actions = rule.actions.includes(action) ? rule.actions.filter((a) => a !== action) : [...rule.actions, action];
      return { ...rule, actions };
    }));
  }
  function removeScopeRule(i) {
    setScopeRules((r) => r.filter((_, idx) => idx !== i));
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.tasks.create({
        projectId: id,
        agentId: form.agentId || null,
        title: form.title,
        instructions: form.instructions,
        resourceScope: scopeRules,
        dependsOn: form.dependsOn,
      });
      setForm({ title: '', instructions: '', agentId: '', dependsOn: [] });
      setScopeRules([]);
      await load();
    } catch (err) { setError(err); } finally { setSaving(false); }
  }

  function toggleDependsOn(taskId) {
    setForm((f) => ({
      ...f,
      dependsOn: f.dependsOn.includes(taskId) ? f.dependsOn.filter((x) => x !== taskId) : [...f.dependsOn, taskId],
    }));
  }

  return (
    <div>
      <p><Link className="link" to="/projects">← Projetos</Link></p>
      <h2>Tarefas do projeto</h2>
      <ErrorBox error={error} />

      <form className="card" onSubmit={handleCreateTask}>
        <h3 style={{ marginTop: 0 }}>Nova tarefa</h3>
        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div className="col">
            <label>Título</label>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </div>
          <div className="col">
            <label>Agente designado</label>
            <select value={form.agentId} onChange={(e) => setForm({ ...form, agentId: e.target.value })}>
              <option value="">— sem agente ainda —</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.provider})</option>)}
            </select>
          </div>
        </div>
        <div className="col" style={{ marginBottom: 14 }}>
          <label>Instruções (o que o agente deve fazer)</label>
          <textarea value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} required />
        </div>

        <div style={{ marginBottom: 14 }}>
          <label>Escopo de recursos (o que esta tarefa pode tocar — isola de outras tarefas/agentes)</label>
          {scopeRules.map((rule, i) => (
            <div key={i} className="scope-rule">
              <div className="scope-rule-fields">
                <select value={rule.connector} onChange={(e) => updateScopeRule(i, { connector: e.target.value })}>
                  {CONNECTORS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input
                  placeholder="prefixo do caminho (opcional)"
                  value={rule.pathPrefix}
                  onChange={(e) => updateScopeRule(i, { pathPrefix: e.target.value })}
                  style={{ flex: 1 }}
                />
              </div>
              <div className="scope-rule-actions">
                {ACTIONS.map((a) => (
                  <label key={a} className="row" style={{ gap: 6, fontSize: 13 }}>
                    <input type="checkbox" checked={rule.actions.includes(a)} onChange={() => toggleScopeAction(i, a)} /> {a}
                  </label>
                ))}
                <button type="button" className="secondary" style={{ marginLeft: 'auto' }} onClick={() => removeScopeRule(i)}>remover</button>
              </div>
            </div>
          ))}
          <button type="button" className="secondary" style={{ marginTop: 8 }} onClick={addScopeRule}>+ adicionar regra de escopo</button>
          <p className="muted" style={{ marginTop: 6 }}>Sem nenhuma regra, valem só as permissões globais do agente (menos isolado).</p>
        </div>

        {tasks.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <label>Depende de (precisa terminar antes desta começar)</label>
            <div className="pill-list" style={{ marginTop: 6 }}>
              {tasks.map((t) => (
                <label key={t.id} className="pill" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.dependsOn.includes(t.id)} onChange={() => toggleDependsOn(t.id)} />
                  {t.title}
                </label>
              ))}
            </div>
          </div>
        )}

        <button type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Criar tarefa'}</button>
      </form>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Tarefas</h3>
        {tasks.length === 0 ? <p className="muted">Nenhuma tarefa ainda.</p> : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead><tr><th>Título</th><th>Agente</th><th>Status</th></tr></thead>
              <tbody>
                {tasks.map((t) => {
                  const agent = agents.find((a) => a.id === t.agent_id);
                  return (
                    <tr key={t.id}>
                      <td data-label="Título"><Link className="link" to={`/tasks/${t.id}`}>{t.title}</Link></td>
                      <td data-label="Agente">{agent ? agent.name : '—'}</td>
                      <td data-label="Status"><StatusBadge status={t.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
