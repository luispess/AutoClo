import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

export default function Skills() {
  const [skills, setSkills] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', description: '', instructions: '', fileAction: true });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try { setSkills(await api.skills.list()); } catch (err) { setError(err); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.skills.create({
        name: form.name,
        description: form.description,
        instructions: form.instructions,
        allowedTools: form.fileAction ? ['file_action'] : [],
      });
      setForm({ name: '', description: '', instructions: '', fileAction: true });
      await load();
    } catch (err) { setError(err); } finally { setSaving(false); }
  }

  async function handleDelete(id) {
    if (!confirm('Excluir esta skill? Ela será desvinculada de qualquer agente.')) return;
    try { await api.skills.remove(id); await load(); } catch (err) { setError(err); }
  }

  return (
    <div>
      <h2>Skills</h2>
      <p className="muted">Uma skill é um bloco de instruções que entra no "system prompt" do agente, mais as ferramentas que ela libera para ele usar.</p>
      <ErrorBox error={error} />

      <form className="card" onSubmit={handleCreate}>
        <h3 style={{ marginTop: 0 }}>Nova skill</h3>
        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div className="col">
            <label>Nome</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="ex: organizador-de-arquivos" />
          </div>
          <div className="col">
            <label>Descrição curta</label>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="o que essa skill faz" />
          </div>
        </div>
        <div className="col" style={{ marginBottom: 14 }}>
          <label>Instruções (vão para o prompt do agente)</label>
          <textarea value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="ex: Ao organizar, crie subpastas por extensão e nunca sobrescreva sem antes ler o conteúdo." />
        </div>
        <label className="row" style={{ gap: 4, marginBottom: 14 }}>
          <input type="checkbox" checked={form.fileAction} onChange={(e) => setForm({ ...form, fileAction: e.target.checked })} />
          Libera acesso a arquivos (google_drive / github / device_bridge / r2)
        </label>
        <button type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Criar skill'}</button>
      </form>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Skills cadastradas</h3>
        {loading ? <p className="muted">Carregando...</p> : skills.length === 0 ? <p className="muted">Nenhuma skill ainda.</p> : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead><tr><th>Nome</th><th>Descrição</th><th>Ferramentas</th><th></th></tr></thead>
              <tbody>
                {skills.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Nome">{s.name}</td>
                    <td data-label="Descrição">{s.description || '—'}</td>
                    <td data-label="Ferramentas">{(s.allowed_tools || []).join(', ') || '—'}</td>
                    <td className="td-actions"><button className="danger" onClick={() => handleDelete(s.id)}>Excluir</button></td>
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
