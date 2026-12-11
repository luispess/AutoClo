import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import Icon from '../components/Icon.jsx';

export default function Skills() {
  const [skills, setSkills] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', description: '', instructions: '', fileAction: true });
  const [saving, setSaving] = useState(false);
  const [confirmSkill, setConfirmSkill] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setSkills(await api.skills.list());
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.skills.create({
        name: form.name.trim(),
        description: form.description.trim(),
        instructions: form.instructions.trim(),
        allowedTools: form.fileAction ? ['file_action'] : [],
      });
      setForm({ name: '', description: '', instructions: '', fileAction: true });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!confirmSkill) return;
    setDeleting(true);
    try {
      await api.skills.remove(confirmSkill.id);
      setConfirmSkill(null);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="view on">
      <div className="card">
        <h3 className="ct">
          <Icon name="wand" />
          Nova skill
        </h3>
        <p className="sub">
          Uma skill é um bloco de instruções que entra no prompt do agente, mais as ferramentas que ela libera.
        </p>
        <ErrorBox error={error} />
        <form className="stack" onSubmit={handleCreate} autoComplete="off">
          <div className="g2">
            <div className="field">
              <label htmlFor="sk-n">Nome</label>
              <input
                id="sk-n"
                className="inp"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="ex: organizador-de-arquivos"
              />
            </div>
            <div className="field">
              <label htmlFor="sk-d">Descrição curta</label>
              <input
                id="sk-d"
                className="inp"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="o que ela faz"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="sk-i">Instruções (vão para o prompt do agente)</label>
            <textarea
              id="sk-i"
              className="inp"
              rows={3}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              placeholder="Ex.: Ao organizar, crie subpastas por extensão e nunca sobrescreva sem ler antes."
            />
          </div>
          <label className="chk">
            <input
              type="checkbox"
              checked={form.fileAction}
              onChange={(e) => setForm({ ...form, fileAction: e.target.checked })}
            />
            <i />
            Libera acesso a arquivos (google_drive / github / device_bridge / r2)
          </label>
          <button className="btn pri block" type="submit" disabled={saving}>
            {saving ? <span className="spin" /> : 'Criar skill'}
          </button>
        </form>
      </div>

      <h4 className="h-label">Skills cadastradas</h4>

      {loading ? (
        <>
          <div className="sk" />
          <div className="sk" />
        </>
      ) : skills.length === 0 ? (
        <div className="card">
          <div className="empty">
            <Icon name="wand" />
            <b>Nenhuma skill ainda</b>
            Crie a primeira acima e depois atribua a um agente.
          </div>
        </div>
      ) : (
        skills.map((s) => (
          <div key={s.id} className="item col">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="ico">
                <Icon name="wand" />
              </div>
              <div className="main">
                <b>{s.name}</b>
                <small>{s.description || 'sem descrição'}</small>
              </div>
              <button
                type="button"
                className="btn danger sm"
                onClick={() => setConfirmSkill(s)}
                aria-label={`Excluir skill ${s.name}`}
              >
                <Icon name="trash" size="xs" />
              </button>
            </div>
            {s.instructions && (
              <div
                className="term"
                style={{
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'Inter, sans-serif',
                  fontSize: 13,
                  color: '#b6bfe6',
                }}
              >
                {s.instructions}
              </div>
            )}
            <div className="chips">
              {(s.allowed_tools || []).length > 0 ? (
                s.allowed_tools.map((t) => (
                  <span key={t} className="badge v sm">
                    {t}
                  </span>
                ))
              ) : (
                <span className="badge m sm">sem ferramentas</span>
              )}
            </div>
          </div>
        ))
      )}

      <ConfirmDialog
        open={Boolean(confirmSkill)}
        title="Excluir skill?"
        message={`"${confirmSkill?.name || ''}" será desvinculada de todos os agentes.`}
        confirmLabel="Excluir"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmSkill(null)}
      />
    </section>
  );
}
