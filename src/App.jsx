/** Racine assistée : fournisseurs + routes. Conserve volontairement une logique minimale. */
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { SettingsProvider, useSettings } from './hooks/useSettings.jsx';
import { ToastProvider } from './hooks/useToast.jsx';
import { RecorderProvider } from './hooks/useRecorder.jsx';
import { AuthProvider } from './sync/auth.jsx';
import { Shell } from './components/Shell.jsx';
import { EmptyState } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import RecordPage from './pages/Record.jsx';
import LiveTranscript from './pages/LiveTranscript.jsx';
import CoursesPage from './pages/Courses.jsx';
import CourseDetail from './pages/CourseDetail.jsx';
import TranslatePage from './pages/Translate.jsx';
import SettingsPage from './pages/Settings.jsx';
import AccountPage from './pages/Account.jsx';

function NotFound() {
  return (
    <EmptyState
      icon="search"
      title="Page inconnue"
      action={
        <Link to="/" className="btn primary">
          Retour à l'accueil
        </Link>
      }
    />
  );
}

/** Écran d'amorçage pendant que les réglages sortent d'IndexedDB. */
function Boot({ children }) {
  const { ready, error } = useSettings();
  if (!ready) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '70dvh' }}>
        {error ? (
          <EmptyState
            icon="warn"
            title="Impossible d'ouvrir le stockage local"
            action={
              <button className="btn primary" onClick={() => window.location.reload()}>
                Réessayer
              </button>
            }
          >
            IndexedDB a refusé l'accès (navigation privée, session limitée ou stockage
            désactivé). Vos cours restent sur cet appareil : CoursMemo a besoin de ce
            stockage pour fonctionner.
            <br />
            <span className="tiny">{String(error?.message || error)}</span>
          </EmptyState>
        ) : (
          <div style={{ textAlign: 'center', color: 'var(--text-2)' }}>Chargement…</div>
        )}
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <SettingsProvider>
        <AuthProvider>
          <ToastProvider>
            <Boot>
              <RecorderProvider>
                <Routes>
                  <Route element={<Shell />}>
                    <Route index element={<Dashboard />} />
                    <Route path="record" element={<RecordPage />} />
                    <Route path="live" element={<LiveTranscript />} />
                    <Route path="courses" element={<CoursesPage />} />
                    <Route path="course/:courseId" element={<CourseDetail />} />
                    <Route path="translate" element={<TranslatePage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="account" element={<AccountPage />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </RecorderProvider>
            </Boot>
          </ToastProvider>
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
  );
}
