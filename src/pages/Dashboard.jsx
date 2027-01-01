/** Accueil : héros d'action, reprise de session, statistiques et derniers cours. */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { useSettings } from '../hooks/useSettings.jsx';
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
      const t = setTimeout(load, 800);
      return () => clearTimeout(t);
    }
  }, [rec.phase]);

  const active = rec.phase !== 'idle';
  const model = modelInfo(settings?.transcription?.modelId);

  return (
    <div className="stack page-home">
      {/* Héros */}
      <section className="hero">
        <div className="hero-copy">
          <span className="hero-eyebrow">
            <Icon name="sparkles" size={14} />
            Votre carnet de cours intelligent
          </span>
          <h1>Écoutez le cours.<br />On écrit pour vous.</h1>
          <p>
            Enregistrez votre professeur, obtenez une transcription claire, corrigez-la et
            exportez-la en PDF — directement sur votre téléphone.
          </p>
          <div className="hero-actions">
            <Link to={active ? '/record' : '/record'} className="btn hero-primary">
              <Icon name="mic" size={19} />
              {active ? 'Revenir à la session' : 'Enregistrer un cours'}
            </Link>
            <Link to="/courses" className="btn hero-ghost">
              <Icon name="book" size={18} />
              Mes cours
            </Link>
          </div>
          <span className="hero-note">
            <Icon name="lock" size={13} /> Vos enregistrements restent privés, sur cet appareil.
          </span>
        </div>
        <div className="hero-orbs" aria-hidden="true">
          <span className="orb orb-a" />
          <span className="orb orb-b" />
          <span className="orb orb-c" />
        </div>
      </section>

      {/* Session en cours ? */}
      {active && (
        <div className="card session-card">
          <div className="row between wrap">
            <div className="row">
              <span className="icon-tile rec">
                <Icon name="mic" size={20} />
              </span>
              <div>
                <h2>Session en cours</h2>
                <p className="small muted">
                  {rec.course?.title} · {formatDuration(rec.clockMs)} ·{' '}
                  {rec.phase === 'paused'
                    ? 'en pause'
                    : rec.phase === 'finalizing'
                      ? 'finalisation…'
                      : 'enregistrement'}
                </p>
              </div>
            </div>
            <button className="btn primary" onClick={() => navigate('/record')}>
              Reprendre
            </button>
          </div>
        </div>
      )}

      {/* Interruption récupérable */}
      {rec.interrupted && !active && (
        <div className="card warn-card">
          <div className="row">
            <span className="icon-tile warn">
              <Icon name="warn" size={20} />
            </span>
            <div>
              <h2>Enregistrement interrompu</h2>
              <p className="small muted">
                La session « {rec.interrupted.title} » s'est arrêtée brutalement. Les segments
                audio capturés sont conservés : vous pouvez la reconstituer.
              </p>
            </div>
          </div>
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

      {/* Statistiques */}
      <div className="quick-grid">
        <div className="stat">
          <span className="stat-icon purple"><Icon name="book" size={18} /></span>
          <div>
            <span className="stat-value">{report ? report.courseCount : '…'}</span>
            <span className="stat-label">cours enregistrés</span>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon teal"><Icon name="db" size={18} /></span>
          <div>
            <span className="stat-value">{report ? formatBytes(report.audioBytes) : '…'}</span>
            <span className="stat-label">d'audio conservé</span>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon amber"><Icon name="cog" size={18} /></span>
          <div>
            <span className="stat-value stat-value-sm">{model.label}</span>
            <span className="stat-label">transcription locale</span>
          </div>
        </div>
      </div>

      {/* Installation PWA */}
      {canInstall && (
        <div className="card install-card">
          <div className="row">
            <span className="icon-tile"><Icon name="phone" size={20} /></span>
            <div className="grow">
              <div className="small strong">Installer CoursMemo sur votre téléphone</div>
              <div className="tiny">Accès depuis l'écran d'accueil, utilisable même hors ligne.</div>
            </div>
            <button
              className="btn primary"
              onClick={async () => {
                await promptInstall();
              }}
            >
              Installer
            </button>
          </div>
        </div>
      )}
      {!isStandalone && !canInstall && (
        <p className="note subtle-note">
          <Icon name="info" size={16} />
          Astuce : dans Chrome Android, menu → « Installer l'application » pour garder CoursMemo
          sur votre écran d'accueil.
        </p>
      )}

      {/* Derniers cours */}
      <section>
        <div className="section-head">
          <h2>Derniers cours</h2>
          <Link to="/courses" className="btn subtle small-btn">
            Tout voir <Icon name="chevronRight" size={15} />
          </Link>
        </div>
        {recent === null ? (
          <div className="loading-row">
            <Spinner size={15} /> Chargement…
          </div>
        ) : recent.length === 0 ? (
          <EmptyState
            icon="book"
            title="Aucun cours pour l'instant"
            action={
              <Link to="/record" className="btn primary">
                <Icon name="mic" size={17} /> Commencer un enregistrement
              </Link>
            }
          >
            Votre premier cours transcrit apparaîtra ici.
          </EmptyState>
        ) : (
          <div className="course-list">
            {recent.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
