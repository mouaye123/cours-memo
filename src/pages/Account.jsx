/**
 * Compte — inscription/connexion Supabase si configuré, sinon guide honnête.
 * Le mode invité reste 100% fonctionnel sans compte.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../sync/auth.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { EmptyState } from '../components/ui.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/IconSpinner.jsx';

export default function Account() {
  const auth = useAuth();
  const toast = useToast();
  const rec = useRecorder();

  const [mode, setMode] = useState('login'); // login | signup
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);

  if (auth.status === 'loading') {
    return (
      <div className="row" style={{ gap: 8, color: 'var(--text-2)', padding: 20 }}>
        <Spinner size={16} /> Vérification de la session…
      </div>
    );
  }

  if (!auth.configured) {
    return (
      <div className="stack">
        <h1 className="page-title">Compte</h1>
        <EmptyState icon="user" title="Mode local — approuvé">
          Vous utilisez CoursMemo sans compte, avec la totalité des fonctions essentielles.
        </EmptyState>
        <div className="card stack tight">
          <h2>Activer les comptes (facultatif)</h2>
          <p className="small muted">
            Les comptes + synchronisation demandent un projet Supabase à vous :
          </p>
          <ol className="small muted" style={{ paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>Créez un projet sur supabase.com.</li>
            <li>
              Dans Paramètres → Compte &amp; synchronisation, collez l'<strong>URL</strong> du
              projet et la clé <strong>anon</strong> (publique, protégée par RLS).
            </li>
            <li>
              Activez l'authentification par mot de passe (Authentication → Sign In) selon
              docs/CONFIGURATION.md.
            </li>
          </ol>
          <Link to="/settings" className="btn primary" style={{ alignSelf: 'flex-start' }}>
            Configurer Supabase
          </Link>
        </div>
        <p className="tiny">
          Vos cours ne quittent votre appareil qu'avec la fonctionnalité de synchronisation
          (version suivante), activée explicitement par vos soins.
        </p>
      </div>
    );
  }

  if (auth.status === 'signed-in') {
    return (
      <div className="stack">
        <h1 className="page-title">Compte</h1>
        <div className="card stack">
          <div className="row" style={{ gap: 10 }}>
            <span className="status-dot ok" />
            <div>
              <div style={{ fontWeight: 700 }}>{auth.user?.email}</div>
              <div className="tiny">Session active sur cet appareil.</div>
            </div>
          </div>
          <hr className="divider" />
          <p className="small muted">
            La <strong>synchronisation des cours entre appareils</strong> arrive dans la version
            suivante (docs/ROADMAP.md). Aucun de vos cours n'a été envoyé : tout est resté local.
          </p>
          <button
            className="btn ghost"
            disabled={rec.phase !== 'idle'}
            onClick={async () => {
              try {
                await auth.signOut();
                toast.info('Déconnecté — retour au mode local.');
              } catch (e) {
                toast.error(e.message);
              }
            }}
            style={{ alignSelf: 'flex-start' }}
          >
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  if (auth.status === 'confirm-email') {
    return (
      <div className="stack">
        <h1 className="page-title">Confirmation requise</h1>
        <div className="card stack">
          <div className="note">
            <Icon name="info" size={17} />
            Consultez votre boîte e-mail : confirmez l'adresse, puis connectez-vous.
          </div>
          <button className="btn ghost" onClick={() => setMode('login')}>
            Retour à la connexion
          </button>
        </div>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      if (mode === 'signup') {
        await auth.signUp(email.trim(), password);
        toast.success('Compte créé — vérifiez vos e-mails si la confirmation est demandée.');
        setMode('login');
      } else {
        await auth.signIn(email.trim(), password);
        toast.success('Connecté.');
      }
    } catch (err) {
      setFormError(friendlyAuthError(err, mode));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Compte</h1>
        <p className="page-sub">Facultatif : vos cours fonctionnent aussi sans compte.</p>
      </div>

      {auth.status === 'error' && (
        <div className="note warn">
          <Icon name="alert" size={17} />
          {auth.error || 'Projet Supabase injoignable.'}
        </div>
      )}

      <div className="card stack">
        <div className="tabs">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>
            Connexion
          </button>
          <button className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>
            Inscription
          </button>
        </div>

        <form className="stack tight" onSubmit={submit}>
          <label className="field">
            <span className="field-label">Adresse e-mail</span>
            <input
              className="input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom.nom@ecole.edu"
            />
          </label>
          <label className="field">
            <span className="field-label">Mot de passe</span>
            <input
              className="input"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="6 caractères minimum"
            />
          </label>
          {formError && (
            <p className="help" style={{ color: 'var(--c-rec)' }}>
              {formError}
            </p>
          )}
          <button className="btn primary block" disabled={busy}>
            {busy ? <Spinner size={16} /> : <Icon name="user" size={17} />}
            {mode === 'signup' ? 'Créer le compte' : 'Se connecter'}
          </button>
          <p className="tiny">
            La synchronisation entre appareils n'est pas encore active ; créer un compte prépare
            cette version et ne déclenche aucun envoi de vos cours.
          </p>
        </form>
      </div>
    </div>
  );
}

function friendlyAuthError(err, mode) {
  const m = String(err?.message || err);
  if (/already registered|Already registered/i.test(m)) {
    return 'Cette adresse possède déjà un compte — passez en « Connexion ».';
  }
  if (/invalid login|Invalid login credentials/i.test(m)) {
    return 'E-mail ou mot de passe incorrect.';
  }
  if (/Email logins are disabled|Signups not allowed/i.test(m)) {
    return "Ce projet Supabase a l'inscription désactivée — vérifiez Authentication → Providers (docs/CONFIGURATION.md).";
  }
  if (/rate|429/i.test(m)) {
    return 'Trop de tentatives — réessayez dans une minute.';
  }
  return mode === 'signup' ? `Inscription impossible : ${m}` : `Connexion impossible : ${m}`;
}
