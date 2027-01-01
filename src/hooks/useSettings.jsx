/**
 * Réglages persistés (IndexedDB) — provider léger.
 * setSettings(patch) fusionne à deux niveaux (prévu pour les groupes),
 * persiste immédiatement et applique le thème.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getSetting, setSetting } from '../database/courses.js';
import { DEFAULT_AI_GATEWAY, DEFAULT_SETTINGS } from '../utils/constants.js';

const SETTING_KEY = 'app';
const SettingContext = createContext(null);

function mergeDeep(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof out[k] === 'object' && out[k]) {
      out[k] = mergeDeep(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function SettingsProvider({ children }) {
  const [settings, setSettingsState] = useState(null); // null = chargement
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    getSetting(SETTING_KEY)
      .then((value) => {
        if (!alive) return;
        // Migration : l'ancien défaut 'auto' forçaient l'anglais côté Whisper
        // (transformers.js n'implémente pas la détection de langue).
        if (value?.transcription?.language === 'auto') {
          value.transcription.language = 'fr';
        }
        // Migration : Tiny (ancien défaut) confondait les termes médicaux ;
        // on bascule les réglages existants encore sur Tiny vers Base.
        if (value?.transcription?.modelId === 'Xenova/whisper-tiny') {
          value.transcription.modelId = 'Xenova/whisper-base';
        }
        // Migration : la transcription distante et la traduction ont été retirées.
        if (value) {
          delete value.remote;
          delete value.translation;
          if (value.transcription) delete value.transcription.mode;
        }
        // Migration : l'ancienne correction IA « clé personnelle » (fournisseur /
        // modèle / clé dans le navigateur) laisse place à la passerelle partagée.
        if (
          value?.ai &&
          ('provider' in value.ai || 'key' in value.ai || 'model' in value.ai)
        ) {
          value.ai = { url: DEFAULT_AI_GATEWAY, consent: false };
        }
        setSettingsState(mergeDeep(DEFAULT_SETTINGS, value || {}));
      })
      .catch((e) => alive && setError(e));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!settings) return;
    const theme = settings.theme || 'system';
    const apply = (mode) => {
      document.documentElement.dataset.theme = mode;
    };
    if (theme === 'system') {
      delete document.documentElement.dataset.theme;
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => document.documentElement.dataset.theme = mq.matches ? 'dark' : 'light';
      apply(mq.matches ? 'dark' : 'light');
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    apply('light' === theme ? 'light' : 'dark');
    // Le thème lu depuis les réglages persistés ; settings ne change qu'ici.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.theme]);

  const setSettings = useCallback(async (patch) => {
    setSettingsState((prev) => {
      const next = mergeDeep(prev || DEFAULT_SETTINGS, patch);
      setSetting(SETTING_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ settings, setSettings, ready: settings !== null, error }),
    [settings, setSettings, error],
  );

  return <SettingContext.Provider value={value}>{children}</SettingContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingContext);
  if (!ctx) throw new Error('useSettings doit être utilisé dans SettingsProvider');
  return ctx;
}
