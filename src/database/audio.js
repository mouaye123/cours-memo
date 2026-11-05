/**
 * Stockage audio — les segments MediaRecorder sont écrits dans IndexedDB
 * pendant l'enregistrement ("sauvegarde au fil de l'eau"), puis fusionnés
 * en un fichier final à l'arrêt de la session. En cas d'interruption
 * (plantage, fermeture du navigateur), les segments restent récupérables.
 */
import { getDb } from './db.js';

export async function addAudioChunk(courseId, seq, blob, capturedMs = 0) {
  const db = await getDb();
  const rec = {
    id: `${courseId}:${seq}`,
    courseId,
    seq,
    capturedMs: Math.round(capturedMs),
    mime: blob.type || 'audio/webm',
    size: blob.size,
    blob,
  };
  await db.put('audioChunks', rec);
  return rec.id;
}

export async function listAudioChunks(courseId) {
  const db = await getDb();
  const store = db.transaction('audioChunks').objectStore('audioChunks');
  const items = await store.index('courseId').getAll(courseId);
  return items.sort((a, b) => a.seq - b.seq);
}

/** Fusion des segments bruts en un fichier unique (MediaRecorder découpe le même conteneur webm/mp4). */
export function mergeChunkBlobs(records) {
  if (!records.length) return null;
  return new Blob(
    records.map((r) => r.blob),
    { type: records[0].mime || 'audio/webm' },
  );
}

/** Finalise : enregistre le fichier complet, supprime les segments temporaires. */
export async function finalizeCourseAudio(courseId, blob, durationMs) {
  const db = await getDb();
  const record = {
    courseId,
    mime: blob.type || 'audio/webm',
    size: blob.size,
    durationMs: durationMs || 0,
    blob,
  };
  await db.put('audio', record);
}

export async function getCourseAudio(courseId) {
  const db = await getDb();
  return (await db.get('audio', courseId)) || null;
}

export async function deleteCourseAudio(courseId) {
  const db = await getDb();
  await db.delete('audio', courseId);
}

/**Bytes stockés par les fichiers audio connus (fichiers finals + segments en attente). */
export async function audioStorageBytes() {
  const db = await getDb();
  let total = 0;
  let cursor = await db.transaction('audio').objectStore('audio').openCursor();
  while (cursor) {
    total += cursor.value.size || 0;
    cursor = await cursor.continue();
  }
  const chunkStore = db.transaction('audioChunks').objectStore('audioChunks');
  let chunkCursor = await chunkStore.openCursor();
  while (chunkCursor) {
    total += chunkCursor.value.size || 0;
    chunkCursor = await chunkCursor.continue();
  }
  return total;
}
