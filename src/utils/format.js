/** Formatage des durées, dates et volumes. */

const pad = (n) => String(n).padStart(2, '0');

/** 12345 -> "03:25" ; 37245 -> "10:20:45" */
export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Pour un timecode cliquable : "00:12", "01:03:44" */
export function formatTimecode(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

/** Durée lisible : "1 h 12 min", "5 min", "45 s" */
export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total} s`;
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${pad(m)}`;
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
const dateShortFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

export function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateFmt.format(d);
}

export function formatDateShort(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateShortFmt.format(d);
}

/** 1540 -> "1,5 Ko" ; 2_400_000 -> "2,4 Mo" ; 1_310_720_000 -> "1,22 Go" */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0';
  const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
  let i = 0;
  let b = bytes;
  while (b >= 1000 && i < units.length - 1) {
    b /= 1000;
    i += 1;
  }
  const val = b >= 100 ? Math.round(b) : Math.round(b * 10) / 10;
  return `${String(val).replace('.', ',')} ${units[i]}`;
}

/** Nom de fichier sûr pour l'export PDF. */
export function slugify(text, fallback = 'sans-titre') {
  const slug = (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 60);
  return slug || fallback;
}
