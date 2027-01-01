/** Transcription en direct — vue de la session active. */
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { useSettings } from '../hooks/useSettings.jsx';
import { TranscriptList } from '../components/TranscriptList.jsx';
import { EmptyState, ProgressBar } from '../components/ui.jsx';
import { Icon } from '../components/Icon.jsx';
import { formatClock } from '../utils/format.js';
import { modelInfo } from '../utils/constants.js';
import { Spinner } from '../components/IconSpinner.jsx';

export default function LiveTranscript() {
  const rec = useRecorder();
  const { settings } = useSettings();
  const endRef = useRef(null);

  const idle = rec.phase === 'idle';
  const enginePending =
    rec.engine.status === 'starting' || rec.engine.status === 'warming' || rec.busy;

  useEffect(() => {
    if (rec.segments.length) endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [rec.segments.length]);

  if (idle) {
    return (
      <EmptyState
        icon="mic"
        title="Aucune session active"
        action={
          <Link to="/record" className="btn primary">
            <Icon name="mic" size={18} />
            Enregistrer un cours
          </Link>
        }
      >
        Démarrez une session : le texte s'écrira ici au fil du cours.
      </EmptyState>
    );
  }

  return (
    <div className="stack">
      <div className="row between wrap tight">
        <div>
          <h1 className="page-title">Transcription en direct</h1>
          <p className="page-sub">{rec.course?.title}</p>
        </div>
        <span className="chip" style={{ fontFamily: 'var(--mono)' }}>
          {formatClock(rec.clockMs)}
        </span>
      </div>

      {/* Bande d'état du moteur */}
      <div className="card compact">
        <div className="row between">
          <span className="row" style={{ gap: 8 }}>
            {enginePending ? <Spinner size={14} /> : <span className="status-dot ok" />}
            <span className="small" style={{ fontWeight: 600 }}>
              {rec.engine.status === 'ready'
                ? `Whisper local — ${modelInfo(settings?.transcription?.modelId || 'Xenova/whisper-base').label}`
                : engineLabelStatic(rec.engine, rec.audioOnly)}
            </span>
          </span>
          {rec.busy && <span className="tiny">écriture…</span>}
        </div>
        {rec.engine.status === 'starting' && typeof rec.engine.detail?.progress === 'number' && (
          <ProgressBar value={rec.engine.detail.progress} />
        )}
        {rec.uncapturedWarn && (
          <p className="help" style={{ color: 'var(--c-warn)', marginTop: 6 }}>
            Le modèle est lent : certaines portions silencieuses ont été omises.
          </p>
        )}
      </div>

      {/* Transcription */}
      <div className="card" style={{ padding: 8, maxHeight: '58vh', overflowY: 'auto' }}>
        <TranscriptList segments={rec.segments} pending={enginePending ? '…' : null} />
        <div ref={endRef} />
      </div>

      <Link to="/record" className="btn ghost block">
        <Icon name="mic" size={17} />
        Revenir aux contrôles d'enregistrement
      </Link>
    </div>
  );
}

function engineLabelStatic(engine, audioOnly) {
  if (audioOnly) return 'Audio seul (modèle indisponible pour le moment)';
  switch (engine.status) {
    case 'starting':
      return engine.detail?.file ? `Téléchargement du modèle : ${engine.detail.file}` : 'Chargement du modèle…';
    case 'warming':
      return 'Réchauffement du modèle…';
    case 'error':
      return typeof engine.detail === 'string' && engine.detail
        ? engine.detail
        : 'Modèle indisponible';
    default:
      return 'En attente du modèle…';
  }
}
