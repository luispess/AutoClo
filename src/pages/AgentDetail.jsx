import { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import Icon from '../components/Icon.jsx';

const CONNECTORS = ['google_drive', 'github', 'device_bridge', 'r2'];
const PROVIDERS = [
  { value: 'grok', label: 'Grok (xAI)' },
  { value: 'gemini', label: 'Gemini (Google)' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'cloudflare_workers', label: 'Cloudflare Workers AI' },
  { value: 'openrouter', label: 'OpenRouter' },
];
const DEFAULT_MODEL = {
  grok: 'grok-3',
  gemini: 'gemini-2.5-pro',
  deepseek: 'deepseek-chat',
  cloudflare_workers: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  openrouter: 'openrouter/auto',
};

export default function AgentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [agent, setAgent] = useState(null);
  const [allSkills, setAllSkills] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [provider, setProvider] = useState('grok');
  const [model, setModel] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, skills] = await Promise.all([api.agents.get(id), api.skills.list()]);
      setAgent(a);
      setProvider(a.provider);
      setModel(a.model);
      setSystemPrompt(a.system_prompt || '');
      setAllSkills(skills);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSaveConfig(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.agents.update(id, { provider, model, system_prompt: systemPrompt });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function updateAgent(patch) {
    setSaving(true);
    setError(null);
    try {
      await api.agents.update(id, patch);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function updatePermissions(patch) {
    const permissions = { ...agent.permissions, ...patch };
    await updateAgent({ permissions });
  }

  function toggleConnector(c) {
    const connectors = agent.permissions.connectors || [];
    const next = connectors.includes(c)
      ? connectors.filter((x) => x !== c)
      : [...connectors, c];
    updatePermissions({ connectors: next });
  }

  async function toggleSkill(skillId, assigned) {
    try {
      if (assigned) await api.agents.unassignSkill(id, skillId);
      else await api.agents.assignSkill(id, skillId);
      await load();
    } catch (err) {
      setError(err);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await api.agents.remove(id);
      navigate('/agents');
    } catch (err) {
      setError(err);
      setSaving(false);
      setConfirmOpen(false);
    }
  }

  if (!agent) {
    return (
      <section className="view on">
        <ErrorBox error={error} />
        <div className="sk" />
        <div className="sk" />
      </section>
    );
  }

  const assignedIds = new Set((agent.skills || []).map((s) => s.id));
  const perms = agent.permissions || {};

  return (
    <section className="view on">
      <div className="card">
        <div className="ct-row">
          <Link className="lnk" to="/agents">
            ← Agentes
          </Link>
          <span className={`badge sm ${agent.is_active ? 'st-done' : 'st-cancelled'}`}>
            {agent.is_active ? 'ativo' : 'inativo'}
          </span>
        </div>
        <h3 className="ct mt">
          <Icon name="bot" />
          {agent.name}
        </h3>
        <p className="sub" style={{ marginBottom: 14 }}>
          {agent.provider} · <code>{agent.model}</code>
        </p>
        <div className="item" style={{ marginTop: 0 }}>
          <div className="main">
            <b>Agente ativo</b>
            <small>Inativos não podem receber execuções</small>
          </div>
          <label className="sw">
            <input
              type="checkbox"
              checked={Boolean(agent.is_active)}
              onChange={(e) => updateAgent({ is_active: e.target.checked })}
              disabled={saving}
            />
            <i />
          </label>
        </div>
      </div>

      <ErrorBox error={error} />

      <form className="card" onSubmit={handleSaveConfig}>
        <h3 className="ct">
          <Icon name="wand" />
          Provedor e modelo
        </h3>
        <div className="stack mt">
          <div className="g2">
            <div className="field">
              <label htmlFor="ad-prov">Provedor</label>
              <select
                id="ad-prov"
                className="inp"
                value={provider}
                onChange={(e) => {
                  const next = e.target.value;
                  setProvider(next);
                  setModel(DEFAULT_MODEL[next] || '');
                }}
                disabled={saving}
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ad-model">Modelo</label>
              <input
                id="ad-model"
                className="inp"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                required
                disabled={saving}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="ad-sys">System prompt</label>
            <textarea
              id="ad-sys"
              className="inp"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              disabled={saving}
            />
          </div>
          <button type="submit" className="btn pri block" disabled={saving}>
            {saving ? <span className="spin" /> : 'Salvar configuração'}
          </button>
        </div>
      </form>

      <div className="card">
        <h3 className="ct">
          <Icon name="shield" />
          Permissões de arquivo
        </h3>
        <p className="sub">
          Vale para todas as tarefas deste agente, salvo um escopo mais restrito definido na própria tarefa.
        </p>
        <div className="chks">
          <label className="chk">
            <input
              type="checkbox"
              checked={Boolean(perms.create)}
              onChange={(e) => updatePermissions({ create: e.target.checked })}
              disabled={saving}
            />
            <i />
            criar
          </label>
          <label className="chk">
            <input
              type="checkbox"
              checked={Boolean(perms.modify)}
              onChange={(e) => updatePermissions({ modify: e.target.checked })}
              disabled={saving}
            />
            <i />
            modificar
          </label>
          <label className="chk">
            <input
              type="checkbox"
              checked={Boolean(perms.delete)}
              onChange={(e) => updatePermissions({ delete: e.target.checked })}
              disabled={saving}
            />
            <i />
            excluir
          </label>
        </div>

        <h4 className="h-label">Conectores liberados</h4>
        <div className="chks mt">
          {CONNECTORS.map((c) => (
            <label key={c} className="chk">
              <input
                type="checkbox"
                checked={(perms.connectors || []).includes(c)}
                onChange={() => toggleConnector(c)}
                disabled={saving}
              />
              <i />
              {c}
            </label>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 className="ct">
          <Icon name="wand" />
          Skills do agente
        </h3>
        {allSkills.length === 0 ? (
          <p className="sub" style={{ marginBottom: 0 }}>
            Nenhuma skill criada ainda. Crie na aba Skills.
          </p>
        ) : (
          <div className="chips mt">
            {allSkills.map((s) => {
              const assigned = assignedIds.has(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`chip ${assigned ? 'on' : ''}`}
                  onClick={() => toggleSkill(s.id, assigned)}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <button
          type="button"
          className="btn danger block"
          onClick={() => setConfirmOpen(true)}
          disabled={saving}
        >
          <Icon name="trash" size="sm" />
          Excluir agente
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir agente?"
        message={`"${agent.name}" será removido. Tarefas designadas a ele ficarão sem agente.`}
        confirmLabel="Excluir"
        danger
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </section>
  );
}
