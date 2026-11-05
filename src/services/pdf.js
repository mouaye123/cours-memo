/**
 * Export PDF d'un cours — jsPDF chargé à la demande (bundle initial plus léger),
 * polices standard (Helvetica), aucun réseau.
 * Mise en page A4 adaptée à l'impression : titre, matière, date, durée,
 * transcription en paragraphes horodatés, pagination.
 */
import { formatTimecode, formatDate, formatDuration, slugify } from '../utils/format.js';
import { normalizePdfText } from '../utils/text.js';
import { languageLabel } from '../utils/constants.js';

async function buildCoursePdf(course) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentW = pageW - margin * 2;
  let y = margin;

  const ensureSpace = (needed) => {
    if (y + needed <= pageH - 18) return;
    doc.addPage();
    y = margin;
  };

  const writeParagraph = (text, { size = 10.5, lineGap = 5.4, indent = 0 } = {}) => {
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(normalizePdfText(text), contentW - indent);
    for (const line of lines) {
      ensureSpace(lineGap);
      doc.text(line, margin + indent, y);
      y += lineGap;
    }
  };

  // ---- En-tête
  const headerTitle = normalizePdfText(course.title || 'Cours');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  const titleLines = doc.splitTextToSize(headerTitle, contentW);
  for (const line of titleLines) {
    doc.text(line, margin, y + 6);
    y += 8.4;
  }
  y += 1;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90);
  const meta = [
    `Matière : ${course.subject || '—'}`,
    `Date : ${formatDate(course.createdAt)}`,
    `Durée : ${formatDuration(course.durationMs)}`,
  ];
  if (course.language && course.language !== 'auto') {
    meta.push(`Langue : ${languageLabel(course.language)}`);
  }
  const metaLines = doc.splitTextToSize(meta.join('   ·   '), contentW);
  for (const line of metaLines) {
    doc.text(line, margin, y + 4);
    y += 5.2;
  }
  doc.setTextColor(0);
  y += 2;
  doc.setDrawColor(200);
  doc.line(margin, y, pageW - margin, y);
  y += 7;

  // ---- Transcription
  const segments = course.transcript?.segments || [];
  if (segments.length === 0) {
    writeParagraph('Aucune transcription enregistrée pour ce cours.', { size: 10.5 });
  } else {
    for (const seg of segments) {
      const text = (seg.text || '').trim();
      if (!text) continue;
      ensureSpace(12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(110);
      doc.text(formatTimecode(seg.startMs), margin, y);
      doc.setTextColor(0);
      y += 4.6;
      doc.setFont('helvetica', 'normal');
      writeParagraph(text, { size: 10.5, indent: 4 });
      y += 2.6;
    }
  }

  // ---- Retouches finales : footer des pages
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130);
    doc.text(`${i} / ${pages}`, pageW - margin, pageH - 10, { align: 'right' });
    doc.text(normalizePdfText('Transcription générée par CoursMemo'), margin, pageH - 10);
    doc.setTextColor(0);
  }
  return doc;
}

export async function exportCoursePdf(course) {
  const doc = await buildCoursePdf(course);
  const datePart = new Date(course.createdAt).toISOString().slice(0, 10);
  doc.save(`${slugify(course.title)}_${datePart}.pdf`);
}
