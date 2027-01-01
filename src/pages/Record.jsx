/** Page d'enregistrement : configuration → session (horloge, niveaux, transcription). */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { useSettings } from '../hooks/useSettings.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { SUBJECTS, modelInfo } from '../utils/constants.js';
import { checkLocalSupport } from '../transcription/recognizer.js';
import { Field, ProgressBar } from '../components/ui.jsx';
import { ConfirmModal } from '../components/Modal.jsx';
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

  // Théorie : le niveau oscille via levelRef de la session (rAF discret)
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

  /* ---------- Préparation ---------- */
  if (rec.phase === 'idle') {
    const problems = [];
    if (!support.current.getUserMedia) problems.push("l'accès au micro n'existe pas dans ce navigateur");
    if (!support.current.mediaRecorder) problems.push("l'enregistrement de fichiers audio (MediaRecorder) est absent — transcription live non persistée");
    const secure = support.current.secure;

    return (
      <div className="stack">
        <div>
          <h1 className="page-title">Nouvel enregistrement</h1>
          <p className="page-sub">Le micro, c'est tout ce dont vous avez besoin.</p>
        </div>

        {!secure && (
          <div className="note warn">
            <Icon name="alert" size={17} />
            Le micro exige une connexion sécurisée (https). En développement, utilisez localhost.
          </div>
        )}
        {problems.length > 0 && (
          <div className="note warn">
            <Icon name="alert" size={17} />
            Ce navigateur limite certaines fonctions : {problems.join(' ; ')}.
            <br />
            Chrome (ordinateur ou Android) offre l'expérience complète.
          </div>
        )}

        <div className="card stack">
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
          <div className="divider" />
          <div className="row wrap tight">
            <span className="chip accent">
              <Icon name="cog" size={13} /> {modelInfo(settings?.transcription?.modelId || 'Xenova/whisper-base').label}
            </span>
            <span className="chip">
              Whisper local · {modelInfo(settings?.transcription?.modelId).size}
            </span>
          </div>
          <p className="help">
            La transcription tourne sur votre appareil. Au premier lancement, le modèle se
            télécharge une fois ({modelInfo(settings?.transcription?.modelId).size}) puis reste
            disponible hors ligne.
          </p>
          <button className="btn primary block large" onClick={start} disabled={starting || !secure}>
            {starting ? <Spinner size={18} /> : <Icon name="mic" size={20} />}
            {starting ? 'Préparation du micro…' : 'Lancer l’enregistrement'}
          </button>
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
        </div>

        <p className="tiny" style={{ textAlign: 'center', padding: '4px 18px' }}>
          Rappel légal : n'enregistrez une personne qu'avec son accord, et ne diffusez jamais un
          enregistrement de cours sans autorisation.
        </p>
      </div>
    );
  }

  /* ---------- Session ---------- */
  if (rec.phase === 'preparing') {
    return (
      <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
        <h1 style={{ textAlign: 'center' }}>Préparation…</h1>
        <div className="card stack">
          <div className="step-line">
            <span className={`st-ic ${prepState(rec.prep.mic)}`}>{prepIcon(rec.prep.mic)}</span>
            Autorisation du micro
          </div>
          <div className="step-line">
            <span className={`st-ic ${prepState(rec.prep.model)}`}>{prepIcon(rec.prep.model)}</span>
            Base de données locale
          </div>
          <div className="step-line">
            <span className={`st-ic ${prepState(rec.prep.model)}`}>{prepIcon(rec.prep.model)}</span>
            Modèle de transcription {modelInfo(settings?.transcription?.modelId).label}
          </div>
          {engineDetailText(rec.engine) && (
            <ProgressBar value={Number(rec.engine.detail?.progress || 0)} />
          )}
        </div>
        <p className="help" style={{ textAlign: 'center' }}>
          L'enregistrement démarre dès que le micro est prêt — la transcription suit en direct.
        </p>
      </div>
    );
  }

  /* Recording / paused / finalizing */
  const isRec = rec.phase === 'recording';
  const isPaused = rec.phase === 'paused';
  const isFinal = rec.phase === 'finalizing';
  const engineBusy = rec.engine.status !== 'ready';
  const dl = rec.engine.detail && 'progress' in (rec.engine.detail || {}) ? rec.engine.detail.progress : null;

  return (
    <div className="stack">
      <div className="rec-stage">
        <span className={`rec-state ${isPaused ? 'paused' : ''}`}>
          <span className={`status-dot ${isPaused ? 'warn' : 'err'}`} />
          {isFinal ? 'FINALISATION' : isPaused ? 'EN PAUSE' : 'ENREGISTREMENT'}
        </span>
        <div className="rec-clock" aria-live="off">
          {formatClock(rec.clockMs)}
        </div>
        {isRec && (
          <div className="level-meter" aria-hidden="true">
            <div style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
        )}
        <div className="rec-hint">
          {rec.course?.title} · {rec.course?.subject}
        </div>

        <div className="rec-controls">
          <button
            className="rec-big side"
            onClick={() => (isPaused ? rec.resume() : rec.pause())}
            disabled={isFinal}
            aria-label={isPaused ? 'Reprendre l’enregistrement' : 'Mettre en pause'}
          >
            <Icon name={isPaused ? 'play' : 'pause'} />
          </button>

          <button
            className="rec-big stop"
            disabled={isFinal}
            onClick={async () => {
              const course = await rec.stop();
              if (course) {
                toast.success('Cours enregistré, transcription conservée.', { timeout: 3600 });
                navigate(`/course/${course.id}`);
              } else {
                toast.error('La finalisation a échoué — le cours reste consultable sans audio.');
                navigate('/courses');
              }
            }}
            aria-label="Terminer et enregistrer"
            title="Terminer et enregistrer"
          >
            {isFinal ? <Spinner size={22} /> : <Icon name="stop" />}
          </button>
        </div>

        <button className="btn subtle" onClick={() => setShowCancel(true)} disabled={isFinal}>
          Annuler la session
        </button>
      </div>

      {/* État du moteur */}
      <div className="card compact">
        <div className="row between">
          <div className="row" style={{ gap: 8 }}>
            {engineBusy ? <Spinner size={15} /> : <span className="status-dot ok" />}
            <span className="small" style={{ fontWeight: 600 }}>
              {engineLabel(rec.engine, rec.audioOnly)}
            </span>
          </div>
          {dl != null && <span className="tiny">{dl}%</span>}
        </div>
        {dl != null && <ProgressBar value={dl} />}
        {rec.engine.status === 'starting' && dl == null && (
          <p className="help" style={{ marginTop: 6 }}>
            Chargement du modèle — les premiers segments fusent dès qu'il est prêt.
          </p>
        )}
        {rec.uncapturedWarn && (
          <p className="help" style={{ color: 'var(--c-warn)' }}>
            Le modèle est lent : des portions de silence ont été ignorées pour éviter la saturation.
          </p>
        )}
        {rec.sessionError && (
          <p className="help" style={{ color: 'var(--c-warn)' }}>{rec.sessionError}</p>
        )}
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
        title="Annuler cette session ?"
        message="L'enregistrement en cours et sa transcription seront définitivement supprimés."
        confirmLabel="Tout annuler"
      />
    </div>
  );
}

function prepState(v) {
  if (v === 'ok') return 'ok';
  if (typeof v === 'string' && v.startsWith('error')) return 'err';
  return 'busy';
}
function prepIcon(v) {
  const s = prepState(v);
  return s === 'ok' ? '✓' : s === 'err' ? '×' : '';
}
function engineLabel(engine, audioOnly) {
  if (audioOnly) return 'Audio seul (modèle indisponible)';
  switch (engine.status) {
    case 'ready':
      return 'Transcription locale prête';
    case 'warming':
      return 'Réchauffement du modèle…';
    case 'starting':
      return engine.detail?.file ? `Téléchargement : ${engine.detail.file}` : 'Chargement du modèle…';
    case 'error':
      return engine.detail || 'Modèle indisponible';
    default:
      return 'Moteur local';
  }
}
function engineDetailText(engine) {
  return engine.status === 'starting' ? engine.detail?.progress ?? null : null;
}
