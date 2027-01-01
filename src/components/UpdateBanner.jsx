/**
 * Bandeau discret de mise à jour PWA.
 * Apparaît quand une nouvelle version du service worker est activée alors
 * qu'un enregistrement est en cours (le rechargement automatique est alors
 * retenu). Hors enregistrement, le rechargement est automatique et ce bandeau
 * ne reste généralement pas affiché.
 */
import { useState, useSyncExternalStore } from 'react';
import { Icon } from './Icon.jsx';
import { useRecorder } from '../hooks/useRecorder.jsx';
import {
  isUpdateReady,
  subscribeUpdate,
  reloadForUpdate,
} from '../pwa/swUpdate.js';

export function UpdateBanner() {
  const ready = useSyncExternalStore(subscribeUpdate, isUpdateReady);
  const rec = useRecorder();
  const [dismissed, setDismissed] = useState(false);

  if (!ready || dismissed) return null;

  const busy = rec.phase !== 'idle';

  return (
    <div className={`update-banner ${busy ? 'busy' : ''}`} role="status">
      <span className="ub-icon">
        <Icon name="download" size={18} />
      </span>
      <div className="ub-text">
        {busy ? (
          <>
            <strong>Mise à jour prête.</strong> Terminez et sauvegardez votre
            enregistrement, puis rechargez l’application.
          </>
        ) : (
          <>
            <strong>Nouvelle version prête.</strong> Rechargez pour en profiter.
          </>
        )}
      </div>
      <button className="btn primary ub-action" onClick={reloadForUpdate}>
        Recharger
      </button>
      {!busy && (
        <button
          className="ub-close"
          aria-label="Fermer"
          onClick={() => setDismissed(true)}
        >
          <Icon name="x" size={15} />
        </button>
      )}
    </div>
  );
}
