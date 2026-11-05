/** Spinners — petit élément visuel réutilisé partout. */
export function Spinner({ size = 18, className = '' }) {
  return <span className={`spinner ${className}`} style={{ width: size, height: size }} />;
}
