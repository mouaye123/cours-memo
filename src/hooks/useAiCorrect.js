/**
 * Correction IA d'un cours (API de texte compatible OpenAI).
 * Envoie uniquement le texte, lot par lot ; chaque lot corrigé est enregistré
 * immédiatement dans la fiche (les corrections déjà appliquées sont conservées
 * même si un lot suivant échoue).
 */
import { useCallback, useState } from 'react';
import { useSettings } from './useSettings.jsx';
import { applyAiCorrection } from '../database/courses.js';
import { correctTranscript, isAiConfigured } from '../services/aiCorrect.js';

export function useAiCorrect(onCourseUpdate) {
  const { settings } = useSettings();
  const [state, setState] = useState('idle'); // idle | running
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  const run = useCallback(
    async (course) => {
      setError(null);
      setProgress(0);
      const cfg = settings?.ai;
      if (!isAiConfigured(cfg)) {
        setError(
          'Correction IA non configurée. Renseignez le fournisseur, la clé et le consentement dans les Paramètres.',
        );
        return null;
      }
      const segments = course?.transcript?.segments || [];
      if (!segments.length) {
        setError("Aucun segment à corriger dans ce cours.");
        return null;
      }
      setState('running');
      try {
        let last = course;
        await correctTranscript({
          segments,
          cfg,
          subject: course.subject,
          language: course.language,
          onProgress: setProgress,
          onBatch: async (updates) => {
            const next = await applyAiCorrection(course.id, updates);
            if (next) {
              last = next;
              onCourseUpdate?.(next);
            }
          },
        });
        setProgress(100);
        return last;
      } catch (e) {
        setError(e?.message || String(e));
        return null;
      } finally {
        setState('idle');
      }
    },
    [settings?.ai, onCourseUpdate],
  );

  return { state, progress, error, run };
}
