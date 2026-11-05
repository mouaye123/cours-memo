/**
 * Comptes — Supabase. Le client est créé UNIQUEMENT si l'utilisateur a
 * renseigné son propre projet (URL + clé anon) dans les Paramètres.
 * Sans configuration, le mode invité local s'applique — aucune fiche
 * n'est envoyée nulle part, jamais, par défaut.
 *
 * Sécurité : les cours ne quittent jamais l'appareil dans cette version.
 * La synchronisation sera une option explicitement activée (docs/ROADMAP.md).
 * La clé "anon" est publique par conception ; les règles RLS du projet
 * Supabase protègent les données (docs/CONFIGURATION.md).
 */
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { useSettings } from '../hooks/useSettings.jsx';

const AuthContext = createContext(null);

let clientMemo = null;
function getConfiguredClient(sync) {
  if (!sync?.url || !sync?.anchor) return null;
  if (clientMemo?.url !== sync.url || clientMemo?.key !== sync.anchor) {
    try {
      clientMemo = {
        url: sync.url,
        key: sync.anchor,
        client: createClient(sync.url, sync.anchor, {
          auth: { persistSession: true, autoRefreshToken: true },
        }),
      };
      return clientMemo.client;
    } catch (e) {
      console.error('Client Supabase invalide', e);
      clientMemo = null;
      return null;
    }
  }
  return clientMemo.client;
}

export function AuthProvider({ children }) {
  const { settings } = useSettings();
  const [status, setStatus] = useState('loading'); // loading | unconfigured | guest | signed-in | error
  const [user, setUser] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    const client = getConfiguredClient(settings?.sync);
    if (!client) {
      setStatus('unconfigured');
      setUser(null);
      return;
    }
    setStatus('loading');
    client.auth
      .getUser()
      .then(({ data }) => {
        if (!alive) return;
        if (data?.user) {
          setUser(data.user);
          setStatus('signed-in');
        } else {
          setUser(null);
          setStatus('guest');
        }
      })
      .catch(() => alive && (setStatus('error'), setError('Projet Supabase injoignable — vérifiez URL et clé.')));

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      setUser(session?.user || null);
      if (session?.user) setStatus('signed-in');
      else setStatus(settings?.sync?.url ? 'guest' : 'unconfigured');
    });
    return () => {
      alive = false;
      sub?.subscription?.unsubscribe?.();
    };
    // La sous-configuration URL/clé déclenche la recréation du client (chaînes comparées).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.sync?.url, settings?.sync?.anchor]);

  const signUp = async (email, password) => {
    const client = getConfiguredClient(settings?.sync);
    if (!client) throw new Error('Supabase non configuré.');
    // emailRedirectTo : si l'email doit être confirmé, l'utilisateur connecte la livraison.
    const res = await client.auth.signUp({ email, password });
    if (res.error) throw res.error;
    if (!res.data?.session) setStatus('confirm-email');
    return res.data;
  };

  const signIn = async (email, password) => {
    const client = getConfiguredClient(settings?.sync);
    if (!client) throw new Error('Supabase non configuré.');
    const res = await client.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;
    return res.data;
  };

  const signOut = async () => {
    const client = getConfiguredClient(settings?.sync);
    if (!client) return;
    const res = await client.auth.signOut();
    if (res.error) throw res.error;
    setUser(null);
    setStatus('guest');
  };

  const configured = Boolean(settings?.sync?.url && settings?.sync?.anchor);

  const value = useMemo(
    () => ({
      status,
      user,
      error,
      configured,
      signUp,
      signIn,
      signOut,
      emailTemplate: settings?.sync?.url,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, user, error, configured, settings?.sync?.url],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
