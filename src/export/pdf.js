import { EXPORT_RASTER_SCALE } from './rasterExport.js';

/* ============================================================
   MINIMAL PDF WRITER
   ============================================================ */

/* Turns the pattern title into a safe download filename — strips
   characters that are invalid in filenames on Windows/macOS
   (/ \ : * ? " < > |), collapses whitespace, and falls back to a
   generic name if the title is empty after trimming. */
export function pdfFilenameFromTitle(title) {
  const cleaned = String(title || '').trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
  return (cleaned || 'crochet-pattern') + '.pdf';
}

/* WinAnsiEncoding's 0x80-0x9F block doesn't follow Unicode code-point
   order (unlike the 0xA0-0xFF block, which matches Latin-1/Unicode
   directly) — this is the "smart punctuation" range a mobile keyboard's
   autocorrect commonly produces: curly quotes, en/em dash, ellipsis,
   bullet, trademark, etc. Each of these needs its own explicit byte
   mapping since the Unicode code point and the WinAnsi byte value
   differ in this range. */
export const WINANSI_HIGH_MAP = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
  0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
  0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
  0x017E: 0x9E, 0x0178: 0x9F,
};

/* Converts one Unicode string into the single-byte-per-character string
   PDF string literals need under WinAnsiEncoding (declared on every font
   this file uses — see fontRegNum/fontBoldNum/fontItalicNum below).
   Plain ASCII passes through unchanged; 0xA0-0xFF matches WinAnsi's byte
   values directly (covers ×, ÷, °, accented Latin letters, etc., which
   is why "×" was showing as "?" before this existed — that block was
   previously caught by the old blanket "anything above 0x7F becomes ?"
   fallback along with everything else); the 0x80-0x9F smart-punctuation
   block uses WINANSI_HIGH_MAP above; anything still unmapped (emoji,
   CJK, other scripts a mobile keyboard can also produce) falls back to
   "?", since this hand-built PDF only embeds the base-14 Helvetica
   family and has no glyphs beyond WinAnsi's coverage. */
function toWinAnsiBytes(str) {
  let out = '';
  for (const ch of String(str)) {
    const cp = ch.codePointAt(0);
    if (cp < 0x80) { out += ch; continue; }
    if (cp >= 0xA0 && cp <= 0xFF) { out += String.fromCharCode(cp); continue; }
    if (WINANSI_HIGH_MAP[cp] !== undefined) { out += String.fromCharCode(WINANSI_HIGH_MAP[cp]); continue; }
    out += '?';
  }
  return out;
}

function pdfEscapeText(str) {
  // The direction arrow (→ / ←) has no WinAnsi glyph at all, so it's
  // dropped entirely (along with the single space before it, e.g. " →")
  // rather than shown as "?" — see the arrow-specific note this replaced.
  // This only affects the PDF export; every other export/display keeps
  // the arrow as generated.
  return toWinAnsiBytes(String(str).replace(/ ?[\u2190\u2192]/g, '')).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapPdfLine(line, maxWidthPt, fontSize) {
  const avgCharW = fontSize * 0.5;
  const maxChars = Math.max(10, Math.floor(maxWidthPt / avgCharW));
  const words = String(line).split(' ');
  const out = [];
  let cur = '';
  words.forEach(w => {
    const candidate = cur ? cur + ' ' + w : w;
    if (candidate.length > maxChars && cur) {
      out.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  });
  if (cur || out.length === 0) out.push(cur);
  return out;
}

class SimplePdfBuilder {
  constructor() {
    this.objects = [];
  }
  addObject(bodyFn) {
    const num = this.objects.length + 1;
    this.objects.push(bodyFn);
    return num;
  }
  build() {
    const enc = new TextEncoder();
    const parts = [];
    let offset = 0;
    const header = enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    parts.push(header); offset += header.length;
    const offsets = [0];
    for (let i = 0; i < this.objects.length; i++) {
      offsets.push(offset);
      const num = i + 1;
      const bodyBytes = this.objects[i]();
      const objHeader = enc.encode(`${num} 0 obj\n`);
      const objFooter = enc.encode(`\nendobj\n`);
      parts.push(objHeader); offset += objHeader.length;
      parts.push(bodyBytes); offset += bodyBytes.length;
      parts.push(objFooter); offset += objFooter.length;
    }
    const xrefStart = offset;
    let xref = `xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= this.objects.length; i++) {
      xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    const trailer = `trailer\n<< /Size ${this.objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    const tail = enc.encode(xref + trailer);
    parts.push(tail);
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) { out.set(p, pos); pos += p.length; }
    return out;
  }
}

export function buildPatternPdf({ title, detailsChunks, yarn, needle, gauge, jpegBytes, jpegW, jpegH, chartHeading, abbrHeading, instructionsHeading, instructionLines, legend, watermarkText, onPages }) {
  // All three optional section headings (Chart/Abbreviations/Instructions)
  // render at this one shared size, per explicit request that they match
  // — previously "Abbreviations" used 14pt and "Instructions" used 12pt,
  // an inconsistency carried over from before per-section headings were
  // configurable at all, and Chart had no heading of its own.
  const SECTION_HEADING_SIZE = 14;
  // Every string passed through strBytes in this function is either
  // fixed ASCII (dictionaries, headers) or PDF content-stream text
  // produced by pdfEscapeText, which — via toWinAnsiBytes — guarantees
  // every character is already a single byte (code point 0-255)
  // matching the WinAnsiEncoding now declared on every font below. A
  // plain TextEncoder (UTF-8) would re-encode any of those 0x80-0xFF
  // characters as TWO bytes, corrupting the exact glyphs this is meant
  // to fix — so this uses a direct char-code-to-byte mapping instead.
  const strBytes = (s) => {
    const str = String(s);
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
  };
  const streamBytes = (bodyStr) => {
    const body = strBytes(bodyStr);
    const head = strBytes(`<< /Length ${body.length} >>\nstream\n`);
    const foot = strBytes('\nendstream');
    const out = new Uint8Array(head.length + body.length + foot.length);
    out.set(head, 0); out.set(body, head.length); out.set(foot, head.length + body.length);
    return out;
  };
  const pageW = 612, pageH = 792, margin = 40;
  const contentW = pageW - margin * 2;
  const footerH = 26; // reserved band at the bottom of every page for the watermark, kept clear of body content
  const bodyBottom = margin + footerH;
  const lineHeight = 14;
  const fontSize = 10.5;

  const pdf = new SimplePdfBuilder();
  const catalogNum = pdf.addObject(() => strBytes(''));
  const pagesNum = pdf.addObject(() => strBytes(''));
  const fontRegNum = pdf.addObject(() => strBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
  const fontBoldNum = pdf.addObject(() => strBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'));
  const fontItalicNum = pdf.addObject(() => strBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>'));

  /* Page/cursor state. Each page accumulates its own content-stream
     string and its own image-XObject resource list (since a given page
     may embed the chart image, zero or more legend thumbnails, or none
     of the above) — pageStates[i] = { body, images: [{name, objNum}] }.
     y tracks the current write position on the CURRENT (last) page;
     newPage() closes out the current page's content and starts a fresh
     one at the top margin. This replaces the old approach of computing
     each section's page breaks independently (which had no shared
     notion of "how much vertical space is left"), so every section here
     — title block, pattern details, chart image, abbreviations,
     instructions — flows through ONE cursor and pagination falls out
     naturally. */
  const pageStates = [];
  let y = 0;
  function newPage() {
    pageStates.push({ body: 'q\n', images: [] });
    y = pageH - margin;
  }
  function currentPage() { return pageStates[pageStates.length - 1]; }
  function ensureSpace(neededH) {
    if (y - neededH < bodyBottom) newPage();
  }
  function addImageToCurrentPage(jpegBytes, jpegW, jpegH) {
    const page = currentPage();
    const resName = `/Im${page.images.length}`;
    const objNum = pdf.addObject(() => {
      const dictStr = `<< /Type /XObject /Subtype /Image /Width ${jpegW} /Height ${jpegH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`;
      const head = strBytes(dictStr);
      const foot = strBytes('\nendstream');
      const out = new Uint8Array(head.length + jpegBytes.length + foot.length);
      out.set(head, 0); out.set(jpegBytes, head.length); out.set(foot, head.length + jpegBytes.length);
      return out;
    });
    page.images.push({ name: resName, objNum, bytes: jpegBytes });
    return resName;
  }
  function writeText(x, yPos, text, font, size) {
    currentPage().body += `BT ${font} ${size} Tf 1 0 0 1 ${x} ${yPos.toFixed(2)} Tm (${pdfEscapeText(text)}) Tj ET\n`;
  }

  newPage();

  // --- Title ---
  ensureSpace(24);
  writeText(margin, y, title || 'Crochet Pattern', '/F2', 18);
  y -= 28;

  // --- Pattern Details (rich text, rasterized to a list of page-sized
  //     image chunks rather than one monolithic image) ---
  // Placed directly after the title and before the chart, per explicit
  // request. No heading is printed above it (also per explicit request,
  // replacing the old "Pattern Details" label that sat above the Yarn/
  // Needle/Gauge fields) — whatever heading or structure the block needs
  // is whatever the person typed into the rich-text editor itself.
  // detailsChunks is a list of {bytes, w, h} images (see
  // sliceCanvasIntoJpegChunks), each already cropped to fit within one
  // page's usable height in PDF point-space terms once scaled to
  // contentW — so each chunk is placed through the ordinary
  // ensureSpace/newPage cursor exactly like any other section, letting
  // long typed content flow across as many pages as it actually needs
  // instead of being forced into one image that can only ever occupy a
  // single page (see sliceCanvasIntoJpegChunks's own comment for why a
  // single oversized image silently loses content past one page).
  if (detailsChunks && detailsChunks.length) {
    const imgWpt = contentW;
    detailsChunks.forEach((chunk, i) => {
      const chunkHpt = imgWpt * (chunk.h / chunk.w);
      // A chunk was already cut to fit within one page's usable height,
      // so ensureSpace (move to a fresh page if the CURRENT page doesn't
      // have room) is always the right call here — never newPage()
      // unconditionally, which would needlessly strand a chunk alone on
      // its own page when it would actually fit on the current one.
      ensureSpace(chunkHpt);
      const resName = addImageToCurrentPage(chunk.bytes, chunk.w, chunk.h);
      const imgTopY = y;
      const imgBottomY = imgTopY - chunkHpt;
      currentPage().body += `q ${imgWpt.toFixed(2)} 0 0 ${chunkHpt.toFixed(2)} ${margin} ${imgBottomY.toFixed(2)} cm ${resName} Do Q\n`;
      y = imgBottomY - (i === detailsChunks.length - 1 ? 22 : 0);
    });
  }

  // --- Yarn / Needle / Gauge (optional; blank fields are simply omitted) ---
  // Sits below the rich-text Pattern Details block and above the chart.
  // No heading is printed above these either, per explicit request —
  // same treatment as the rich-text block above it.
  const detailsFields = [
    yarn && yarn.trim() ? ['Yarn', yarn.trim()] : null,
    needle && needle.trim() ? ['Needle Size', needle.trim()] : null,
    gauge && gauge.trim() ? ['Gauge', gauge.trim()] : null,
  ].filter(Boolean);
  if (detailsFields.length > 0) {
    detailsFields.forEach(([label, value]) => {
      ensureSpace(lineHeight);
      currentPage().body += `BT /F2 ${fontSize} Tf 1 0 0 1 ${margin} ${y.toFixed(2)} Tm (${pdfEscapeText(label + ':')}) Tj ET\n`;
      const labelWidthPt = (label.length + 1) * fontSize * 0.55 + 8;
      currentPage().body += `BT /F1 ${fontSize} Tf 1 0 0 1 ${(margin + labelWidthPt).toFixed(2)} ${y.toFixed(2)} Tm (${pdfEscapeText(value)}) Tj ET\n`;
      y -= lineHeight;
    });
    y -= 12;
  }

  // --- Chart image ---
  // Never stretched to fill the page width the way it previously always
  // was (imgWpt = contentW unconditionally, regardless of the chart's own
  // proportions) — only shrunk if it wouldn't otherwise fit, never
  // enlarged past its natural size. "Natural size" is 1 canvas pixel = 1
  // PDF point, i.e. jpegW/jpegH divided back down by EXPORT_RASTER_SCALE
  // (the factor they were rasterized up by), so a chart prints at the
  // same size it appears on-screen in the app at 100% zoom unless that's
  // too big for the page, matching the request to shrink-to-fit rather
  // than stretch-to-fit.
  if (jpegBytes && jpegW && jpegH) {
    if (chartHeading && chartHeading.trim()) {
      ensureSpace(20);
      writeText(margin, y, chartHeading.trim(), '/F2', SECTION_HEADING_SIZE);
      y -= 24;
    }
    const naturalWpt = jpegW / EXPORT_RASTER_SCALE;
    const naturalHpt = jpegH / EXPORT_RASTER_SCALE;
    // A FRESH page's full usable height, not the current page's remaining
    // space — this is what decides whether the chart will ever need
    // shrinking at all, independent of where the cursor happens to be
    // right now (ensureSpace below handles starting a new page if the
    // current one doesn't have room for the chart at whatever size this
    // computes).
    const pageUsableH = pageH - margin - bodyBottom;
    const widthScale = naturalWpt > contentW ? contentW / naturalWpt : 1;
    const heightScale = naturalHpt > pageUsableH ? pageUsableH / naturalHpt : 1;
    const fitScale = Math.min(widthScale, heightScale, 1);
    const imgWpt = naturalWpt * fitScale;
    const imgHpt = naturalHpt * fitScale;
    ensureSpace(imgHpt);
    const resName = addImageToCurrentPage(jpegBytes, jpegW, jpegH);
    const imgTopY = y;
    const imgBottomY = imgTopY - imgHpt;
    currentPage().body += `q ${imgWpt.toFixed(2)} 0 0 ${imgHpt.toFixed(2)} ${margin} ${imgBottomY.toFixed(2)} cm ${resName} Do Q\n`;
    y = imgBottomY - 22;
  }

  // --- Abbreviations (renamed from "Stitch Legend"; same per-stitch
  //     symbol thumbnail + abbreviation + full name as before, now
  //     flowing through the shared cursor instead of its own dedicated
  //     pages, and placed above Instructions per the new ordering) ---
  if (legend && legend.length) {
    const rowH = 44, thumbSize = 40, textX = margin + thumbSize + 14;
    const legendFontSize = 11;
    if (abbrHeading && abbrHeading.trim()) {
      ensureSpace(20);
      writeText(margin, y, abbrHeading.trim(), '/F2', SECTION_HEADING_SIZE);
      y -= 30;
    }
    legend.forEach(entry => {
      ensureSpace(rowH);
      const resName = addImageToCurrentPage(entry.jpegBytes, entry.jpegW, entry.jpegH);
      const imgY = y - thumbSize + 8;
      currentPage().body += `q ${thumbSize} 0 0 ${thumbSize} ${margin} ${imgY.toFixed(2)} cm ${resName} Do Q\n`;
      const textY = y - thumbSize / 2 - 2;
      currentPage().body += `BT /F2 ${legendFontSize} Tf 1 0 0 1 ${textX} ${textY.toFixed(2)} Tm (${pdfEscapeText(entry.abbr)}) Tj ET\n`;
      const abbrWidthPt = entry.abbr.length * legendFontSize * 0.55 + 10;
      currentPage().body += `BT /F1 ${legendFontSize} Tf 1 0 0 1 ${(textX + abbrWidthPt).toFixed(2)} ${textY.toFixed(2)} Tm (- ${pdfEscapeText(entry.fullName)}) Tj ET\n`;
      y -= rowH;
    });
    y -= 8;
  }

  // --- Instructions ---
  if (instructionLines && instructionLines.length) {
    if (instructionsHeading && instructionsHeading.trim()) {
      ensureSpace(20);
      writeText(margin, y, instructionsHeading.trim(), '/F2', SECTION_HEADING_SIZE);
      y -= 24;
    }
    const wrapped = [];
    instructionLines.forEach(line => wrapPdfLine(line, contentW, fontSize).forEach(l => wrapped.push(l)));
    wrapped.forEach(line => {
      ensureSpace(lineHeight);
      currentPage().body += `BT /F1 ${fontSize} Tf 1 0 0 1 ${margin} ${y.toFixed(2)} Tm (${pdfEscapeText(line)}) Tj ET\n`;
      y -= lineHeight;
    });
  }

  /* Footer watermark: small, centered text near the bottom of EVERY
     page — added last, after pagination is fully resolved, so it's
     independent of how many pages the content above ended up needing.
     Uses the italic base-14 font purely for visual distinction from the
     body text; centering is approximated the same way column widths are
     approximated elsewhere in this file (no real text-metrics table
     available for a hand-built PDF), which is adequate for a short
     watermark string. */
  if (watermarkText && watermarkText.trim()) {
    const wm = watermarkText.trim();
    const wmFontSize = 9;
    const approxWidth = wm.length * wmFontSize * 0.5;
    const wmX = Math.max(margin, (pageW - approxWidth) / 2);
    const wmY = margin - 8;
    pageStates.forEach(page => {
      page.body += `BT /F3 ${wmFontSize} Tf 1 0 0 1 ${wmX.toFixed(2)} ${wmY.toFixed(2)} Tm (${pdfEscapeText(wm)}) Tj ET\n`;
    });
  }

  const pageNums = pageStates.map(page => {
    page.body += 'Q';
    const contentObjNum = pdf.addObject(() => streamBytes(page.body));
    const xObjEntries = page.images.map(img => `${img.name} ${img.objNum} 0 R`).join(' ');
    const resources = xObjEntries
      ? `/Resources << /Font << /F1 ${fontRegNum} 0 R /F2 ${fontBoldNum} 0 R /F3 ${fontItalicNum} 0 R >> /XObject << ${xObjEntries} >> >>`
      : `/Resources << /Font << /F1 ${fontRegNum} 0 R /F2 ${fontBoldNum} 0 R /F3 ${fontItalicNum} 0 R >> >>`;
    return pdf.addObject(() => strBytes(
      `<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 ${pageW} ${pageH}] ${resources} /Contents ${contentObjNum} 0 R >>`
    ));
  });

  if (onPages) onPages(pageStates);

  pdf.objects[catalogNum - 1] = () => strBytes(`<< /Type /Catalog /Pages ${pagesNum} 0 R >>`);
  pdf.objects[pagesNum - 1] = () => strBytes(`<< /Type /Pages /Kids [ ${pageNums.map(n => n + ' 0 R').join(' ')} ] /Count ${pageNums.length} >>`);

  return pdf.build();
}
