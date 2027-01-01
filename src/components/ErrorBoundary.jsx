/**
 * Filet de sécurité React : la moindre erreur de rendu affiche un écran
 * explicite (avec détail copiable) au lieu de démonter toute l'application
 * (« tout disparaît »). Les cours restent dans IndexedDB.
 */
import { Component } from 'react';
import { Icon } from './Icon.jsx';

const CRASH_KEY = 'coursmemo:last-crash';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, copied: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    try {
      localStorage.setItem(
        CRASH_KEY,
        JSON.stringify({
          message: String(error?.message || error),
          stack: String(error?.stack || ''),
          componentStack: info?.componentStack || '',
          at: new Date().toISOString(),
        }),
      );
    } catch {
      /* stockage indisponible : on ignore */
    }
    // Conservé pour la console / les outils de diagnostic.
    console.error('CoursMemo — erreur d’interface :', error, info);
  }

  copyDetails = async () => {
    const { error } = this.state;
    const details = [
      `Date : ${new Date().toLocaleString('fr-FR')}`,
      `URL : ${window.location.href}`,
      `Navigateur : ${navigator.userAgent}`,
      '',
      String(error?.stack || error),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(details);
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2500);
    } catch {
      /* presse-papiers refusé : l'utilisateur peut sélectionner le texte */
    }
  };

  render() {
    const { error, copied } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="crash-screen">
        <div className="crash-card">
          <span className="crash-icon">
            <Icon name="alert" size={30} />
          </span>
          <h1>L’application a rencontré un problème</h1>
          <p className="small muted">
            Vos cours et enregistrements sont conservés sur cet appareil.
            Rechargez la page pour retrouver l’application. Si le problème
            revient, copiez le détail ci-dessous et communiquez-le au support.
          </p>
          <pre className="crash-detail">{String(error?.stack || error)}</pre>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary" onClick={() => window.location.reload()}>
              <Icon name="check" size={17} /> Recharger l’application
            </button>
            <button className="btn ghost" onClick={this.copyDetails}>
              {copied ? 'Détail copié ✓' : 'Copier le détail'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
