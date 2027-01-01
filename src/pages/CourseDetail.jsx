/** Fiche cours : lecture audio, édition titre/matière/transcription, export PDF, retranscription, suppression. */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  getCourse,
  updateCourse,
  replaceSegment,
  deleteSegment,
  deleteCourseCascade,
} from '../database/courses.js';
import { exportCoursePdf } from '../services/pdf.js';
import { AudioPlayer } from '../components/AudioPlayer.jsx';
import { TranscriptList } from '../components/TranscriptList.jsx';
import { EmptyState, ProgressBar } from '../components/ui.jsx';
import { Modal } from '../components/Modal.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/IconSpinner.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { useRetranscribe } from '../hooks/useRetranscribe.js';
import { useAiCorrect } from '../hooks/useAiCorrect.js';
import { useOnline } from '../hooks/useOnline.js';
import { useSettings } from '../hooks/useSettings.jsx';
import { SUBJECTS, languageLabel, modelInfo } from '../utils/constants.js';
import { formatDate, formatDuration } from '../utils/format.js';
import { remoteHostLabel, isRemoteConfigured } from '../transcription/remoteEngine.js';
import { aiHostLabel, isAiConfigured } from '../services/aiCorrect.js';

export default function CourseDetail() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const online = useOnline();
  const { settings } = useSettings();
  const rec = useRecorder();
  const retro = useRetranscribe();

  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [titleDraft, setTitleDraft] = useState('');
  const [seekMs, setSeekMs] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRemote, setConfirmRemote] = useState(false);
  const [confirmAi, setConfirmAi] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [savingTitle, setSavingTitle] = useState(false);
  const ai = useAiCorrect(setCourse);

  const refresh = useCallback(async () => {
    try {
      const c = await getCourse(courseId);
      setCourse(c);
      if (c) setTitleDraft(c.title);
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (loading) {
    return (
      <div className="row" style={{ gap: 8, color: 'var(--text-2)', padding: 20 }}>
        <Spinner size={16} /> Chargement du cours…
      </div>
    );
  }
  if (!course) {
    return (
      <EmptyState
        icon="book"
        title="Cours introuvable"
        action={
          <button className="btn primary" onClick={() => navigate('/courses')}>
            Retour à la bibliothèque
          </button>
        }
      >
        Il a peut-être été supprimé.
      </EmptyState>
    );
  }

  const segments = course.transcript?.segments || [];
  const aiConfigured = isAiConfigured(settings?.ai);
  const aiNeedsSetup = !settings?.ai?.url || !settings?.ai?.key || !settings?.ai?.model;
  const aiDisabledReason = !online
    ? 'Connectez-vous à Internet pour utiliser la correction IA.'
    : !aiConfigured
      ? 'Activez la correction IA (clé + consentement) dans les Paramètres.'
      : null;

  /** Applique une écriture de fiche, met à jour l'état, retourne la fiche. */
  const patchLocal = async (makePatch) => {
    const next = await makePatch();
    if (next) setCourse(next);
    return next;
  };

  return (
    <div className="stack">
      {/* Titre + matière */}
      <div className="stack tight">
        <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
          <input
            className="input"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            aria-label="Titre du cours"
            style={{ fontSize: 17, fontWeight: 700 }}
            maxLength={90}
          />
          <button
            className="btn primary icon-only"
            aria-label="Enregistrer le titre"
            title="Enregistrer le titre"
            disabled={titleDraft.trim() === course.title || savingTitle}
            onClick={async () => {
              setSavingTitle(true);
              await patchLocal(() => updateCourse(course.id, { title: titleDraft.trim() }));
              setSavingTitle(false);
              toast.success('Titre modifié.');
            }}
          >
            {savingTitle ? <Spinner size={16} /> : <Icon name="check" size={17} />}
          </button>
        </div>
        <div className="row wrap tight">
          <select
            className="select"
            style={{ maxWidth: 230 }}
            value={course.subject}
            onChange={(e) => patchLocal(() => updateCourse(course.id, { subject: e.target.value }))}
            aria-label="Matière"
          >
            {Array.from(new Set([course.subject, ...SUBJECTS])).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <span className="chip">{languageLabel(course.language)}</span>
          {course.status === 'recording' && (
            <span className="badge warn">Enregistrement non finalisé</span>
          )}
        </div>
        <p className="tiny">
          {formatDate(course.createdAt)}
          {course.transcript?.engine === 'remote' && ' · transcrit via un service distant'}
          {course.transcript?.engine === 'local' && ' · transcrit localement (Whisper WASM)'}
        </p>
      </div>

      {/* Audio */}
      <AudioPlayer courseId={course.id} seekToMs={seekMs} />

      {/* Actions */}
      <div className="row wrap tight">
        <button
          className="btn primary"
          disabled={segments.length === 0}
          onClick={() => {
            try {
              exportCoursePdf(course);
              toast.success('PDF généré — regardez vos téléchargements.');
            } catch (e) {
              console.error(e);
              toast.error(`Export impossible : ${e.message}`);
            }
          }}
        >
          <Icon name="download" size={17} />
          Exporter en PDF
        </button>
        <button className="btn ghost" onClick={() => setConfirmDelete(true)}>
          <Icon name="trash" size={16} />
          Supprimer
        </button>
      </div>

      {/* Transcription */}
      <div>
        <div className="row between wrap tight" style={{ marginBottom: 8 }}>
          <h2>Transcription</h2>
          <div className="row wrap tight">
            <span className="chip">
              <Icon name="fileText" size={13} />
              {segments.length} segment{segments.length > 1 ? 's' : ''}
            </span>
            {segments.length > 0 && ai.state !== 'running' && (
              <button
                className="btn ghost"
                disabled={Boolean(aiDisabledReason) || retro.state === 'running'}
                onClick={() => setConfirmAi(true)}
                title={aiDisabledReason || 'Corriger et nettoyer la transcription avec un modèle de texte.'}
              >
                <Icon name="sparkles" size={16} />
                Corriger avec l’IA
              </button>
            )}
          </div>
        </div>

        {segments.length > 0 && aiNeedsSetup && (
          <p className="help" style={{ marginBottom: 8 }}>
            <Icon
              name="sparkles"
              size={13}
              style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }}
            />
            Correction IA facultative (gratuite avec Groq, Gemini…) :{' '}
            <Link to="/settings">configurer dans les Paramètres</Link>.
          </p>
        )}
        {segments.length > 0 && !aiNeedsSetup && !aiConfigured && (
          <p className="help" style={{ marginBottom: 8 }}>
            <Icon
              name="sparkles"
              size={13}
              style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }}
            />
            Correction IA configurée : activez le consentement dans{' '}
            <Link to="/settings">les Paramètres</Link> pour l’utiliser.
          </p>
        )}

        {ai.state === 'running' && (
          <div className="card compact stack tight" style={{ marginBottom: 10 }}>
            <div className="row" style={{ gap: 8 }}>
              <Spinner size={15} />
              <span className="small">
                Correction IA en cours… {ai.progress} % (chaque lot corrigé est enregistré)
              </span>
            </div>
            <ProgressBar value={ai.progress} />
          </div>
        )}
        {ai.error && ai.state === 'idle' && !confirmAi && (
          <p className="help" style={{ color: 'var(--c-rec)', marginBottom: 8 }}>
            {ai.error}
          </p>
        )}

        {retro.state === 'running' || retro.error ? (
          <div className="card compact stack tight" style={{ marginBottom: 10 }}>
            {retro.state === 'running' ? (
              <>
                <div className="row" style={{ gap: 8 }}>
                  <Spinner size={15} />
                  <span className="small">Transcription différée en cours…</span>
                </div>
                <ProgressBar value={retro.progress} />
              </>
            ) : (
              <p className="help" style={{ color: 'var(--c-rec)' }}>
                {retro.error}
              </p>
            )}
          </div>
        ) : null}

        {segments.length === 0 && retro.state !== 'running' && (
          <TranscribeEmpty
            course={course}
            online={online}
            settings={settings}
            retro={retro}
            rec={rec}
            onResult={setCourse}
            onRemoteAsk={() => setConfirmRemote(true)}
          />
        )}

        {segments.length > 0 && (
          <div className="card" style={{ padding: 8 }}>
            <TranscriptList
              segments={segments}
              editable
              onSeek={(ms) => setSeekMs(ms)}
              onSaveSegment={(id, text) => patchLocal(() => replaceSegment(course.id, id, text))}
              onDeleteSegment={(id) => patchLocal(() => deleteSegment(course.id, id))}
            />
          </div>
        )}
        {segments.length > 0 && (
          <p className="help" style={{ padding: '6px 2px' }}>
            Utilisez « Corriger » pour ajuster un segment — vos retouches restent sur l'appareil.
          </p>
        )}
      </div>

      <Modal
        open={confirmRemote}
        onClose={() => setConfirmRemote(false)}
        title="Transcription via un service distant"
        actions={
          <>
            <button className="btn ghost" onClick={() => setConfirmRemote(false)} disabled={retro.state === 'running'}>
              Annuler
            </button>
            <button
              className="btn primary"
              disabled={retro.state === 'running'}
              onClick={async () => {
                const next = await retro.runRemote(course);
                if (next) {
                  setConfirmRemote(false);
                }
              }}
            >
              {retro.state === 'running' ? <Spinner size={16} /> : <Icon name="cloud" size={17} />}
              Envoyer au service
            </button>
          </>
        }
      >
        <p className="small muted">
          Le fichier audio de ce cours ({formatDuration(course.durationMs)}) sera envoyé à{' '}
          <strong>{remoteHostLabel(settings?.remote)}</strong> pour transcription. Il n'est pas
          hébergé après usage par cette application, mais le prestataire peut en conserver une copie
          selon sa réglementation.
        </p>
        {retro.error && (
          <p className="help" style={{ color: 'var(--c-rec)' }}>
            {retro.error}
          </p>
        )}
      </Modal>

      <Modal
        open={confirmAi}
        onClose={() => {
          if (ai.state !== 'running') setConfirmAi(false);
        }}
        title="Corriger la transcription avec l’IA"
        actions={
          <>
            <button
              className="btn ghost"
              onClick={() => setConfirmAi(false)}
              disabled={ai.state === 'running'}
            >
              Annuler
            </button>
            <button
              className="btn primary"
              disabled={ai.state === 'running'}
              onClick={async () => {
                const next = await ai.run(course);
                if (next) {
                  setConfirmAi(false);
                  toast.success('Transcription corrigée par l’IA.');
                }
              }}
            >
              {ai.state === 'running' ? (
                <Spinner size={16} />
              ) : (
                <Icon name="sparkles" size={17} />
              )}
              {ai.state === 'running' ? 'Correction…' : 'Envoyer le texte'}
            </button>
          </>
        }
      >
        <p className="small muted">
          Le texte de ce cours ({segments.length} segment{segments.length > 1 ? 's' : ''}) sera
          envoyé à <strong>{aiHostLabel(settings?.ai)}</strong>
          {settings?.ai?.model ? ` (${settings.ai.model})` : ''} pour corriger l’orthographe, les
          homophones et les termes mal reconnus, et retirer les bavardages hors sujet. L’audio
          n’est jamais envoyé. Les corrections sont enregistrées lot par lot.
        </p>
        {ai.state === 'running' && <ProgressBar value={ai.progress} />}
        {ai.error && (
          <p className="help" style={{ color: 'var(--c-rec)' }}>
            {ai.error}
            {ai.progress > 0 ? ' Les lots déjà corrigés ont été conservés.' : ''}
          </p>
        )}
      </Modal>

      <ConfirmModalWrapper
        open={confirmDelete}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setDeleting(true);
          try {
            await deleteCourseCascade(course.id);
            toast.info('Cours supprimé définitivement.');
            navigate('/courses');
          } catch (e) {
            toast.error(`Suppression impossible : ${e.message}`);
            setDeleting(false);
          }
        }}
        busy={deleting}
        title="Supprimer ce cours ?"
        message={`« ${course.title} » sera supprimé avec son audio et sa transcription. Action irréversible — aucune copie n'existe ailleurs.`}
        confirmLabel="Supprimer définitivement"
      />
    </div>
  );
}

/** Les confirmations utilisent la modale standard du projet. */
import { ConfirmModal } from '../components/Modal.jsx';
function ConfirmModalWrapper(props) {
  return <ConfirmModal {...props} />;
}

function TranscribeEmpty({ course, online, settings, retro, rec, onResult, onRemoteAsk }) {
  if (course.status === 'recording') {
    return (
      <div className="note warn">
        <Icon name="warn" size={16} />
        Cet enregistrement n'a jamais été terminé correctement. Reconstituez-le depuis l'accueil,
        puis proposez une transcription.
      </div>
    );
  }
  const localPossible = rec.phase === 'idle';
  return (
    <div className="card stack tight">
      <p className="small muted">Aucune transcription enregistrée. Vous pouvez la générer :</p>
      <button
        className="btn primary block"
        disabled={!localPossible || retro.state === 'running'}
        onClick={async () => {
          const next = await retro.runLocal(course);
          if (next) onResult(next);
        }}
      >
        {retro.state === 'running' ? <Spinner size={16} /> : <Icon name="cog" size={17} />}
        Transcrire localement ({modelInfo(settings?.transcription?.modelId).label})
      </button>
      <button
        className="btn ghost block"
        disabled={!online || !isRemoteConfigured(settings?.remote)}
        onClick={onRemoteAsk}
        title={
          !online
            ? 'Connectez-vous à Internet pour utiliser un service distant.'
            : !isRemoteConfigured(settings?.remote)
              ? 'Configurez d’abord le service distant dans Paramètres.'
              : 'Envoie le fichier audio au service configuré.'
        }
      >
        <Icon name="cloud" size={17} />
        Transcrire via le service distant
      </button>
      <p className="tiny">
        <Icon name="info" size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> La
        transcription locale analyse l'audio par tranches de 60 s, sans réseau.
      </p>
    </div>
  );
}
