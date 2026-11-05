/** Traduction : adaptation LibreTranslate-compatible (explicitement configurée). */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../hooks/useSettings.jsx';
import { useOnline } from '../hooks/useOnline.js';
import { useToast } from '../hooks/useToast.jsx';
import { ProgressBar } from '../components/ui.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/IconSpinner.jsx';
import {
  translateText,
  isTranslationConfigured,
  translationHostLabel,
  TARGET_LABELS,
} from '../translation/service.js';

const SOURCES = Object.entries(TARGET_LABELS); // même liste pour la langue cible

export default function Translate() {
  const { settings } = useSettings();
  const online = useOnline();
  const toast = useToast();
  const cfg = settings?.translation;

  const [source, setSource] = useState('');
  const [target, setTarget] = useState('en');
  const [result, setResult] = useState('');
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);

  const configured = isTranslationConfigured(cfg);
  const host = useMemo(() => translationHostLabel(cfg), [cfg]);

  const run = async () => {
    if (!source.trim()) return;
    setRunning(true);
    setError(null);
    setProgress(4);
    try {
      const out = await translateText(source, target, cfg, setProgress);
      setResult(out);
      setProgress(100);
    } catch (e) {
      setError(e.message || String(e));
      setProgress(0);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Traduction</h1>
        <p className="page-sub">Transposer une transcription dans une autre langue.</p>
      </div>

      {!configured ? (
        <div className="card stack tight">
          <div className="note">
            <Icon name="info" size={17} />
            Aucun service de traduction configuré : cette fonctionnalité est volontairement
            éteinte pour ne rien envoyer sans votre accord.
          </div>
          <p className="small muted">
            Indiquez dans les <Link to="/settings">Paramètres</Link> l'adresse d'un service
            compatible LibreTranslate (libre, auto-hébergeable). Le texte est alors transmis à
            <strong> {host || 'ce service'}</strong>, rien qu'ailleurs.
          </p>
          <Link to="/settings" className="btn primary">
            Configurer la traduction
          </Link>
          <p className="tiny">
            Version suivante : traduction 100% locale (Argos Translate en WebAssembly), sans réseau.
            Voir docs/ROADMAP.md.
          </p>
        </div>
      ) : (
        <>
          <div className="note">
            <Icon name="cloud" size={17} />
            Le service de traduction pointe vers <strong>{host}</strong>. Vos textes transiteront
            par ce serveur uniquement via ce bouton, jamais automatiquement.
          </div>

          <div className="card stack">
            <label className="field">
              <span className="field-label">Texte à traduire</span>
              <textarea
                className="textarea mono"
                rows={6}
                maxLength={50000}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Collez ici tout ou partie d'une transcription…"
              />
            </label>
            <div className="row between wrap">
              <label className="field" style={{ minWidth: 180 }}>
                <span className="field-label">Traduire vers</span>
                <select className="select" value={target} onChange={(e) => setTarget(e.target.value)}>
                  {SOURCES.map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn primary"
                onClick={run}
                disabled={running || !source.trim() || !online}
                style={{ alignSelf: 'flex-end' }}
              >
                {running ? <Spinner size={16} /> : <Icon name="translate" size={17} />}
                Traduire
              </button>
            </div>
            {running && <ProgressBar value={progress} />}
            {error && (
              <p className="help" style={{ color: 'var(--c-rec)' }}>
                {error} {!online && '(vous êtes hors ligne)'}
              </p>
            )}
          </div>

          {result && (
            <div className="card stack">
              <div className="row between">
                <h3>Résultat — {TARGET_LABELS[target]}</h3>
                <button
                  className="btn subtle"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(result);
                      toast.success('Traduction copiée.');
                    } catch {
                      toast.error('Copie refusée par le navigateur.');
                    }
                  }}
                >
                  <Icon name="fileText" size={15} />
                  Copier
                </button>
              </div>
              <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{result}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
