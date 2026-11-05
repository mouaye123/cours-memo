/** Quota et usage du stockage (estimation du navigateur + volumes IndexedDB). */
import { audioStorageBytes } from '../database/audio.js';
import { countCourses } from '../database/courses.js';

export async function getStorageReport() {
  let estimate = null;
  if (navigator.storage && navigator.storage.estimate) {
    try {
      estimate = await navigator.storage.estimate();
    } catch {
      estimate = null;
    }
  }
  const [audioBytes, courses] = await Promise.all([audioStorageBytes(), countCourses()]);
  let persisted = null;
  if (navigator.storage?.persisted) {
    try {
      persisted = await navigator.storage.persisted();
    } catch {
      persisted = null;
    }
  }
  return {
    quota: estimate?.quota ?? null,
    usage: estimate?.usage ?? null,
    audioBytes,
    courseCount: courses,
    persisted,
  };
}

/** Demande une persistance stable (aucune éviction "pression disque"). */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return null;
  try {
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}
