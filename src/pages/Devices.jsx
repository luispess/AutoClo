import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

export default function Devices() {
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try { setJobs(await api.deviceJobs.list()); } catch (err) { setError(err); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  return (
    <div>
      <h2>Dispositivos (computador / celular)</h2>
      <p className="muted">
        O backend não acessa seu computador ou celular diretamente — um pequeno agente local (veja{' '}
        <code>device-agent/local-bridge-example.js</code> no backend) busca esses jobs e executa a ação na sua máquina.
        Esta tela só mostra o andamento.
      </p>
      <ErrorBox error={error} />
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Jobs recentes</h3>
          <button className="secondary" onClick={load}>Atualizar</button>
        </div>
        {loading ? <p className="muted">Carregando...</p> : jobs.length === 0 ? <p className="muted">Nenhum job ainda.</p> : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead><tr><th>Dispositivo</th><th>Ação</th><th>Recurso</th><th>Status</th><th>Criado em</th></tr></thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td data-label="Dispositivo">{j.device_name}</td>
                    <td data-label="Ação">{j.action}</td>
                    <td data-label="Recurso" className="resource-cell">{j.resource_key}</td>
                    <td data-label="Status"><StatusBadge status={j.status} /></td>
                    <td data-label="Criado em">{new Date(j.created_at).toLocaleString('pt-BR')}</td>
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
