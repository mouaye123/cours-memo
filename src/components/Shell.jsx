/**
 * Coquille applicative : barre latérale (desktop), en-tête et navigation
 * basse (mobile), bandeau de session d'enregistrement active.
 */
import { NavLink, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { Icon } from './Icon.jsx';
import { UpdateBanner } from './UpdateBanner.jsx';
import { useOnline } from '../hooks/useOnline.js';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { formatClock } from '../utils/format.js';
import { APP } from '../utils/constants.js';

const NAV_ITEMS = [
  { to: '/', icon: 'home', label: 'Accueil', end: true },
  { to: '/courses', icon: 'book', label: 'Mes cours', match: ['/courses', '/course'] },
  { to: '/record', icon: 'mic', label: 'Enregistrer', rec: true },
  { to: '/settings', icon: 'cog', label: 'Réglages' },
];

function Brand({ compact = false }) {
  return (
    <span className={`brand ${compact ? 'compact' : ''}`}>
      <span className="logo">
        <Icon name="mic" size={17} />
      </span>
      <span className="brand-text">
        {APP.name}
        {!compact && <small>Transcription de cours</small>}
      </span>
    </span>
  );
}

function SessionBanner() {
  const rec = useRecorder();
  const location = useLocation();
  const navigate = useNavigate();
  const active = rec.phase === 'recording' || rec.phase === 'paused';
  const hide = location.pathname === '/record' || location.pathname === '/live';
  if (!active || hide) return null;
  const paused = rec.phase === 'paused';
  return (
    <div className="session-banner">
      <span className={`rec-dot ${paused ? 'paused' : ''}`} />
      <div className="grow">
        <div className="s-title">{rec.course?.title || 'Cours en cours'}</div>
        <div className="s-time">
          {formatClock(rec.clockMs)} · {paused ? 'en pause' : 'enregistrement'}
        </div>
      </div>
      <button className="btn banner-ghost" onClick={() => navigate('/record')}>
        Ouvrir
      </button>
      <button
        className="btn danger"
        onClick={async () => {
          const course = await rec.stop();
          if (course) navigate(`/course/${course.id}`);
        }}
      >
        <Icon name="stop" size={15} />
        Terminer
      </button>
    </div>
  );
}

function StatusBits() {
  const online = useOnline();
  return (
    <div className="side-footer">
      <span className="side-status">
        <span className={`status-dot ${online ? 'ok' : 'off'}`} />
        {online ? 'En ligne' : 'Hors ligne'}
      </span>
      <span className="side-privacy">
        <Icon name="lock" size={13} />
        100 % local, rien n'est envoyé
      </span>
    </div>
  );
}

export function Shell() {
  const location = useLocation();
  const rec = useRecorder();
  const activeSession = ['recording', 'paused'].includes(rec.phase);
  const isRecording = rec.phase === 'recording';

  const isActive = (item) => {
    if (item.end) return location.pathname === '/';
    if (item.match) return item.match.some((p) => location.pathname.startsWith(p));
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  };

  return (
    <div className="app-shell sidebar-layout">
      {/* Barre latérale — desktop */}
      <aside className="sidebar">
        <Brand />
        <nav className="side-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={`nav-item ${item.rec ? 'rec-cta' : ''} ${isActive(item) ? 'active' : ''}`}
            >
              <Icon name={item.icon} />
              {item.label}
              {item.rec && <span className="nav-fab-dot" />}
            </NavLink>
          ))}
        </nav>
        <StatusBits />
      </aside>

      <div className="app-column">
        <header className="app-header">
          <Brand compact />
          <div className="header-actions">
            {activeSession && (
              <NavLink to="/record" className="chip accent live-chip" title="Session en cours">
                <span className={`status-dot ${isRecording ? 'rec' : 'warn'}`} />
                {formatClock(rec.clockMs)}
              </NavLink>
            )}
          </div>
        </header>

        <main className="app-main">
          <Outlet />
        </main>

        <nav className="bottom-nav" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) =>
            item.rec ? (
              <NavLink
                key={item.to}
                to={item.to}
                className={`nav-item rec-cta ${activeSession ? 'recording' : ''} ${isActive(item) ? 'active' : ''}`}
                aria-label={item.label}
                title={activeSession ? 'Session en cours' : 'Enregistrer un cours'}
              >
                <Icon name={item.icon} size={26} />
              </NavLink>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={`nav-item ${isActive(item) ? 'active' : ''}`}
              >
                <Icon name={item.icon} size={22} />
                {item.label}
              </NavLink>
            ),
          )}
        </nav>

        <footer className="footer-app">
          {APP.name} · vos cours restent sur cet appareil.
        </footer>
      </div>

      <SessionBanner />
      <UpdateBanner />
    </div>
  );
}
