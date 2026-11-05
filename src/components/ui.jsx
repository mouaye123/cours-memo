/** Petits blocs réutilisables : champ, sélecteur, interrupteur, état vide, barre de progression. */
import { Icon } from './Icon.jsx';

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      {label && <span className="field-label">{label}</span>}
      {children}
      {hint && <span className="help">{hint}</span>}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className={`switch ${disabled ? 'muted' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="track" />
      {label && <span className="switch-label">{label}</span>}
    </label>
  );
}

export function EmptyState({ icon = 'info', title, children, action }) {
  return (
    <div className="empty-state">
      <div className="ico">
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      {children && <p className="small muted">{children}</p>}
      {action}
    </div>
  );
}

export function ProgressBar({ value, className = '' }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className={`meter ${className}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <div style={{ width: `${v}%` }} />
    </div>
  );
}

/** Badge d'état de connexion réseau. */
export function OnlineChip({ online }) {
  return (
    <span className="chip">
      <Icon name={online ? 'wifi' : 'wifiOff'} size={14} />
      {online ? 'En ligne' : 'Hors ligne'}
    </span>
  );
}
