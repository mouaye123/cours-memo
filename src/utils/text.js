/** Nettoyage du texte produit par les moteurs de transcription. */

/**
 * Les polices embarquées basiques du PDF (Helvetica/cp1252) ne couvrent pas
 * tous les caractères Unicode : on remplace les plus courants puis on retire
 * les caractères non convertibles plutôt que d'émettre un PDF corrompu.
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

/** Terme honteux renvoyé par certains modèles quand l'audio est seul/inintelligible. */
export function isJunkWhisperText(text) {
  const t = tidyTranscriptText(text).toLowerCase();
  return !t || /^(merci\.*|\.\.?|\[?musique\]?\.?|mouseleave)$/i.test(t);
}
