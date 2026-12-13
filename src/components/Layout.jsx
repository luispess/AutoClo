import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useConnection } from './ConnectionContext.jsx';
import Icon, { IconSprite } from './Icon.jsx';

const DOCK_LINKS = [
  { to: '/', label: 'Conexão', end: true, icon: 'plug' },
  { to: '/agents', label: 'Agentes', icon: 'bot', match: ['/agents'] },
  { to: '/skills', label: 'Skills', icon: 'wand', match: ['/skills'] },
  { to: '/projects', label: 'Projetos', icon: 'folder', match: ['/projects', '/tasks'] },
  { to: '/devices', label: 'Dispositivos', icon: 'phone', match: ['/devices'] },
  { to: '/storage', label: 'Storage', icon: 'db', match: ['/storage', '/drive'] },
];

export default function Layout() {
  const { authStatus } = useConnection();
  const { pathname } = useLocation();

  // Só mostra "conectado" quando existe sessão autenticada de verdade.
  // /api/health é público e não prova que o token está configurado.
  const pillClass =
    authStatus === 'ok'
      ? 'pill'
      : authStatus === 'checking'
        ? 'pill busy'
        : authStatus === 'auth'
          ? 'pill demo'
          : 'pill err';
  const pillLabel =
    authStatus === 'ok'
      ? 'conectado'
      : authStatus === 'checking'
        ? 'conectando'
        : authStatus === 'auth'
          ? 'entrar'
          : 'offline';

  return (
    <>
      <div className="bg" aria-hidden="true">
        <i className="blob b1" />
        <i className="blob b2" />
        <i className="blob b3" />
      </div>
      <IconSprite />

      <div className="app">
        <header className="top">
          <div className="brand">
            <svg className="logo" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="lg" x1="6" y1="6" x2="42" y2="42">
                  <stop stopColor="#22d3ee" />
                  <stop offset=".55" stopColor="#5b8cf8" />
                  <stop offset="1" stopColor="#a06bff" />
                </linearGradient>
              </defs>
              <rect x="13" y="13" width="22" height="22" rx="5.5" stroke="url(#lg)" strokeWidth="2.6" />
              <rect x="19.5" y="19.5" width="9" height="9" rx="2.2" stroke="url(#lg)" strokeWidth="2.4" />
              <g stroke="url(#lg)" strokeWidth="2.4" strokeLinecap="round">
                <path d="M19 13V6M24 13V4M29 13V6M19 35v7M24 35v9M29 35v7M13 19H6M13 24H4M13 29H6M35 19h7M35 24h9M35 29h7" />
              </g>
              <g fill="#22d3ee">
                <circle cx="19" cy="5" r="1.6" />
                <circle cx="29" cy="5" r="1.6" />
                <circle cx="5" cy="19" r="1.6" />
                <circle cx="43" cy="29" r="1.6" />
              </g>
            </svg>
            <div>
              <h1>AutoClo</h1>
              <small>Agent Hub</small>
            </div>
          </div>
          <div className={pillClass} role="status" aria-live="polite">
            <i />
            <span>{pillLabel}</span>
          </div>
        </header>

        <main className="view-anim">
          <Outlet />
        </main>
      </div>

      <nav className="dock" aria-label="Navegação principal">
        {DOCK_LINKS.map((l) => {
          const isMatched = l.end
            ? pathname === '/'
            : l.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
          return (
            <NavLink key={l.to} to={l.to} className={isMatched ? 'on' : ''}>
              <Icon name={l.icon} />
              <span>{l.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </>
  );
}
