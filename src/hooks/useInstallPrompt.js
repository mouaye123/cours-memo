/** Prompt d'installation PWA (Android/Chrome & co) — boutons réels, pas simulés. */
import { useEffect, useState } from 'react';

let deferredEvent = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredEvent = e;
  window.dispatchEvent(new Event('cm-install-available'));
});

export function useInstallTrigger() {
  const [available, setAvailable] = useState(() => Boolean(deferredEvent));
  const [installed, setInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches,
  );

  useEffect(() => {
    if (available) return; // l'événement est déjà là
    const onA = () => setAvailable(true);
    window.addEventListener('cm-install-available', onA);
    return () => window.removeEventListener('cm-install-available', onA);
  }, [available]);

  useEffect(() => {
    const onInstalled = () => {
      setInstalled(true);
      setAvailable(false);
    };
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, []);

  const promptInstall = async () => {
    if (!deferredEvent) return 'unavailable';
    deferredEvent.prompt();
    const outcome = await deferredEvent.userChoice;
    deferredEvent = null;
    setAvailable(false);
    return outcome.outcome; // 'accepted' | 'dismissed'
  };

  return { canInstall: available && !installed, isStandalone: installed, promptInstall };
}
