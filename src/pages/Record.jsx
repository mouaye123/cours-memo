/** Page d'enregistrement : configuration → session (horloge, niveaux, transcription en direct). */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { useSettings } from '../hooks/useSettings.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { SUBJECTS, modelInfo } from '../utils/constants.js';
import { checkLocalSupport } from '../transcription/recognizer.js';
import { Field, ProgressBar } from '../components/ui.jsx';
import { ConfirmModal } from '../components/Modal.jsx';
import { TranscriptList } from '../components/TranscriptList.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/IconSpinner.jsx';
import { formatClock } from '../utils/format.js';

export default function Record() {
  const rec = useRecorder();
  const { settings } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();
  const [subject, setSubject] = useState(settings?.defaultSubject || 'Général');
  const [title, setTitle] = useState('');
  const [starting, setStarting] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [level, setLevel] = useState(0);
  const support = useRef(checkLocalSupport());

  // Niveau micro (rAF discret)
  useEffect(() => {
    if (rec.phase !== 'recording') return;
    let raf;
    const tick = () => {
      setLevel(rec.levelRef.current || 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rec.phase, rec.levelRef]);

  const start = async () => {
    setStarting(true);
    const res = await rec.start({ subject, title: title.trim() || undefined });
    setStarting(false);
    if (!res.ok && res.error) toast.error(res.error);
  };

  const finish = async () => {
    const course = await rec.stop();
    if (course) {
      toast.success('Cours enregistré — transcription conservée.', { timeout: 3600 });
      navigate(`/course/${course.id}`);
    } else {
      toast.error("La finalisation a échoué — le cours reste dans Mes cours.");
      navigate('/courses');
    }
  };

  /* ---------- Préparation (permission micro + démarrage capture) ---------- */
  if (rec.phase === 'idle') {
    const problems = [];
    if (!support.current.getUserMedia) problems.push("l'accès au micro n'existe pas dans ce navigateur");
    if (!support.current.mediaRecorder) problems.push("l'enregistrement audio (MediaRecorder) est absent");
    const model = modelInfo(settings?.transcription?.modelId);
    return (
      <div className="stack page-record">
        <div>
          <h1 className="page-title">Nouveau cours</h1>
          <p className="page-sub">Donnez-lui un nom, puis appuyez sur le bouton pour enregistrer.</p>
        </div>

        {!support.current.secure && (
          <div className="note warn">
            <Icon name="alert" size={17} />
            Le micro exige une connexion sécurisée (https). En développement, utilisez localhost.
          </div>
        )}
        {problems.length > 0 && (
          <div className="note warn">
            <Icon name="alert" size={17} />
            Ce navigateur limite certaines fonctions : {problems.join(' ; ')}. Chrome (ordinateur ou
            Android) offre l'expérience complète.
          </div>
        )}

        <div className="card setup-card stack">
          <Field label="Matière">
            <select className="select" value={subject} onChange={(e) => setSubject(e.target.value)}>
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Titre du cours (facultatif)" hint="Sinon il sera nommé d'après la date.">
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. : Chapitre 4 — Les fonctions dérivées"
              maxLength={80}
            />
          </Field>

          <button
            className="btn primary block xl start-btn"
            onClick={start}
            disabled={starting || !support.current.secure}
          >
            {starting ? <Spinner size={20} /> : <Icon name="mic" size={22} />}
            {starting ? 'Démarrage…' : 'Lancer l’enregistrement'}
          </button>

          <div className="setup-model">
            <span className="chip accent">
              <Icon name="sparkles" size={13} /> {model.label}
            </span>
            <span className="tiny">
              Transcription locale · {model.size} (téléchargés une seule fois)
            </span>
          </div>
          <p className="help center">
            L'enregistrement démarre immédiatement. La transcription arrive au fil de l'eau,
            après le chargement du modèle si c'est le premier lancement.
          </p>
        </div>

        <div className="tips-card">
          <h2 className="tips-title">Pour une bonne transcription</h2>
          <ul className="tips-list">
            <li>
              <span className="tip-ico"><Icon name="mic" size={16} /></span>
              <span>Placez le téléphone <strong>près du professeur</strong>, pas au fond de la salle.</span>
            </li>
            <li>
              <span className="tip-ico"><Icon name="db" size={16} /></span>
              <span>L'audio est sauvegardé <strong>toutes les 2 secondes</strong> : même en cas d'arrêt
              brutal, rien n'est perdu.</span>
            </li>
            <li>
              <span className="tip-ico"><Icon name="clock" size={16} /></span>
              <span>Comptez <strong>15 à 30 secondes</strong> avant le premier bout de texte.</span>
            </li>
          </ul>
        </div>

        {rec.sessionError && (
          <div className="note warn">
            <Icon name="alert" size={16} />
            <div>
              {rec.sessionError}
              {(rec.prep.mic === 'rejected' || rec.prep.mic === 'error') && (
                <div className="tiny" style={{ marginTop: 4 }}>
                  Astuce : cliquez sur l'icône micro dans la barre d'adresse pour autoriser ce
                  site, puis relancez.
                </div>
              )}
            </div>
          </div>
        )}
        {rec.interrupted && (
          <p className="note warn">
            <Icon name="warn" size={16} />
            Un enregistrement interrompu attend d'être reconstitué — voir l'accueil.
          </p>
        )}

        <p className="tiny center legal-note">
          Rappel légal : n'enregistrez une personne qu'avec son accord, et ne diffusez jamais un
          enregistrement de cours sans autorisation.
        </p>
      </div>
    );
  }

  /* ---------- Préparation courte (micro) ---------- */
  if (rec.phase === 'preparing') {
    return (
      <div className="stack page-record">
        <div className="card preparing-card">
          <span className="prep-pulse"><Icon name="mic" size={28} /></span>
          <h1>Préparation du micro…</h1>
          <p className="page-sub">
            Autorisez l'accès au microphone si votre navigateur le demande. L'enregistrement
            commence tout de suite après.
          </p>
        </div>
      </div>
    );
  }

  /* ---------- Enregistrement / pause / finalisation ---------- */
  const isRec = rec.phase === 'recording';
  const isPaused = rec.phase === 'paused';
  const isFinal = rec.phase === 'finalizing';
  const engineBusy = rec.engine.status !== 'ready' && !rec.audioOnly;
  // detail est soit un objet de progression {file, progress}, soit un message
  // d'erreur (chaîne) : ne jamais utiliser `in` sur une chaîne (crash React).
  const engineDetail = rec.engine.detail;
  const dl =
    engineDetail && typeof engineDetail === 'object' && 'progress' in engineDetail
      ? engineDetail.progress
      : null;
  const model = modelInfo(settings?.transcription?.modelId);

  return (
    <div className="stack page-record">
      <div className={`stage-card ${isPaused ? 'paused' : ''}`}>
        <span className={`rec-state ${isPaused ? 'paused' : ''}`}>
          <span className={`rec-dot ${isPaused ? 'paused' : ''}`} />
          {isFinal ? 'FINALISATION' : isPaused ? 'EN PAUSE' : 'ENREGISTREMENT'}
        </span>

        <div className="rec-clock" aria-live="off">
          {formatClock(rec.clockMs)}
        </div>

        <div className="rec-meta">
          <span className="rec-course-title">{rec.course?.title}</span>
          <span className="tiny">{rec.course?.subject}</span>
        </div>

        {isRec && (
          <div className="level-meter" aria-hidden="true">
            <div style={{ width: `${Math.max(3, Math.round(level * 100))}%` }} />
          </div>
        )}

        <div className="rec-controls">
          <div className="rec-control">
            <button
              className="rec-big side"
              onClick={() => (isPaused ? rec.resume() : rec.pause())}
              disabled={isFinal}
              aria-label={isPaused ? 'Reprendre l’enregistrement' : 'Mettre en pause'}
            >
              <Icon name={isPaused ? 'play' : 'pause'} size={22} />
            </button>
            <span className="rec-control-label">{isPaused ? 'Reprendre' : 'Pause'}</span>
          </div>

          <div className="rec-control">
            <button
              className="rec-big stop"
              disabled={isFinal}
              onClick={finish}
              aria-label="Terminer et enregistrer"
            >
              {isFinal ? <Spinner size={24} /> : <Icon name="stop" size={26} />}
            </button>
            <span className="rec-control-label">{isFinal ? 'Sauvegarde…' : 'Terminer'}</span>
          </div>
        </div>

        <p className="rec-hint">
          <Icon name="lock" size={13} /> L'audio est sauvegardé au fur et à mesure sur cet appareil.
        </p>

        <button
          className="btn subtle small-btn"
          onClick={() => setShowCancel(true)}
          disabled={isFinal}
        >
          Annuler la session
        </button>
      </div>

      {/* État du moteur */}
      <div className="engine-bar">
        <div className="row grow" style={{ minWidth: 0 }}>
          {engineBusy ? <Spinner size={15} /> : <span className={`status-dot ${rec.audioOnly ? 'err' : 'ok'}`} />}
          <span className="small strong ellipsis">{engineLabel(rec.engine, rec.audioOnly, model.label)}</span>
        </div>
        {dl != null && <span className="tiny">{dl}%</span>}
      </div>
      {dl != null && <ProgressBar value={dl} />}
      {rec.uncapturedWarn && (
        <p className="note warn">
          <Icon name="warn" size={16} />
          Le modèle a mis longtemps à se préparer : le début de la transcription en direct a été
          sauté. L'audio complet est conservé — vous pourrez relancer la transcription depuis la
          fiche du cours.
        </p>
      )}
      {rec.sessionError && (
        <p className="note warn">
          <Icon name="alert" size={16} />
          {rec.sessionError}
        </p>
      )}

      {/* Transcription en direct */}
      <div className="card transcript-card">
        <div className="row between" style={{ marginBottom: 10 }}>
          <div>
            <h2>Transcription en direct</h2>
            <p className="tiny">Elle s'écrit ici pendant que le professeur parle.</p>
          </div>
          <span className="chip">
            <Icon name="sparkles" size={13} /> {rec.segments.length}
          </span>
        </div>
        <div className="live-transcript-scroll">
          {isRec && rec.segments.length === 0 ? (
            <div className="live-empty">
              <span className="live-empty-icon"><Icon name="mic" size={22} /></span>
              <p className="small muted">
                {engineBusy
                  ? 'Le modèle se prépare. Votre audio est déjà enregistré, le texte va suivre…'
                  : 'Écoute en cours… le premier passage apparaît après quelques secondes de parole.'}
              </p>
            </div>
          ) : (
            <TranscriptList
              segments={rec.segments}
              pending={engineBusy || rec.busy ? '…' : null}
            />
          )}
        </div>
      </div>

      <ConfirmModal
        open={showCancel}
        onCancel={() => setShowCancel(false)}
        onConfirm={async () => {
          setShowCancel(false);
          await rec.cancel();
          toast.info('Session annulée — rien n’a été conservé.');
          navigate('/');
        }}
        title="Annuler cet enregistrement ?"
        message="L'audio et la transcription en cours seront définitivement supprimés."
        confirmLabel="Tout annuler"
      />
    </div>
  );
}

function engineLabel(engine, audioOnly, modelLabel) {
  if (audioOnly) return 'Audio seul — modèle indisponible';
  switch (engine.status) {
    case 'ready':
      return `Transcription prête · ${modelLabel}`;
    case 'warming':
      return 'Préparation du modèle…';
    case 'starting':
      return engine.detail?.file ? `Téléchargement du modèle : ${engine.detail.file}` : 'Chargement du modèle…';
    case 'error':
      // detail est normalement un message texte ; on ignore un éventuel objet.
      return typeof engine.detail === 'string' && engine.detail
        ? engine.detail
        : 'Modèle indisponible';
    default:
      return 'Moteur local';
  }
}
