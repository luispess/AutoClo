import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

export default function Projects() {
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', description: '' });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try { setProjects(await api.projects.list()); } catch (err) { setError(err); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.projects.create(form);
      setForm({ name: '', description: '' });
      await load();
    } catch (err) { setError(err); } finally { setSaving(false); }
  }

  return (
    <div>
      <h2>Projetos</h2>
      <p className="muted">Cada projeto agrupa tarefas, e cada tarefa é designada a um único agente — sem que um interfira no trabalho do outro.</p>
      <ErrorBox error={error} />

      <form className="card" onSubmit={handleCreate}>
        <h3 style={{ marginTop: 0 }}>Novo projeto</h3>
        <div className="grid-2">
          <div className="col">
            <label>Nome</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="col">
            <label>Descrição</label>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <button type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Criar projeto'}</button>
        </div>
      </form>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Projetos</h3>
        {loading ? <p className="muted">Carregando...</p> : projects.length === 0 ? <p className="muted">Nenhum projeto ainda.</p> : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead><tr><th>Nome</th><th>Descrição</th></tr></thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Nome"><Link className="link" to={`/projects/${p.id}`}>{p.name}</Link></td>
                    <td data-label="Descrição">{p.description || '—'}</td>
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
