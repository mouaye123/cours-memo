/** Entrée de l'application : styles globaux, service worker PWA, montage React. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { registerAppSW } from './pwa/swUpdate.js';
import './styles/global.css';

// Service worker PWA : enregistrement et mises à jour maîtrisés
// (pas de rechargement automatique pendant un enregistrement).
registerAppSW();

// Mémorise la dernière erreur globale pour un diagnostic éventuel.
try {
  window.addEventListener('error', (event) => {
    localStorage.setItem(
      'coursmemo:last-error',
      JSON.stringify({
        message: event.message,
        source: event.filename,
        line: event.lineno,
        at: new Date().toISOString(),
      }),
    );
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    localStorage.setItem(
      'coursmemo:last-rejection',
      JSON.stringify({
        message: String(reason?.message || reason),
        stack: String(reason?.stack || ''),
        at: new Date().toISOString(),
      }),
    );
  });
} catch {
  /* localStorage indisponible : diagnostic désactivé */
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
