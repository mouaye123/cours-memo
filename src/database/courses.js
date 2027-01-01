/**
 * Dépôt des cours — toutes les lectures/écritures de fiches.
 * La transcription est sauvegardée progressivement (chaque segment).
 */
import { getDb, deleteAllLocalData } from './db.js';
import { uuid } from '../utils/id.js';
import { tidyTranscriptText } from '../utils/text.js';

export async function createCourse(data) {
  const db = await getDb();
  const now = new Date().toISOString();
  const course = {
    id: uuid(),
    title: data.title || `Cours du ${new Date().toLocaleDateString('fr-FR')}`,
    subject: data.subject || 'Général',
    language: data.language || 'auto',
    engineMode: data.engineMode || 'local',
    status: data.status || 'ready', // 'recording' | 'ready'
    createdAt: now,
    updatedAt: now,
    durationMs: data.durationMs || 0,
    // transcript = { segments: [{ id, startMs, endMs, text }], engine }
    transcript: data.transcript || { segments: [], engine: null },
  };
  await db.put('courses', course);
  return course;
}

export async function getCourse(id) {
  const db = await getDb();
  return (await db.get('courses', id)) || null;
}

export async function updateCourse(id, patch) {
  const db = await getDb();
  const current = await db.get('courses', id);
  if (!current) return null;
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await db.put('courses', next);
  return next;
}

export async function saveTranscriptSegment(courseId, segment) {
  const db = await getDb();
  const current = await db.get('courses', courseId);
  if (!current) return null;
  const segments = [...(current.transcript?.segments || []), segment].sort(
    (a, b) => a.startMs - b.startMs,
  );
  const next = {
    ...current,
    updatedAt: new Date().toISOString(),
    transcript: { ...(current.transcript || {}), segments },
  };
  await db.put('courses', next);
  return next;
}

export async function replaceSegment(courseId, segmentId, text) {
  const db = await getDb();
  const current = await db.get('courses', courseId);
  if (!current) return null;
  const segments = (current.transcript?.segments || []).map((s) =>
    s.id === segmentId ? { ...s, text: tidyTranscriptText(text), edited: true } : s,
  );
  const next = {
    ...current,
    updatedAt: new Date().toISOString(),
    transcript: { ...current.transcript, segments },
  };
  await db.put('courses', next);
  return next;
}

/**
 * Applique des corrections issues de l'IA (lot de segments) et horodate
 * la fiche. Les segments absents ou vides sont laissés intacts.
 */
export async function applyAiCorrection(courseId, updates) {
  const db = await getDb();
  const current = await db.get('courses', courseId);
  if (!current) return null;
  const byId = new Map(
    (updates || [])
      .filter((u) => u && u.id != null && typeof u.text === 'string')
      .map((u) => [u.id, tidyTranscriptText(u.text)]),
  );
  const segments = [];
  for (const s of current.transcript?.segments || []) {
    if (!byId.has(s.id)) {
      segments.push(s);
      continue;
    }
    const text = byId.get(s.id);
    // Texte vide = bruit / hors sujet retiré par l'IA : le segment est supprimé.
    if (!text) continue;
    segments.push(text === s.text ? s : { ...s, text, aiCorrected: true });
  }
  const now = new Date().toISOString();
  const next = {
    ...current,
    updatedAt: now,
    aiCorrectedAt: now,
    transcript: { ...(current.transcript || {}), segments },
  };
  await db.put('courses', next);
  return next;
}

export async function deleteSegment(courseId, segmentId) {
  const db = await getDb();
  const current = await db.get('courses', courseId);
  if (!current) return null;
  const segments = (current.transcript?.segments || []).filter((s) => s.id !== segmentId);
  const next = {
    ...current,
    updatedAt: new Date().toISOString(),
    transcript: { ...current.transcript, segments },
  };
  await db.put('courses', next);
  return next;
}

export async function listCourses() {
  const db = await getDb();
  const all = await db.getAll('courses');
  return all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** Filtre texte sur titre, matière et contenu de la transcription. */
export function filterCourses(courses, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return courses;
  return courses.filter((c) => {
    if (c.title?.toLowerCase().includes(q)) return true;
    if (c.subject?.toLowerCase().includes(q)) return true;
    const text = (c.transcript?.segments || []).map((s) => s.text).join(' ');
    return text.toLowerCase().includes(q);
  });
}

export async function deleteCourseCascade(id) {
  const db = await getDb();
  const tx = db.transaction(['courses', 'audioChunks', 'audio'], 'readwrite');
  await tx.objectStore('courses').delete(id);
  const chunkStore = tx.objectStore('audioChunks');
  const withIndex = 'index' in chunkStore && chunkStore.indexNames.contains('courseId');
  if (withIndex) {
    const keys = await chunkStore.index('courseId').getAllKeys(id);
    for (const k of keys) await chunkStore.delete(k);
  } else {
    for await (const c of chunkStore) {
      if (c.courseId === id) await chunkStore.delete(c.id);
    }
  }
  await tx.objectStore('audio').delete(id);
  await tx.done;
}

/** Cours restés dans l'état "recording" après une interruption. */
export async function listInterruptedCourses() {
  const db = await getDb();
  const all = await db.getAll('courses');
  return all.filter((c) => c.status === 'recording');
}

export async function countCourses() {
  const db = await getDb();
  return db.count('courses');
}

/** Réglages — stockés dans la même base, store "settings". */
export async function getSetting(key) {
  const db = await getDb();
  const rec = await db.get('settings', key);
  return rec ? rec.value : undefined;
}

export async function setSetting(key, value) {
  const db = await getDb();
  await db.put('settings', { key, value });
}

export { deleteAllLocalData };
