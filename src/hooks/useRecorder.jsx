/**
 * Session d'enregistrement — provider global : la session survit aux
 * changements de page (le micro coupe si l'onglet se ferme, sinon tout
 * continue ; ce qui est capturé est déjà en base).
 *
 * Machine à états :
 *   idle → preparing (micro, base, modèle) → recording ⇄ paused → finalizing → idle
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { RecorderController } from '../audio/recorder.js';
import { AudioSegmenter, trimSilenceEdges } from '../audio/segmenter.js';
import { RecognizerClient } from '../transcription/recognizer.js';
import { addAudioChunk, listAudioChunks, mergeChunkBlobs, finalizeCourseAudio, deleteCourseAudio } from '../database/audio.js';
import {
  createCourse,
  getCourse,
  updateCourse,
  saveTranscriptSegment,
  listInterruptedCourses,
  deleteCourseCascade,
} from '../database/courses.js';
import { useSettings } from './useSettings.jsx';
import { setRecordingActive } from '../pwa/swUpdate.js';
import { SEGMENTER, micErrorToMessage, recorderErrorToMessage } from '../utils/constants.js';
import { isJunkWhisperText } from '../utils/text.js';
import { uuid } from '../utils/id.js';

const RecorderContext = createContext(null);

export function RecorderProvider({ children }) {
  const { settings } = useSettings();

  const [phase, setPhase] = useState('idle');
  const [prep, setPrep] = useState({ mic: 'idle', model: 'idle' }); // idle|busy|ok|error(+message)
  const [sessionError, setSessionError] = useState(null);
  const [course, setCourse] = useState(null);
  const [segments, setSegments] = useState([]);
  const [clockMs, setClockMs] = useState(0);
  const [uncapturedWarn, setUncapturedWarn] = useState(false); // segments perdus (moteur lent)
  const [engine, setEngine] = useState({ status: 'idle', detail: null });
  const [interrupted, setInterrupted] = useState(null);
  const [audioOnly, setAudioOnly] = useState(false); // moteur indisponible : audio seul

  // Indique au gestionnaire de mise à jour PWA qu'un enregistrement est actif :
  // un nouveau service worker ne doit PAS recharger la page dans ce cas.
  useEffect(() => {
    setRecordingActive(phase !== 'idle');
    return () => setRecordingActive(false);
  }, [phase]);

  const ctlRef = useRef(null);
  const recRef = useRef(null);
  const segRef = useRef(null);
  const queueRef = useRef([]);
  const courseRef = useRef(null);
  const seqRef = useRef(0);
  const busyRef = useRef(0);
  const processingRef = useRef(false);
  const timerRef = useRef(null);
  const clockTimerRef = useRef(null);
  const levelRef = useRef(0);
  const unsubRef = useRef(null);

  /* ---------- Divers ---------- */

  const refreshInterrupted = useCallback(async () => {
    try {
      const list = await listInterruptedCourses();
      setInterrupted(list[0] || null);
    } catch {
      setInterrupted(null);
    }
  }, []);

  useEffect(() => {
    refreshInterrupted();
  }, [refreshInterrupted]);

  const persistSegment = useCallback(async (segment) => {
    setSegments((prev) => [...prev, segment]);
    try {
      await saveTranscriptSegment(courseRef.current.id, segment);
    } catch (e) {
      console.error('Écriture du segment impossible', e);
    }
  }, []);

  /** Traite la file de fenêtres dès que le moteur est prêt. */
  const drainQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      while (queueRef.current.length > 0) {
        const rec = recRef.current;
        const win = queueRef.current[0];
        if (!rec || !rec.ready) {
          // Modèle encore en cours de préparation (téléchargement/chargement) :
          // on garde les fenêtres en attente, avec un plafond mémoire (~4 min).
          // Au-delà, les plus anciennes sont abandonnées pour la transcription
          // en direct — l'audio complet reste disponible pour une retranscription.
          const total = queueRef.current.reduce((n, w) => n + w.pcm.length, 0);
          if (total > 16000 * 240) {
            queueRef.current.shift();
            setUncapturedWarn(true);
          }
          return;
        }
        busyRef.current += 1;
        let trimmed;
        try {
          trimmed = trimSilenceEdges(win.pcm, 16000);
          if (trimmed.data.length < 16000 * 0.4) {
            // Fenêtre essentiellement silencieuse : rien à transcrire.
            queueRef.current.shift();
            continue;
          }
          const res = await rec.transcribe(trimmed.data, {
            startMs: win.startMs,
            endMs: win.endMs,
          });
          const text = res.text || '';
          if (!isJunkWhisperText(text)) {
            await persistSegment({
              id: uuid(),
              startMs: Math.max(0, Math.round(win.startMs + (trimmed.offsetMs || 0))),
              endMs: Math.round(win.endMs),
              text,
            });
          }
        } finally {
          busyRef.current -= 1;
        }
        queueRef.current.shift();
      }
    } catch (e) {
      console.error('Erreur de transcription de fenêtre', e);
      queueRef.current.shift(); // ne bloque pas la session sur un segment maudit
    } finally {
      processingRef.current = false;
    }
  }, [persistSegment]);

  /** Enfile puis traite les fenêtres quand le moteur est prêt. */
  const enqueueWindow = useCallback(
    (win) => {
      queueRef.current.push(win);
      drainQueue();
    },
    [drainQueue],
  );

  /* ---------- Session ---------- */

  const start = useCallback(
    async ({ title, subject } = {}) => {
      if (phase !== 'idle') return { ok: false };
      setSessionError(null);
      setUncapturedWarn(false);
      setPrep({ mic: 'busy', model: 'idle' });
      setPhase('preparing');
      const cfg = settings;

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
      } catch (err) {
        setPrep({ mic: err.name === 'NotAllowedError' ? 'rejected' : 'error', model: 'idle' });
        setSessionError(micErrorToMessage(err));
        setPhase('idle');
        return { ok: false, error: micErrorToMessage(err) };
      }
      setPrep({ mic: 'ok', model: 'busy' });

      const courseLanguage = cfg.transcription.language;
      let courseRec;
      try {
        courseRec = await createCourse({
          title: title || `Cours du ${new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}`,
          subject: subject || cfg.defaultSubject || 'Général',
          language: courseLanguage,
          engineMode: 'local',
          status: 'recording',
        });
      } catch (e) {
        setSessionError(`Base de données indisponible : ${e.message}`);
        setPhase('idle');
        return { ok: false, error: 'La base de données locale est indisponible.' };
      }

      courseRef.current = courseRec;
      setCourse(courseRec);
      segRef.current = new AudioSegmenter(SEGMENTER);
      queueRef.current = [];
      seqRef.current = 0;
      busyRef.current = 0;
      setSegments([]);
      setClockMs(0);

      const ctl = new RecorderController(stream);
      ctlRef.current = ctl;
      ctl.onSamples = (pcm) => segRef.current.push(pcm);
      ctl.onChunk = ({ blob }) => {
        addAudioChunk(courseRef.current.id, seqRef.current++, blob, ctl.capturedMs).catch((e) =>
          console.error("Impossible d'archiver le segment audio", e),
        );
      };
      ctl.onError = (err) => {
        console.error('Recorder error', err);
        setSessionError(recorderErrorToMessage(err));
      };
      ctl.onLevel = (v) => {
        levelRef.current = v;
      };

      // Moteur de transcription (préparé en arrière-plan, voir plus bas)
      const rec = new RecognizerClient();
      recRef.current = rec;
      const applyStatus = () => {
        setEngine({ status: rec.status, detail: rec.statusDetail });
        // Un crash moteur en cours de session bascule l'UI en mode « audio seul »
        // (l'audio continue d'être sauvegardé ; la retranscription pourra être
        // relancée depuis la fiche). Un rétablissement (nouvelle tentative ayant
        // réussi) repasse l'indicateur au vert.
        if (rec.status === 'error') setAudioOnly(true);
        else if (rec.status === 'ready') setAudioOnly(false);
      };
      const unsub = rec.onStatus(applyStatus);
      unsubRef.current = unsub;
      applyStatus();

      // IMPORTANT : on démarre la capture audio AVANT de charger le modèle.
      // Le téléchargement/chargement de Whisper peut prendre plusieurs minutes
      // (surtout au premier lancement) : l'audio est capturé et sauvegardé
      // immédiatement, la transcription rattrape ensuite son retard.
      try {
        await ctl.start();
      } catch (err) {
        setSessionError(recorderErrorToMessage(err));
        unsubRef.current?.();
        unsubRef.current = null;
        recRef.current = null;
        rec.close().catch(() => {});
        // Nettoyage de la session à moitié créée
        await ctl.stop().catch(() => {});
        await deleteCourseCascade(courseRec.id).catch(() => {});
        courseRef.current = null;
        setCourse(null);
        setSegments([]);
        clearIntervalIf(timerRef);
        clearIntervalIf(clockTimerRef);
        setPrep({ mic: 'idle', model: 'idle' });
        setPhase('idle');
        return { ok: false, error: recorderErrorToMessage(err) };
      }

      // Sampling périodique : extraction des fenêtres de transcription
      clearIntervalIf(timerRef);
      timerRef.current = setInterval(() => {
        if (ctlRef.current?.state !== 'recording') return;
        const seg = segRef.current;
        let win = seg.extract();
        while (win) {
          enqueueWindow(win);
          win = seg.extract();
        }
      }, 1100);

      // Horloge = temps réellement capturé (hors pauses), pas le temps transcrit.
      clearIntervalIf(clockTimerRef);
      clockTimerRef.current = setInterval(() => {
        const ctl2 = ctlRef.current;
        if (ctl2) setClockMs(ctl2.capturedMs);
      }, 500);
      setClockMs(ctl.capturedMs);

      // La session passe immédiatement en mode "enregistrement".
      setPhase('recording');

      // Préparation du modèle en arrière-plan : n'empêche jamais l'audio d'être sauvé.
      rec
        .init({
          modelId: cfg.transcription.modelId,
          language: cfg.transcription.language,
        })
        .then(() => {
          if (recRef.current !== rec) return;
          setPrep((p) => ({ ...p, model: rec.ready ? 'ok' : 'idle' }));
          drainQueue(); // traite les fenêtres accumulées pendant le chargement
        })
        .catch((e) => {
          if (recRef.current !== rec) return;
          console.error('Init modèle impossible', e);
          setAudioOnly(true);
          setPrep((p) => ({ ...p, model: `error:${e.message}` }));
          const reason = e?.message ? ` Détail : ${String(e.message).slice(0, 240)}` : '';
          setSessionError(
            `Modèle de transcription indisponible sur cet appareil.${reason} ` +
              "L'enregistrement audio continue : vous pourrez relancer la transcription plus tard depuis la fiche du cours.",
          );
        });

      return { ok: true, course: courseRec };
    },
    [phase, settings, enqueueWindow, drainQueue],
  );

  const pause = useCallback(() => {
    if (ctlRef.current?.state === 'recording') {
      ctlRef.current.pause();
      // On vide ce qui reste comme fenêtre en suspens (marque de pause)
      const seg = segRef.current;
      const win = seg.flush();
      if (win) enqueueWindow(win);
      setPhase('paused');
    }
  }, [enqueueWindow]);

  const resume = useCallback(() => {
    if (ctlRef.current?.state === 'paused') {
      ctlRef.current.resume();
      setPhase('recording');
    }
  }, []);

  const stop = useCallback(async () => {
    if (!courseRef.current) return null;
    setPhase('finalizing');
    clearIntervalIf(timerRef);
    clearIntervalIf(clockTimerRef);

    // 1) vide le tampon PCM
    const win = segRef.current.flush();
    if (win) enqueueWindow(win);

    // 2) stop le micro/gravure
    const finalChunks = await ctlRef.current.stop().catch(() => []);
    for (const blob of finalChunks || []) {
      try {
        await addAudioChunk(courseRef.current.id, seqRef.current++, blob, segRef.current.consumedMs);
      } catch {
        /* on tente quand même de finaliser */
      }
    }

    // 3) attends les transcriptions en vol (30 s max)
    try {
      await recRef.current?.drain(30000);
    } catch { /* détaillé au niveau appelant */ }
    processingRef.current = false;

    // 4) fusion + fichier final
    let dur = Math.round(segRef.current.consumedMs);
    try {
      const records = await listAudioChunks(courseRef.current.id);
      if (records.length > 0) {
        const blob = mergeChunkBlobs(records);
        await finalizeCourseAudio(courseRef.current.id, blob, dur);
      }
      dur = records.reduce((max, r) => Math.max(max, r.capturedMs || 0), dur);
    } catch (e) {
      console.error('Fusion audio impossible', e);
    }

    // 5) fiche finale
    const unfinished = courseRef.current;
    const course = await updateCourse(unfinished.id, {
      status: 'ready',
      durationMs: dur,
    }).catch(() => null);

    // 6) démontage
    try {
      await recRef.current?.close();
    } catch { /* no-op */ }
    unsubRef.current?.();
    unsubRef.current = null;
    ctlRef.current = null;
    recRef.current = null;
    segRef.current.clear();
    segRef.current = null;
    queueRef.current = [];
    courseRef.current = null;
    levelRef.current = 0;
    setCourse(null);
    setSegments([]);
    setClockMs(0);
    setEngine({ status: 'idle', detail: null });
    setPrep({ mic: 'idle', model: 'idle' });
    setAudioOnly(false);
    setPhase('idle');
    refreshInterrupted();
    return course || (await getCourse(unfinished.id));
  }, [enqueueWindow, refreshInterrupted]);

  const cancel = useCallback(async () => {
    if (!courseRef.current) return;
    clearIntervalIf(timerRef);
    clearIntervalIf(clockTimerRef);
    try {
      await ctlRef.current?.stop();
    } catch { /* no-op */ }
    try {
      await recRef.current?.close();
    } catch { /* no-op */ }
    await deleteCourseCascade(courseRef.current.id).catch(() => {});
    deleteCourseAudio(courseRef.current.id).catch(() => {});
    unsubRef.current?.();
    unsubRef.current = null;
    ctlRef.current = null;
    recRef.current = null;
    segRef.current?.clear();
    segRef.current = null;
    queueRef.current = [];
    courseRef.current = null;
    levelRef.current = 0;
    setCourse(null);
    setSegments([]);
    setClockMs(0);
    setEngine({ status: 'idle', detail: null });
    setPrep({ mic: 'idle', model: 'idle' });
    setAudioOnly(false);
    setPhase('idle');
  }, []);

  /* ---------- Reprise après crash ---------- */

  const finalizeInterrupted = useCallback(
    async (interruptedCourse) => {
      try {
        const records = await listAudioChunks(interruptedCourse.id);
        if (!records.length) {
          await deleteCourseCascade(interruptedCourse.id);
          setInterrupted(null);
          return null;
        }
        const blob = mergeChunkBlobs(records);
        const dur = records.reduce((max, r) => Math.max(max, r.capturedMs || 0), 0);
        await finalizeCourseAudio(interruptedCourse.id, blob, dur);
        const course = await updateCourse(interruptedCourse.id, {
          status: 'ready',
          durationMs: dur,
        });
        setInterrupted(null);
        return course;
      } catch (e) {
        console.error('Finalisation impossible', e);
        return null;
      }
    },
    [],
  );

  const discardInterrupted = useCallback(async (interruptedCourse) => {
    try {
      await deleteCourseCascade(interruptedCourse.id);
    } finally {
      setInterrupted(null);
    }
  }, []);

  useEffect(() => () => {
    // nettoyage si démontage (HMR/dev)
    clearIntervalIf(timerRef);
    clearIntervalIf(clockTimerRef);
    recRef.current?.close?.();
    const ctl = ctlRef.current;
    ctl?.dispose?.();
    ctl?._cleanup?.();
  }, []);

  const value = useMemo(
    () => ({
      phase,
      prep,
      sessionError,
      course,
      segments,
      clockMs,
      engine,
      audioOnly,
      uncapturedWarn,
      interrupted,
      levelRef,
      start,
      pause,
      resume,
      stop,
      cancel,
      finalizeInterrupted,
      discardInterrupted,
      refreshInterrupted,
      get busy() {
        return busyRef.current > 0;
      },
    }),
    [phase, prep, sessionError, course, segments, clockMs, engine, audioOnly, uncapturedWarn, interrupted, start, pause, resume, stop, cancel, finalizeInterrupted, discardInterrupted, refreshInterrupted],
  );

  return <RecorderContext.Provider value={value}>{children}</RecorderContext.Provider>;
}

export function useRecorder() {
  const ctx = useContext(RecorderContext);
  if (!ctx) throw new Error('useRecorder doit être utilisé dans RecorderProvider');
  return ctx;
}

function clearIntervalIf(ref) {
  if (ref.current) {
    clearInterval(ref.current);
    ref.current = null;
  }
}
