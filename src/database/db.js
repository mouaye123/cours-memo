/**
 * Connexion IndexedDB — stockage local de l'application.
 * Base "coursmemo" :
 *   courses     : fiches de cours (métadonnées + transcription)
 *   audioChunks : segments audio bruts, écrits au fil de l'enregistrement
 *                 (résilience : les données survivent à une interruption)
 *   audio       : fichier audio finalisé par cours
 *   settings    : réglages persistés (clé -> valeur)
 */
import { openDB } from 'idb';

const DB_NAME = 'coursmemo';
const DB_VERSION = 1;

let dbPromise = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('courses')) {
          const s = db.createObjectStore('courses', { keyPath: 'id' });
          s.createIndex('createdAt', 'createdAt');
          s.createIndex('subject', 'subject');
          s.createIndex('status', 'status');
        }
        if (!db.objectStoreNames.contains('audioChunks')) {
          const s = db.createObjectStore('audioChunks', { keyPath: 'id' });
          s.createIndex('courseId', 'courseId');
        }
        if (!db.objectStoreNames.contains('audio')) {
          db.createObjectStore('audio', { keyPath: 'courseId' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

/** Accessible si l'utilisateur était en sessionStorage "navigateur" (Vivaldi, poissons privés…). */
export function checkIdbAvailability() {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') resolve(false);
      else {
        const req = indexedDB.open('__cm_check__', 1);
        req.onsuccess = () => {
          indexedDB.deleteDatabase('__cm_check__');
          resolve(true);
        };
        req.onerror = () => resolve(false);
      }
    } catch {
      resolve(false);
    }
  });
}

/** Purge totale (Paramètres → « Effacer toutes les données »). */
export async function deleteAllLocalData() {
  const db = await getDb();
  const tx = db.transaction(['courses', 'audioChunks', 'audio', 'settings'], 'readwrite');
  for (const store of ['courses', 'audioChunks', 'audio', 'settings']) {
    await tx.objectStore(store).clear();
  }
  await tx.done;
}
