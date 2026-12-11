import { NavLink, Outlet } from 'react-router-dom';
import { useConnection } from './ConnectionContext.jsx';

const links = [
  { to: '/', label: 'Conexão', end: true },
  { to: '/agents', label: 'Agentes' },
  { to: '/skills', label: 'Skills' },
  { to: '/projects', label: 'Projetos' },
  { to: '/devices', label: 'Dispositivos' },
];

export default function Layout() {
  const { connection } = useConnection();
  const connected = Boolean(connection.hubUrl && connection.token);

  return (
    <div className="app-shell">
      <nav className="sidebar">
        <h1>🤖 Agent Hub</h1>
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            {l.label}
          </NavLink>
        ))}
        <div className="conn-status">
          {connected ? (
            <>
              <span className="badge ok">conectado</span>
              <div style={{ marginTop: 6, wordBreak: 'break-all' }}>{connection.hubUrl}</div>
            </>
          ) : (
            <span className="badge err">não conectado</span>
          )}
        </div>
      </nav>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
