/** Modales accessibles (portal, Échap, clic hors boîte). */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export function Modal({ open, onClose, title, children, actions, wide = false }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const first = ref.current?.querySelector('input, button, select, textarea');
    first?.focus?.();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="presentation"
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Boîte de dialogue'}
        ref={ref}
        style={wide ? { width: 'min(94vw, 560px)' } : undefined}
      >
        {title && <h2>{title}</h2>}
        {children}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Confirmation standard (suppression/purge). */
export function ConfirmModal({ open, onCancel, onConfirm, title, message, confirmLabel = 'Confirmer', danger = true, busy = false }) {
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onCancel}
      title={title}
      actions={
        <>
          <button className="btn ghost" onClick={onCancel} disabled={busy}>
            Annuler
          </button>
          <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onConfirm} disabled={busy}>
            {busy ? 'Traitement…' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="muted small">{message}</p>
    </Modal>
  );
}
