/**
 * Coquille applicative : en-tête (mobile), barre latérale (desktop),
 * navigation basse (mobile), bandeau d'enregistrement actif.
 */
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useMemo } from 'react';
import { Icon } from './Icon.jsx';
import { useOnline } from '../hooks/useOnline.js';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { useAuth } from '../sync/auth.jsx';
import { formatClock } from '../utils/format.js';
import { APP } from '../utils/constants.js';

const NAV_ITEMS = [
  { to: '/', icon: 'home', label: 'Accueil' },
  { to: '/record', icon: 'mic', label: 'Enregistrer', rec: true },
  { to: '/courses', icon: 'book', label: 'Mes cours' },
  { to: '/translate', icon: 'translate', label: 'Traduction' },
  { to: '/settings', icon: 'cog', label: 'Réglages' },
];

const TITLES = {
  '/': 'Accueil',
  '/record': 'Enregistrement',
  '/live': 'Transcription en direct',
  '/courses': 'Mes cours',
  '/translate': 'Traduction',
  '/settings': 'Paramètres',
  '/account': 'Compte',
};

function Brand() {
  return (
    <span className="brand">
      <span className="logo">
        <Icon name="mic" size={16} />
      </span>
      {APP.name}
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
          {formatClock(rec.clockMs)} · {paused ? 'en pause' : 'enregistrement…'}
        </div>
      </div>
      <button className="btn ghost" style={{ color: '#e4e4e7' }} onClick={() => navigate('/record')}>
        Ouvrir
      </button>
      <button
        className="btn danger"
        onClick={async () => {
          const course = await rec.stop();
          if (course) navigate(`/course/${course.id}`);
        }}
      >
        <Icon name="stop" size={16} />
        Terminer
      </button>
    </div>
  );
}

function StatusBits() {
  const online = useOnline();
  const { status, configured } = useAuth();
  let sync = 'Local uniquement';
  if (configured) {
    sync = status === 'signed-in' ? 'Compte connecté' : 'Compte configuré — hors connexion locale';
  }
  return (
    <div className="side-footer" aria-hidden="false">
      <span className="row" style={{ gap: 8, fontSize: 12 }}>
        <span className={`status-dot ${online ? 'ok' : 'off'}`} />
        {online ? 'En ligne' : 'Hors ligne'}
      </span>
      <span className="chip">
        <Icon name="db" size={13} />
        {sync}
      </span>
    </div>
  );
}

export function Shell({ children }) {
  const location = useLocation();
  const rec = useRecorder();
  const isRecording = rec.phase === 'recording';
  const activeSession = ['recording', 'paused', 'preparing'].includes(rec.phase);

  const title = useMemo(() => {
    if (location.pathname.startsWith('/course/')) return 'Cours';
    return TITLES[location.pathname] || 'CoursMemo';
  }, [location.pathname]);

  const navList = NAV_ITEMS;

  return (
    <div className="app-shell sidebar-layout">
      {/* Barre latérale — desktop */}
      <aside className="sidebar">
        <Brand />
        <nav>
          {navList.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={`nav-item ${item.rec && activeSession ? 'rec-cta' : ''}`}
            >
              <Icon name={item.icon} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <NavLink to="/account" className="nav-item">
          <Icon name="user" />
          Compte
        </NavLink>
        <StatusBits />
      </aside>

      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header className="app-header">
          <Brand />
          <span className="header-title" style={{ color: 'var(--text-2)', fontSize: 13 }}>
            {title}
          </span>
          <div className="header-actions">
            {activeSession && (
              <span className="chip accent" title="Session en cours">
                <Icon name="mic" size={13} />
                {formatClock(rec.clockMs)}
              </span>
            )}
            <NavLink to="/account" className="btn ghost icon-only" aria-label="Compte">
              <Icon name="user" size={18} />
            </NavLink>
          </div>
        </header>

        <main className="app-main">{children}</main>

        <footer className="footer-app">
          {APP.name} v{APP.version} — vos données restent sur cet appareil.
        </footer>

        {/* Navigation basse — mobile */}
        <nav className="bottom-nav">
          {navList.map((item) =>
            item.rec ? (
              <NavLink
                key={item.to}
                to={item.to}
                className={`nav-item rec-cta ${activeSession ? 'recording' : ''}`}
                aria-label={item.label}
                title={activeSession ? 'Session en cours' : 'Enregistrer un cours'}
              >
                <Icon name={activeSession && isRecording ? 'stop' : item.icon} size={24} />
              </NavLink>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className="nav-item"
              >
                <Icon name={item.icon} size={22} />
                {item.label}
              </NavLink>
            ),
          )}
        </nav>
      </div>

      <SessionBanner />
    </div>
  );
}
