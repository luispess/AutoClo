import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import Icon from '../components/Icon.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const CONNECTORS = ['google_drive', 'github', 'device_bridge', 'r2'];
const ACTIONS = ['create', 'read', 'modify', 'delete', 'list'];

export default function ProjectDetail() {
  const { id } = useParams();
  const [tasks, setTasks] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({ title: '', instructions: '', agentId: '', dependsOn: [] });
  const [scopeRules, setScopeRules] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, a] = await Promise.all([api.projects.tasks(id), api.agents.list()]);
      setTasks(t);
      setAgents(a);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  function addScopeRule() {
    setScopeRules((r) => [
      ...r,
      { connector: 'google_drive', pathPrefix: '', actions: ['read', 'create', 'modify', 'list'] },
    ]);
  }
  function updateScopeRule(i, patch) {
    setScopeRules((r) => r.map((rule, idx) => (idx === i ? { ...rule, ...patch } : rule)));
  }
  function toggleScopeAction(i, action) {
    setScopeRules((r) =>
      r.map((rule, idx) => {
        if (idx !== i) return rule;
        const actions = rule.actions.includes(action)
          ? rule.actions.filter((a) => a !== action)
          : [...rule.actions, action];
        return { ...rule, actions };
      })
    );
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
        title: form.title.trim(),
        instructions: form.instructions.trim(),
        resourceScope: scopeRules.filter((r) => r.actions.length > 0),
        dependsOn: form.dependsOn,
      });
      setForm({ title: '', instructions: '', agentId: '', dependsOn: [] });
      setScopeRules([]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  function toggleDependsOn(taskId) {
    setForm((f) => ({
      ...f,
      dependsOn: f.dependsOn.includes(taskId)
        ? f.dependsOn.filter((x) => x !== taskId)
        : [...f.dependsOn, taskId],
    }));
  }

  return (
    <section className="view on">
      <div className="card">
        <div className="ct-row">
          <Link className="lnk" to="/projects">
            ← Projetos
          </Link>
        </div>
        <h3 className="ct mt">
          <Icon name="plus" />
          Nova tarefa
        </h3>
        <ErrorBox error={error} />
        <form className="stack mt" onSubmit={handleCreateTask} autoComplete="off">
          <div className="g2">
            <div className="field">
              <label htmlFor="t-title">Título</label>
              <input
                id="t-title"
                className="inp"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
                placeholder="ex: Organizar pasta Downloads"
              />
            </div>
            <div className="field">
              <label htmlFor="t-agent">Agente designado</label>
              <select
                id="t-agent"
                className="inp"
                value={form.agentId}
                onChange={(e) => setForm({ ...form, agentId: e.target.value })}
              >
                <option value="">— sem agente ainda —</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.provider})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="t-inst">Instruções (o que o agente deve fazer)</label>
            <textarea
              id="t-inst"
              className="inp"
              rows={4}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label>
              Escopo de recursos{' '}
              <span style={{ color: 'var(--mute2)' }}>
                — o que esta tarefa pode tocar (isola de outras tarefas/agentes)
              </span>
            </label>
            <div className="stack" style={{ gap: 10 }}>
              {scopeRules.length === 0 ? (
                <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
                  Sem regras: valem só as permissões globais do agente (menos isolado).
                </p>
              ) : (
                scopeRules.map((rule, i) => (
                  <div key={i} className="item col" style={{ margin: 0, gap: 10 }}>
                    <div className="g2">
                      <select
                        className="inp"
                        value={rule.connector}
                        onChange={(e) => updateScopeRule(i, { connector: e.target.value })}
                      >
                        {CONNECTORS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        className="inp"
                        placeholder="prefixo do caminho (opcional)"
                        value={rule.pathPrefix}
                        onChange={(e) => updateScopeRule(i, { pathPrefix: e.target.value })}
                      />
                    </div>
                    <div className="chips">
                      {ACTIONS.map((a) => (
                        <button
                          key={a}
                          type="button"
                          className={`chip ${rule.actions.includes(a) ? 'on' : ''}`}
                          onClick={() => toggleScopeAction(i, a)}
                        >
                          {a}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="chip"
                        style={{ marginLeft: 'auto', color: 'var(--red)' }}
                        onClick={() => removeScopeRule(i)}
                      >
                        remover
                      </button>
                    </div>
                  </div>
                ))
              )}
              <button
                type="button"
                className="btn ghost sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={addScopeRule}
              >
                <Icon name="plus" size="xs" />
                regra de escopo
              </button>
            </div>
          </div>

          {tasks.length > 0 && (
            <div className="field">
              <label>
                Depende de{' '}
                <span style={{ color: 'var(--mute2)' }}>— precisa terminar antes desta começar</span>
              </label>
              <div className="chips">
                {tasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`chip ${form.dependsOn.includes(t.id) ? 'on' : ''}`}
                    onClick={() => toggleDependsOn(t.id)}
                  >
                    {t.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button className="btn pri block" type="submit" disabled={saving}>
            {saving ? <span className="spin" /> : 'Criar tarefa'}
          </button>
        </form>
      </div>

      <div className="card">
        <div className="ct-row">
          <h3 className="ct">
            <Icon name="folder" />
            Tarefas do projeto
          </h3>
        </div>
        {loading ? (
          <>
            <div className="sk" />
            <div className="sk" />
          </>
        ) : tasks.length === 0 ? (
          <div className="empty">
            <Icon name="wand" />
            <b>Nenhuma tarefa neste projeto</b>
            Crie uma tarefa acima e designe um agente.
          </div>
        ) : (
          tasks.map((t) => {
            const agent = agents.find((a) => a.id === t.agent_id);
            return (
              <Link key={t.id} to={`/tasks/${t.id}`} className="item click">
                <div className="main">
                  <b>{t.title}</b>
                  <small>
                    {agent ? agent.name : 'sem agente'}
                    {(t.depends_on || []).length ? ` · depende de ${t.depends_on.length}` : ''}
                  </small>
                </div>
                <div className="end">
                  <StatusBadge status={t.status} />
                  <Icon name="chev" size="sm" />
                </div>
              </Link>
            );
          })
        )}
      </div>
    </section>
  );
}
