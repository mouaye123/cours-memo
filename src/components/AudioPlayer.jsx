/** Lecteur audio local (fichier depuis IndexedDB), avec recherche par timecode. */
import { useEffect, useRef, useState } from 'react';
import { getCourseAudio } from '../database/audio.js';
import { Spinner } from './IconSpinner.jsx';

export function AudioPlayer({ courseId, seekToMs = null }) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const audioRef = useRef(null);
  const pendingSeekRef = useRef(null);

  useEffect(() => {
    let objectUrl = null;
    let alive = true;
    setLoading(true);
    setError(null);
    getCourseAudio(courseId)
      .then((rec) => {
        if (!alive) return;
        if (!rec) {
          setError('missing');
          return;
        }
        objectUrl = URL.createObjectURL(rec.blob);
        setSrc({ url: objectUrl, mime: rec.mime, size: rec.size });
      })
      .catch(() => alive && setError('missing'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [courseId]);

  useEffect(() => {
    if (seekToMs == null) return;
    const a = audioRef.current;
    if (!a) {
      pendingSeekRef.current = seekToMs;
      return;
    }
    const ms = Math.max(0, seekToMs / 1000);
    if (a.readyState >= 1) {
      a.currentTime = ms;
      a.play().catch?.(() => {});
    } else {
      pendingSeekRef.current = seekToMs;
    }
  }, [seekToMs]);

  const onLoadedMetadata = (e) => {
    if (pendingSeekRef.current != null) {
      e.currentTarget.currentTime = Math.max(0, pendingSeekRef.current / 1000);
      pendingSeekRef.current = null;
    }
  };

  if (loading) {
    return (
      <div className="row" style={{ gap: 8, color: 'var(--text-2)', fontSize: 13 }}>
        <Spinner size={16} />
        Chargement de l'enregistrement…
      </div>
    );
  }
  if (error === 'missing') {
    return (
      <p className="note warn">
        <span aria-hidden>·</span>
        Aucun fichier audio finalisé pour ce cours (enregistrement interrompu ou audio retiré).
        Les segments restent lisibles ci-dessous.
      </p>
    );
  }
  if (!src) return null;
  return (
    <div className="player card compact">
      <audio
        ref={audioRef}
        controls
        preload="metadata"
        src={src.url}
        onLoadedMetadata={onLoadedMetadata}
        style={{ width: '100%' }}
      />
      <span className="tiny">
        Format : {src.mime || 'audio'} · {Math.round(src.size / 1000)} Ko
      </span>
    </div>
  );
}
