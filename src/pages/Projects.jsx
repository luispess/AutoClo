import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import Icon from '../components/Icon.jsx';

export default function Projects() {
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', description: '' });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setProjects(await api.projects.list());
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
      await api.projects.create({
        name: form.name.trim(),
        description: form.description.trim(),
      });
      setForm({ name: '', description: '' });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="view on">
      <div className="card">
        <h3 className="ct">
          <Icon name="folder" />
          Novo projeto
        </h3>
        <p className="sub">
          Cada projeto agrupa tarefas — e cada tarefa tem um único agente, sem interferência entre eles.
        </p>
        <ErrorBox error={error} />
        <form className="g2" onSubmit={handleCreate} autoComplete="off">
          <div className="field">
            <label htmlFor="pj-n">Nome</label>
            <input
              id="pj-n"
              className="inp"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              placeholder="ex: Lançamento AutoClo"
            />
          </div>
          <div className="field">
            <label htmlFor="pj-d">Descrição</label>
            <input
              id="pj-d"
              className="inp"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="opcional"
            />
          </div>
          <button className="btn pri span2" type="submit" disabled={saving}>
            {saving ? <span className="spin" /> : 'Criar projeto'}
          </button>
        </form>
      </div>

      <h4 className="h-label">Projetos</h4>

      {loading ? (
        <>
          <div className="sk" />
          <div className="sk" />
        </>
      ) : projects.length === 0 ? (
        <div className="card">
          <div className="empty">
            <Icon name="folder" />
            <b>Nenhum projeto ainda</b>
            Crie o primeiro acima.
          </div>
        </div>
      ) : (
        projects.map((p) => (
          <Link key={p.id} to={`/projects/${p.id}`} className="item click">
            <div className="ico">
              <Icon name="folder" />
            </div>
            <div className="main">
              <b>{p.name}</b>
              <small>{p.description || 'sem descrição'}</small>
            </div>
            <div className="end">
              <Icon name="chev" size="sm" />
            </div>
          </Link>
        ))
      )}
    </section>
  );
}
