import { NavLink, Outlet } from 'react-router-dom';
import { useConnection } from './ConnectionContext.jsx';

function NavIcon({ name }) {
  const props = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' };
  switch (name) {
    case 'connection':
      return (
        <svg {...props}>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
    case 'agents':
      return (
        <svg {...props}>
          <rect x="4" y="8" width="16" height="12" rx="3" />
          <path d="M12 4v4" />
          <circle cx="9" cy="14" r="1" fill="currentColor" />
          <circle cx="15" cy="14" r="1" fill="currentColor" />
        </svg>
      );
    case 'skills':
      return (
        <svg {...props}>
          <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z" />
        </svg>
      );
    case 'projects':
      return (
        <svg {...props}>
          <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
        </svg>
      );
    case 'devices':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="14" height="10" rx="2" />
          <path d="M7 18h6" />
          <rect x="15" y="10" width="6" height="10" rx="1.5" />
        </svg>
      );
    case 'storage':
      return (
        <svg {...props}>
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
          <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
        </svg>
      );
    default:
      return null;
  }
}

const links = [
  { to: '/', label: 'Conexão', end: true, icon: 'connection' },
  { to: '/agents', label: 'Agentes', icon: 'agents' },
  { to: '/skills', label: 'Skills', icon: 'skills' },
  { to: '/projects', label: 'Projetos', icon: 'projects' },
  { to: '/devices', label: 'Dispositivos', icon: 'devices' },
  { to: '/storage', label: 'Storage', icon: 'storage' },
];

const sidebarLinks = [
  ...links,
  { to: '/drive', label: 'Google Drive', icon: 'drive' },
];

export default function Layout() {
  const { connection } = useConnection();
  const connected = Boolean(connection.hubUrl);

  return (
    <div className="app-shell">
      <header className="mobile-header">
        <h1 className="mobile-header-title">Agent Hub</h1>
        <div className="mobile-header-status">
          <span className={`badge ${connected ? 'ok' : 'err'}`}>
            {connected ? 'conectado' : 'não conectado'}
          </span>
        </div>
      </header>

      <nav className="sidebar" aria-label="Navegação principal">
        <h1>Agent Hub</h1>
        {sidebarLinks.map((l) => (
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

      <nav className="mobile-tabbar" aria-label="Navegação mobile">
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <NavIcon name={l.icon} />
            <span>{l.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
