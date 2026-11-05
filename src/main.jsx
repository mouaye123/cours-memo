/** Entrée de l'application : styles globaux, service worker PWA, montage React. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles/global.css';
import { registerSW } from 'virtual:pwa-register';

// Mise à jour automatique du service worker (PWA) dès publication d'une version.
registerSW({ immediate: true })?.catch?.(() => {});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
