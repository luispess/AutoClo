import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

const PROVIDERS = [
  { value: 'grok', label: 'Grok (xAI)' },
  { value: 'gemini', label: 'Gemini (Google)' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'cloudflare_workers', label: 'Cloudflare Workers AI' },
  { value: 'openrouter', label: 'OpenRouter' },
];

const CONNECTORS = ['google_drive', 'github', 'device_bridge', 'r2'];

const DEFAULT_MODEL = {
  grok: 'grok-3',
  gemini: 'gemini-2.5-pro',
  deepseek: 'deepseek-chat',
  cloudflare_workers: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  openrouter: 'openrouter/auto',
};

export default function Agents() {
  const [agents, setAgents] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    name: '', provider: 'grok', model: DEFAULT_MODEL.grok, systemPrompt: '',
    create: true, modify: true, delete: false, connectors: [],
  });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try { setAgents(await api.agents.list()); } catch (err) { setError(err); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function toggleConnector(c) {
    setForm((f) => ({
      ...f,
      connectors: f.connectors.includes(c) ? f.connectors.filter((x) => x !== c) : [...f.connectors, c],
    }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.agents.create({
        name: form.name,
        provider: form.provider,
        model: form.model,
        systemPrompt: form.systemPrompt,
        permissions: { create: form.create, modify: form.modify, delete: form.delete, connectors: form.connectors },
      });
      setForm({ ...form, name: '', systemPrompt: '' });
      await load();
    } catch (err) { setError(err); } finally { setSaving(false); }
  }

  async function handleDelete(id) {
    if (!confirm('Excluir este agente?')) return;
    try { await api.agents.remove(id); await load(); } catch (err) { setError(err); }
  }

  return (
    <div>
      <h2>Agentes</h2>
      <p className="muted">Cada agente é uma instância configurada de um provedor de IA, com suas próprias permissões de arquivo e skills.</p>
      <ErrorBox error={error} />

      <form className="card" onSubmit={handleCreate}>
        <h3 style={{ marginTop: 0 }}>Novo agente</h3>
        <div className="grid-2">
          <div className="col">
            <label>Nome</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="ex: grok-organizador" />
          </div>
          <div className="col">
            <label>Provedor</label>
            <select
              value={form.provider}
              onChange={(e) => setForm({ ...form, provider: e.target.value, model: DEFAULT_MODEL[e.target.value] })}
            >
              {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div className="col">
            <label>Modelo</label>
            <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required />
          </div>
          <div className="col">
            <label>Conectores liberados</label>
            <div className="row">
              {CONNECTORS.map((c) => (
                <label key={c} className="row" style={{ gap: 4 }}>
                  <input type="checkbox" checked={form.connectors.includes(c)} onChange={() => toggleConnector(c)} /> {c}
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="col" style={{ margin: '14px 0' }}>
          <label>System prompt (como o agente deve se comportar)</label>
          <textarea value={form.systemPrompt} onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })} />
        </div>
        <div className="row" style={{ marginBottom: 14 }}>
          <label className="row" style={{ gap: 4 }}><input type="checkbox" checked={form.create} onChange={(e) => setForm({ ...form, create: e.target.checked })} /> criar arquivos</label>
          <label className="row" style={{ gap: 4 }}><input type="checkbox" checked={form.modify} onChange={(e) => setForm({ ...form, modify: e.target.checked })} /> modificar arquivos</label>
          <label className="row" style={{ gap: 4 }}><input type="checkbox" checked={form.delete} onChange={(e) => setForm({ ...form, delete: e.target.checked })} /> excluir arquivos</label>
        </div>
        <button type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Criar agente'}</button>
      </form>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Agentes cadastrados</h3>
        {loading ? <p className="muted">Carregando...</p> : agents.length === 0 ? <p className="muted">Nenhum agente ainda.</p> : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead><tr><th>Nome</th><th>Provedor</th><th>Modelo</th><th>Ativo</th><th></th></tr></thead>
              <tbody>
                {agents.map((a) => (
                  <tr key={a.id}>
                    <td data-label="Nome"><Link className="link" to={`/agents/${a.id}`}>{a.name}</Link></td>
                    <td data-label="Provedor">{a.provider}</td>
                    <td data-label="Modelo">{a.model}</td>
                    <td data-label="Ativo">{a.is_active ? 'sim' : 'não'}</td>
                    <td className="td-actions"><button className="danger" onClick={() => handleDelete(a.id)}>Excluir</button></td>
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
