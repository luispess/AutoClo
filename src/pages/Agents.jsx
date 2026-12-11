import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import Icon from '../components/Icon.jsx';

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

export default function Agents() {
  const [agents, setAgents] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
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
  const [saving, setSaving] = useState(false);
  const [confirmAgent, setConfirmAgent] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setAgents(await api.agents.list());
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function toggleConnector(c) {
    setForm((f) => ({
      ...f,
      connectors: f.connectors.includes(c)
        ? f.connectors.filter((x) => x !== c)
        : [...f.connectors, c],
    }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    const resolvedModel = form.model === '__custom' ? form.customModel.trim() : form.model;
    if (!resolvedModel) {
      setError(new Error('Informe o modelo do agente.'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.agents.create({
        name: form.name.trim(),
        provider: form.provider,
        model: resolvedModel,
        systemPrompt: form.systemPrompt.trim(),
        permissions: {
          create: form.create,
          modify: form.modify,
          delete: form.delete,
          connectors: form.connectors,
        },
      });
      setForm((f) => ({ ...f, name: '', systemPrompt: '', customModel: '' }));
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!confirmAgent) return;
    setDeleting(true);
    try {
      await api.agents.remove(confirmAgent.id);
      setConfirmAgent(null);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setDeleting(false);
    }
  }

  const activeProvider = PROVIDERS.find((p) => p.value === form.provider) || PROVIDERS[0];

  return (
    <section className="view on">
      <div className="card">
        <div className="ct-row">
          <h3 className="ct">
            <Icon name="bot" />
            Agentes
          </h3>
          <button
            type="button"
            className="btn pri sm"
            onClick={() => setShowCreate((v) => !v)}
          >
            <Icon name={showCreate ? 'x' : 'plus'} size="xs" />
            {showCreate ? 'Fechar' : 'Novo'}
          </button>
        </div>
        <p className="sub" style={{ marginBottom: 0 }}>
          Cada agente é uma instância de um provedor de IA com permissões de arquivo e skills próprias. Toque em um para configurar.
        </p>
      </div>

      <ErrorBox error={error} />

      {showCreate && (
        <form className="card" onSubmit={handleCreate} autoComplete="off">
          <h3 className="ct">
            <Icon name="bot" />
            Novo agente
          </h3>
          <div className="stack mt">
            <div className="g3">
              <div className="field">
                <label htmlFor="ag-name">Nome</label>
                <input
                  id="ag-name"
                  className="inp"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  placeholder="ex: grok-organizador"
                />
              </div>
              <div className="field">
                <label htmlFor="ag-prov">Provedor</label>
                <select
                  id="ag-prov"
                  className="inp"
                  value={form.provider}
                  onChange={(e) => {
                    const next = PROVIDERS.find((p) => p.value === e.target.value) || PROVIDERS[0];
                    setForm({
                      ...form,
                      provider: e.target.value,
                      model: next.models[0] || '__custom',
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
                <label htmlFor="ag-model">Modelo</label>
                <select
                  id="ag-model"
                  className="inp"
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                >
                  {activeProvider.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  <option value="__custom">Outro…</option>
                </select>
              </div>
            </div>

            {form.model === '__custom' && (
              <input
                className="inp"
                placeholder="Nome do modelo"
                value={form.customModel}
                onChange={(e) => setForm({ ...form, customModel: e.target.value })}
                required
              />
            )}

            <div className="chks">
              <span className="lbl">Conectores liberados</span>
              {CONNECTORS.map((c) => (
                <label key={c} className="chk">
                  <input
                    type="checkbox"
                    checked={form.connectors.includes(c)}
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
              value={form.systemPrompt}
              onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
            />

            <div className="chks">
              <span className="lbl">Permissões</span>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={form.create}
                  onChange={(e) => setForm({ ...form, create: e.target.checked })}
                />
                <i />
                criar arquivos
              </label>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={form.modify}
                  onChange={(e) => setForm({ ...form, modify: e.target.checked })}
                />
                <i />
                modificar arquivos
              </label>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={form.delete}
                  onChange={(e) => setForm({ ...form, delete: e.target.checked })}
                />
                <i />
                excluir arquivos
              </label>
            </div>

            <button className="btn pri block" type="submit" disabled={saving}>
              {saving ? <span className="spin" /> : 'Criar agente'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <>
          <div className="sk" />
          <div className="sk" />
          <div className="sk" />
        </>
      ) : agents.length === 0 ? (
        <div className="card">
          <div className="empty">
            <Icon name="bot" />
            <b>Nenhum agente ainda</b>
            Toque em Novo para criar o primeiro agente.
          </div>
        </div>
      ) : (
        agents.map((a) => (
          <div key={a.id} className="item click">
            <Link
              to={`/agents/${a.id}`}
              style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, textDecoration: 'none' }}
            >
              <div className="ico">
                <Icon name="bot" />
              </div>
              <div className="main">
                <b>{a.name}</b>
                <small>
                  {a.provider} · {a.model}
                </small>
              </div>
              <div className="end">
                {(a.permissions?.connectors || []).slice(0, 2).map((c) => (
                  <span key={c} className="badge m sm">
                    {c}
                  </span>
                ))}
                <span className={`badge sm ${a.is_active ? 'st-done' : 'st-cancelled'}`}>
                  {a.is_active ? 'ativo' : 'inativo'}
                </span>
                <Icon name="chev" size="sm" />
              </div>
            </Link>
            <button
              type="button"
              className="btn danger sm"
              onClick={() => setConfirmAgent(a)}
              aria-label={`Excluir ${a.name}`}
            >
              <Icon name="trash" size="xs" />
            </button>
          </div>
        ))
      )}

      <ConfirmDialog
        open={Boolean(confirmAgent)}
        title="Excluir agente?"
        message={`"${confirmAgent?.name || ''}" será removido permanentemente.`}
        confirmLabel="Excluir"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmAgent(null)}
      />
    </section>
  );
}
