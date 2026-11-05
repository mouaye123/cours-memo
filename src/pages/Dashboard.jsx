/** Tableau de bord : état global, accès rapide, derniers cours, reprise après crash. */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { useSettings } from '../hooks/useSettings.jsx';
import { useOnline } from '../hooks/useOnline.js';
import { useAuth } from '../sync/auth.jsx';
import { useInstallTrigger } from '../hooks/useInstallPrompt.js';
import { listCourses } from '../database/courses.js';
import { getStorageReport } from '../services/storage.js';
import { CourseCard } from '../components/CourseCard.jsx';
import { EmptyState } from '../components/ui.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/IconSpinner.jsx';
import { formatBytes, formatDuration } from '../utils/format.js';
import { modelInfo } from '../utils/constants.js';

export default function Dashboard() {
  const rec = useRecorder();
  const { settings } = useSettings();
  const online = useOnline();
  const auth = useAuth();
  const { canInstall, isStandalone, promptInstall } = useInstallTrigger();
  const navigate = useNavigate();

  const [recent, setRecent] = useState(null);
  const [report, setReport] = useState(null);
  const [busyFinalize, setBusyFinalize] = useState(false);

  const load = async () => {
    try {
      const [courses, storage] = await Promise.all([listCourses(), getStorageReport()]);
      setRecent(courses.slice(0, 4));
      setReport(storage);
    } catch (e) {
      console.error(e);
      setRecent([]);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (rec.phase === 'idle') {
      // retour de session : on rafraîchit les compteurs
      const t = setTimeout(load, 1200);
      return () => clearTimeout(t);
    }
  }, [rec.phase]);

  const active = rec.phase !== 'idle';

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Bonjour 👋</h1>
        <p className="page-sub">Concentrez-vous sur le cours — l'écriture se charge du reste.</p>
      </div>

      {/* Session en cours ? */}
      {active && (
        <div className="card" style={{ borderColor: 'var(--c-rec)' }}>
          <div className="row between">
            <div>
              <h2>Session en cours</h2>
              <p className="small muted" style={{ marginTop: 2 }}>
                {rec.course?.title} · {formatDuration(rec.clockMs)} ·{' '}
                {rec.phase === 'paused' ? 'en pause' : rec.phase === 'finalizing' ? 'finalisation…' : 'enregistrement'}
              </p>
            </div>
            <button className="btn primary" onClick={() => navigate('/record')}>
              Reprendre
            </button>
          </div>
        </div>
      )}

      {/* Interruption récupérable */}
      {rec.interrupted && !active && (
        <div className="card" style={{ borderColor: 'var(--c-warn)' }}>
          <h2>Enregistrement interrompu</h2>
          <p className="small muted" style={{ margin: '4px 0 12px' }}>
            La session « {rec.interrupted.title} » s'est arrêtée brutalement. Les segments audio
            capturés sont conservés : vous pouvez les reconstituer.
          </p>
          <div className="row wrap">
            <button
              className="btn primary"
              disabled={busyFinalize}
              onClick={async () => {
                setBusyFinalize(true);
                const course = await rec.finalizeInterrupted(rec.interrupted);
                setBusyFinalize(false);
                if (course) {
                  await load();
                  navigate(`/course/${course.id}`);
                } else {
                  await load();
                }
              }}
            >
              {busyFinalize ? <Spinner size={16} /> : <Icon name="check" size={16} />}
              Reconstituer le cours
            </button>
            <button
              className="btn ghost"
              disabled={busyFinalize}
              onClick={async () => {
                if (!window.confirm('Abandonner définitivement cet enregistrement inachevé ?')) return;
                await rec.discardInterrupted(rec.interrupted);
                await load();
              }}
            >
              Abandonner
            </button>
          </div>
        </div>
      )}

      {/* Démarrage */}
      {!active && (
        <button
          className="btn rec-start primary"
          onClick={() => navigate('/record')}
          style={{ width: '100%' }}
        >
          <Icon name="mic" size={22} />
          Enregistrer un cours
        </button>
      )}

      {/* Statistiques */}
      <div className="stat-grid">
        <div className="stat">
          <span className="stat-label">
            <Icon name="book" size={15} />
            Cours
          </span>
          <span className="stat-value">{report ? report.courseCount : '…'}</span>
          <span className="stat-hint">enregistrés ici</span>
        </div>
        <div className="stat">
          <span className="stat-label">
            <Icon name="db" size={15} />
            Stockage
          </span>
          <span className="stat-value">{report ? formatBytes(report.audioBytes) : '…'}</span>
          <span className="stat-hint">audio conservé</span>
        </div>
        <div className="stat">
          <span className="stat-label">
            <Icon name={online ? 'wifi' : 'wifiOff'} size={15} />
            Connexion
          </span>
          <span className="stat-value">{online ? 'En ligne' : 'Hors ligne'}</span>
          <span className="stat-hint">état réseau du navigateur</span>
        </div>
        <div className="stat">
          <span className="stat-label">
            <Icon name="cog" size={15} />
            Modèle
          </span>
          <span className="stat-value" style={{ fontSize: 16 }}>
            {modelInfo(settings?.transcription?.modelId || 'Xenova/whisper-tiny').label}
          </span>
          <span className="stat-hint">Whisper local (WASM)</span>
        </div>
      </div>

      {/* Synchronisation / compte */}
      <div className="card flat">
        <div className="row between">
          <div className="row" style={{ gap: 10 }}>
            <span className={`status-dot ${auth.status === 'signed-in' ? 'ok' : 'off'}`} />
            <div>
              <div className="small" style={{ fontWeight: 650 }}>
                {auth.status === 'signed-in'
                  ? 'Compte connecté'
                  : auth.configured
                    ? 'Compte configuré'
                    : 'Mode local uniquement'}
              </div>
              <div className="tiny">
                {auth.status === 'signed-in'
                  ? 'Synchronisation des cours : bientôt disponible (aucun envoi automatique).'
                  : 'Vos cours restent sur cet appareil. Un compte est facultatif.'}
              </div>
            </div>
          </div>
          {!auth.configured && (
            <Link to="/account" className="btn ghost">
              Créer un compte
            </Link>
          )}
        </div>
      </div>

      {/* Installation PWA */}
      {canInstall && (
        <div className="card flat">
          <div className="row between">
            <div className="row" style={{ gap: 10 }}>
              <Icon name="phone" size={20} />
              <div>
                <div className="small" style={{ fontWeight: 650 }}>Installer l'application</div>
                <div className="tiny">Accès direct, même hors ligne.</div>
              </div>
            </div>
            <button
              className="btn primary"
              onClick={async () => {
                const outcome = await promptInstall();
                if (outcome === 'accepted') return;
              }}
            >
              Installer
            </button>
          </div>
        </div>
      )}
      {!isStandalone && !canInstall && (
        <p className="note" style={{ fontSize: 12.5 }}>
          <Icon name="info" size={16} />
          Astuce : dans Chrome Android, ouvrez le menu → « Installer l'application » pour garder
          CoursMemo sur votre écran d'accueil (fonctionne hors ligne ensuite).
        </p>
      )}

      {/* Derniers cours */}
      <div>
        <div className="row between">
          <h2 style={{ margin: '18px 0 10px' }}>Derniers cours</h2>
          <Link to="/courses" className="btn subtle" style={{ minHeight: 34 }}>
            Tout voir <Icon name="chevronRight" size={15} />
          </Link>
        </div>
        {recent === null ? (
          <div className="row" style={{ gap: 8, padding: '12px 2px', color: 'var(--text-2)' }}>
            <Spinner size={15} /> Chargement…
          </div>
        ) : recent.length === 0 ? (
          <EmptyState icon="book" title="Aucun cours pour l'instant">
            Votre premier enregistrement apparaîtra ici.
          </EmptyState>
        ) : (
          <div className="stack tight">
            {recent.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
