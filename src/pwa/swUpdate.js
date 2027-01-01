/**
 * Mises à jour du service worker — sans rechargement sauvage pendant un enregistrement.
 *
 * Comportement :
 * - hors session d'enregistrement : rechargement automatique quand la nouvelle
 *   version du SW s'active (comme le faisait registerSW par défaut) ;
 * - pendant l'enregistrement / la pause / la finalisation : on retient la mise à
 *   jour (`updateReady`) et l'UI affiche un bandeau invitant à recharger après
 *   avoir sauvegardé le cours. L'audio est de toute façon persisté en continu.
 *
 * L'état d'enregistrement est un simple fanion module mis à jour par le
 * RecorderProvider (pas de dépendance React ici, donc utilisable hors composant).
 */

let recording = false;
let updateReady = false;
const listeners = new Set();

/** Le RecorderProvider indique si une session audio est active. */
export function setRecordingActive(active) {
  recording = Boolean(active);
}

export function isRecordingActive() {
  return recording;
}

export function isUpdateReady() {
  return updateReady;
}

/** Abonnement au bandeau de mise à jour (compatible useSyncExternalStore). */
export function subscribeUpdate(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function markUpdateReady() {
  if (!updateReady) {
    updateReady = true;
    listeners.forEach((fn) => fn());
  }
}

/** Rechargement explicite demandé par l'utilisateur (bouton du bandeau). */
export function reloadForUpdate() {
  window.location.reload();
}

/** Décision au moment où une nouvelle version activée prend la main. */
function handleNewVersionActivated() {
  if (recording) {
    // On ne coupe pas la session : le bandeau proposera le rechargement.
    markUpdateReady();
  } else {
    window.location.reload();
  }
}

/**
 * Enregistre /sw.js et surveille les mises à jour.
 * Aucune action si les service workers ne sont pas supportés.
 */
export function registerAppSW() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        const trackWorker = (worker) => {
          if (!worker) return;
          // Un worker qui s'installe alors qu'un SW contrôle déjà la page est
          // une mise à jour ; la toute première installation n'en est pas une.
          const isUpdate =
            Boolean(navigator.serviceWorker.controller) || Boolean(registration.active);
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated' && isUpdate) {
              handleNewVersionActivated();
            }
          });
        };

        trackWorker(registration.installing);
        registration.addEventListener('updatefound', () => {
          trackWorker(registration.installing);
        });

        // Cas où le nouveau SW prend le contrôle des clients (clients.claim).
        // La première prise de contrôle (installation initiale) ne doit pas
        // recharger la page.
        let hadController = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!hadController) {
            hadController = true;
            return;
          }
          handleNewVersionActivated();
        });
      })
      .catch(() => {
        /* SW indisponible (contexte non sécurisé, navigateur privé strict…) :
           l'application fonctionne sans mise à jour hors ligne. */
      });
  });
}
