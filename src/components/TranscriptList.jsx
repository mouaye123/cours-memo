/**
 * Liste de segments de transcription avec édition en place.
 * `editable` : chaque segment peut être corrigé (sauvegarde persistée).
 */
import { useState } from 'react';
import { formatTimecode } from '../utils/format.js';
import { tidyTranscriptText } from '../utils/text.js';
import { Icon } from './Icon.jsx';

export function TranscriptList({
  segments,
  editable = false,
  onSeek,
  onSaveSegment,
  onDeleteSegment,
  pending = null,
}) {
  return (
    <div className="transcript">
      {segments.length === 0 && !pending && (
        <p className="tiny" style={{ padding: '10px 4px' }}>
          Aucun texte pour l'instant — la transcription s'affiche dès que le modèle entend la parole.
        </p>
      )}
      {segments.map((seg) => (
        <SegmentRow
          key={seg.id}
          seg={seg}
          editable={editable}
          onSeek={onSeek}
          onSave={onSaveSegment}
          onDelete={onDeleteSegment}
        />
      ))}
      {pending && (
        <div className="seg pending">
          <span className="t">…</span>
          <div className="x">
            <div className="txt">{pending}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function SegmentRow({ seg, editable, onSeek, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);

  const startEdit = () => {
    setDraft(seg.text);
    setEditing(true);
  };
  const commit = () => {
    const next = tidyTranscriptText(draft);
    if (next !== seg.text) onSave?.(seg.id, next);
    setEditing(false);
  };

  return (
    <div className="seg">
      <span className="t">
        {onSeek ? (
          <button onClick={() => onSeek(seg.startMs)} title="Aller à ce moment">
            {formatTimecode(seg.startMs)}
          </button>
        ) : (
          formatTimecode(seg.startMs)
        )}
      </span>
      <div className="x">
        {editing ? (
          <>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commit();
                if (e.key === 'Escape') setEditing(false);
              }}
              autoFocus
            />
            <div className="seg-actions">
              <button className="btn primary" onClick={commit}>
                <Icon name="check" size={16} />
                Enregistrer
              </button>
              <button className="btn ghost" onClick={() => setEditing(false)}>
                Annuler
              </button>
            </div>
            <span className="help">Ctrl+Entrée pour valider · Échap pour annuler</span>
          </>
        ) : (
          <>
            <div className="txt">{seg.text}</div>
            {editable && (
              <div className="seg-actions">
                <button className="btn subtle" onClick={startEdit}>
                  <Icon name="edit" size={15} />
                  Corriger
                </button>
                {onDelete && (
                  <button
                    className="btn subtle"
                    onClick={() => onDelete(seg.id)}
                    title="Supprimer ce segment"
                    aria-label={`Supprimer le segment de ${formatTimecode(seg.startMs)}`}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
