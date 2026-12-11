import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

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
  const [agent, setAgent] = useState(null);
  const [allSkills, setAllSkills] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [provider, setProvider] = useState('grok');
  const [model, setModel] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');

  async function load() {
    try {
      const [a, skills] = await Promise.all([api.agents.get(id), api.skills.list()]);
      setAgent(a);
      setProvider(a.provider);
      setModel(a.model);
      setSystemPrompt(a.system_prompt || '');
      setAllSkills(skills);
    } catch (err) { setError(err); }
  }
  useEffect(() => { load(); }, [id]);

  async function handleSaveConfig(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.agents.update(id, { provider, model, system_prompt: systemPrompt });
      await load();
    } catch (err) { setError(err); } finally { setSaving(false); }
  }

  async function updatePermissions(patch) {
    setSaving(true);
    try {
      const permissions = { ...agent.permissions, ...patch };
      await api.agents.update(id, { permissions });
      await load();
    } catch (err) { setError(err); } finally { setSaving(false); }
  }

  function toggleConnector(c) {
    const connectors = agent.permissions.connectors || [];
    const next = connectors.includes(c) ? connectors.filter((x) => x !== c) : [...connectors, c];
    updatePermissions({ connectors: next });
  }

  async function toggleSkill(skillId, assigned) {
    try {
      if (assigned) await api.agents.unassignSkill(id, skillId);
      else await api.agents.assignSkill(id, skillId);
      await load();
    } catch (err) { setError(err); }
  }

  if (!agent) return <div><ErrorBox error={error} /><p className="muted">Carregando...</p></div>;

  const assignedIds = new Set((agent.skills || []).map((s) => s.id));

  return (
    <div>
      <p><Link className="link" to="/agents">← Agentes</Link></p>
      <h2>{agent.name}</h2>
      <ErrorBox error={error} />

      <form className="card" onSubmit={handleSaveConfig}>
        <h3 style={{ marginTop: 0 }}>Provedor e modelo</h3>
        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div className="col">
            <label>Provedor</label>
            <select
              value={provider}
              onChange={(e) => {
                const next = e.target.value;
                setProvider(next);
                setModel(DEFAULT_MODEL[next] || '');
              }}
              disabled={saving}
            >
              {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div className="col">
            <label>Modelo</label>
            <input value={model} onChange={(e) => setModel(e.target.value)} required disabled={saving} />
          </div>
        </div>
        <div className="col" style={{ marginBottom: 14 }}>
          <label>System prompt</label>
          <textarea value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} disabled={saving} />
        </div>
        <button type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Salvar configuração'}</button>
      </form>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Permissões de arquivo</h3>
        <p className="muted">Vale para todas as tarefas deste agente, salvo um escopo mais restrito definido na própria tarefa.</p>
        <div className="row" style={{ marginBottom: 14 }}>
          <label className="row" style={{ gap: 4 }}>
            <input type="checkbox" checked={!!agent.permissions.create} onChange={(e) => updatePermissions({ create: e.target.checked })} disabled={saving} /> criar
          </label>
          <label className="row" style={{ gap: 4 }}>
            <input type="checkbox" checked={!!agent.permissions.modify} onChange={(e) => updatePermissions({ modify: e.target.checked })} disabled={saving} /> modificar
          </label>
          <label className="row" style={{ gap: 4 }}>
            <input type="checkbox" checked={!!agent.permissions.delete} onChange={(e) => updatePermissions({ delete: e.target.checked })} disabled={saving} /> excluir
          </label>
        </div>
        <label>Conectores liberados</label>
        <div className="row">
          {CONNECTORS.map((c) => (
            <label key={c} className="row" style={{ gap: 4 }}>
              <input type="checkbox" checked={(agent.permissions.connectors || []).includes(c)} onChange={() => toggleConnector(c)} disabled={saving} /> {c}
            </label>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Skills atribuídas</h3>
        {allSkills.length === 0 ? (
          <p className="muted">Nenhuma skill cadastrada ainda. Crie em "Skills".</p>
        ) : (
          <div className="pill-list">
            {allSkills.map((s) => {
              const assigned = assignedIds.has(s.id);
              return (
                <label key={s.id} className="pill" style={{ cursor: 'pointer', borderColor: assigned ? 'var(--accent)' : undefined }}>
                  <input type="checkbox" checked={assigned} onChange={() => toggleSkill(s.id, assigned)} style={{ margin: 0 }} />
                  {s.name}
                </label>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
