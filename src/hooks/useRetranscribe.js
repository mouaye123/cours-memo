/**
 * Transcription différée d'un cours déjà enregistré.
 * - 'local'  : fichier audio décodé puis fenêtré (60 s) pour le moteur WASM
 * - 'remote' : fichier envoyé à l'API configurée (consentement déjà requis)
 * Réutilise le stockage : les segments de la fiche sont remplacés.
 */
import { useCallback, useState } from 'react';
import { useRecorder } from './useRecorder.jsx';
import { useSettings } from './useSettings.jsx';
import { getCourseAudio } from '../database/audio.js';
import { updateCourse } from '../database/courses.js';
import { decodeAudioTo16k } from '../audio/decode.js';
import { AudioSegmenter, trimSilenceEdges } from '../audio/segmenter.js';
import { RecognizerClient } from '../transcription/recognizer.js';
import { transcribeAudioRemotely, isRemoteConfigured } from '../transcription/remoteEngine.js';
import { isJunkWhisperText } from '../utils/text.js';
import { uuid } from '../utils/id.js';
import { MAX_RETRO_TX_DURATION_MS, SEGMENTER } from '../utils/constants.js';

export function useRetranscribe() {
  const { settings } = useSettings();
  const rec = useRecorder();
  const [state, setState] = useState('idle'); // idle | running
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  const runLocal = useCallback(
    async (course) => {
      setError(null);
      setProgress(0);
      setState('running');
      let client = null;
      try {
        if (rec.phase !== 'idle') throw new Error("Une session d'enregistrement est déjà active.");
        const audio = await getCourseAudio(course.id);
        if (!audio) throw new Error('Aucun audio finalisé : rien à transcrire.');
        if ((audio.durationMs || 0) > MAX_RETRO_TX_DURATION_MS) {
          throw new Error(
            'Cours trop long pour la transcription locale du téléphone — essayez le moteur distant (ou découpez l’enregistrement).',
          );
        }
        const pcm = await decodeAudioTo16k(audio.blob);
        client = new RecognizerClient();
        await client.init({
          modelId: settings.transcription.modelId,
          language: course.language || settings.transcription.language,
        });

        // Même découpage que la transcription en direct : fenêtres de 15 à 28 s
        // coupées sur un vrai silence. Un appel > 30 s serait tronqué par Whisper.
        const segmenter = new AudioSegmenter(SEGMENTER);
        segmenter.push(pcm);
        const windows = [];
        let win;
        while ((win = segmenter.extract())) windows.push(win);
        const tail = segmenter.flush();
        if (tail) windows.push(tail);

        const totalSamples = pcm.length;
        const segs = [];
        let doneSamples = 0;
        for (const w of windows) {
          setProgress(Math.round((doneSamples / totalSamples) * 92));
          doneSamples += w.pcm.length;
          const windowData = trimSilenceEdges(w.pcm, 16000);
          if (windowData.data.length < 16000 * 0.35) continue;
          const res = await client.transcribe(windowData.data, {
            startMs: w.startMs,
            endMs: w.endMs,
          });
          const text = res.text || '';
          if (!isJunkWhisperText(text)) {
            segs.push({
              id: uuid(),
              startMs: Math.max(0, Math.round(w.startMs + (windowData.offsetMs || 0))),
              endMs: Math.round(w.endMs),
              text,
            });
          }
        }
        await client.close();
        client = null;
        if (!segs.length) throw new Error("Rien d'audible n’a été détecté dans cet enregistrement.");
        setProgress(100);
        return await updateCourse(course.id, {
          transcript: { segments: segs, engine: 'local' },
          engineMode: 'local',
        });
      } catch (e) {
        setError(e.message || String(e));
        return null;
      } finally {
        if (client) await client.close().catch(() => {});
        setState('idle');
      }
    },
    [settings.transcription.modelId, settings.transcription.language, rec.phase],
  );

  const runRemote = useCallback(
    async (course) => {
      setError(null);
      setProgress(15);
      setState('running');
      try {
        if (rec.phase !== 'idle') throw new Error("Une session d'enregistrement est déjà active.");
        const cfg = settings.remote;
        if (!isRemoteConfigured(cfg)) {
          throw new Error('Configurez le service distant (et son consentement) dans Paramètres.');
        }
        const audio = await getCourseAudio(course.id);
        if (!audio) throw new Error('Aucun audio finalisé : rien à transcrire.');
        setProgress(35);
        const result = await transcribeAudioRemotely(audio.blob, cfg, course.language || 'auto');
        setProgress(90);
        const normalized =
          result.segments && result.segments.length
            ? result.segments.map((s) => ({
                id: uuid(),
                startMs: s.startMs,
                endMs: s.endMs,
                text: s.text,
              }))
            : [{ id: uuid(), startMs: 0, endMs: audio.durationMs || 0, text: result.text }];
        setProgress(100);
        return await updateCourse(course.id, {
          transcript: { segments: normalized, engine: 'remote' },
          engineMode: 'remote',
        });
      } catch (e) {
        setError(e.message || String(e));
        return null;
      } finally {
        setState('idle');
      }
    },
    [settings.remote, rec.phase],
  );

  return { state, progress, error, runLocal, runRemote };
}
