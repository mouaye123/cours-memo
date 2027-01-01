/** Nettoyage du texte produit par les moteurs de transcription. */

/**
 * Les polices basiques du PDF (Helvetica/cp1252) ne couvrent pas tous les
 * caractères Unicode : remplacements des plus courants puis retrait des
 * caractères non convertibles, pour ne jamais créer un PDF corrompu.
 */
const PDF_SUBSTITUTIONS = {
  '\u2026': '...',    // …
  '\u2018': "'", '\u2019': "'",
  '\u201c': '"', '\u201d': '"',
  '\u2013': '-', '\u2014': ' - ', '\u2212': '-',
  '\u00a0': ' ',
  '\u2022': '-', '\u00b7': '-',
  '\u2192': '->',
  '\u20ac': 'EUR',
};

export function normalizePdfText(text) {
  let out = text || '';
  for (const [from, to] of Object.entries(PDF_SUBSTITUTIONS)) {
    out = out.replaceAll(from, to);
  }
  // Retire les caractères hors latin-1 imprimable (symboles non supportés, emoji…)
  out = out.replace(/[^\u0020-\u00ff\u20ac]/g, '');
  return out;
}

/** Espaces multiples / lignes vides superflues. */
export function tidyTranscriptText(text) {
  return (text || '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

const JUNK_RE =
  /^(merci[ .!]*|\.\.+|\[?musique\]?\.?|\[?applaudissements\]?\.?|\*?sous-?tit\w*\*?\.?|captions?\.?|subtitles?\.?|mouseleave|thank you\.?|there are)$/i;

/**
 * Détecte les boucles dégénérées de Whisper (« le 10, le 10, le 10… »,
 * « de plus de plus de plus… ») : un même groupe de 1 à 5 mots répété au moins
 * 4 fois d'affilée n'est jamais une transcription utile.
 */
function hasRunawayRepetition(text) {
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length < 12) return false;
  for (let n = 1; n <= 5; n++) {
    for (let i = 0; i + n * 4 <= words.length; i++) {
      const gram = words.slice(i, i + n).join(' ');
      let reps = 1;
      for (let j = i + n; j + n <= words.length; j += n) {
        if (words.slice(j, j + n).join(' ') === gram) reps++;
        else break;
      }
      if (reps >= 4) return true;
    }
  }
  return false;
}

/** Terme bateau ou boucle hallucinée renvoyé par les modèles (silence, bruit, extrait trop court). */
export function isJunkWhisperText(text) {
  const t = tidyTranscriptText(text).toLowerCase();
  return !t || JUNK_RE.test(t) || hasRunawayRepetition(t);
}
