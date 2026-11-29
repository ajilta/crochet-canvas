import { CANVAS_DIMS, canvasDimsFor } from '../stitches/dimensions.js';
import { renderSymbol } from '../stitches/symbols.jsx';

/* ============================================================
   EXPORT: SVG STRING
   ============================================================ */
/* Escapes a value for safe use inside an XML/SVG attribute (double-quoted).
   Every value embedded in the hand-built SVG strings below is
   user-influenced (stitch colour, text-stitch content, watermark text —
   all reachable via "Import JSON", which accepts arbitrary hand-edited
   files) so nothing here can be trusted to already be attribute-safe. */
function escXmlAttr(v) {
  return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* Escapes a value for safe use as XML/SVG element text content. */
export function escXmlText(v) {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function elementToSvgMarkup(el) {
  if (!el || !el.props) return '';
  const p = el.props;
  const t = p.transform ? ` transform="${escXmlAttr(p.transform)}"` : '';
  // Keeps stroke width visually constant in exported files regardless of
  // any scale() transform in the element's own `transform` attribute —
  // mirrors the vectorEffect prop applied to the equivalent on-canvas JSX
  // elements, so a stretched stitch's line thickness matches between the
  // live canvas and every exported format (SVG/PNG/JPG/PDF).
  const ve = ' vector-effect="non-scaling-stroke"';
  switch (el.type) {
    case 'g': {
      const kids = Array.isArray(p.children) ? p.children : (p.children ? [p.children] : []);
      return `<g${t}>${kids.map(elementToSvgMarkup).join('')}</g>`;
    }
    case 'line':
      return `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${escXmlAttr(p.stroke)}" stroke-width="${p.strokeWidth}" stroke-linecap="round"${t}${ve}/>`;
    case 'circle':
      return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" ${p.fill && p.fill !== 'none' ? `fill="${escXmlAttr(p.fill)}"` : 'fill="none"'} ${p.stroke ? `stroke="${escXmlAttr(p.stroke)}" stroke-width="${p.strokeWidth || 2}"` : ''}${t}/>`;
    case 'ellipse':
      return `<ellipse cx="${p.cx}" cy="${p.cy}" rx="${p.rx}" ry="${p.ry}" stroke="${escXmlAttr(p.stroke)}" stroke-width="${p.strokeWidth}" fill="none"${t}${ve}/>`;
    case 'path':
      return `<path d="${escXmlAttr(p.d)}" stroke="${escXmlAttr(p.stroke)}" stroke-width="${p.strokeWidth}" fill="none" stroke-linecap="round" stroke-linejoin="round"${t}${ve}/>`;
    case 'polyline':
      return `<polyline points="${escXmlAttr(p.points)}" stroke="${escXmlAttr(p.stroke)}" stroke-width="${p.strokeWidth}" fill="none" stroke-linecap="round" stroke-linejoin="round"${t}${ve}/>`;
    default:
      return '';
  }
}

function symbolToSvgMarkup(type, color, x, y, rotation, scaleX, scaleY, curve) {
  const isRealSize = !!CANVAS_DIMS[type];
  const els = renderSymbol(type, color, { curve, canvas: isRealSize });
  const inner = els.map(elementToSvgMarkup).join('');
  const tx = x, ty = y;
  if (isRealSize) {
    const { w, h } = canvasDimsFor(type);
    return `<g transform="translate(${tx} ${ty}) rotate(${rotation || 0}) scale(${scaleX || 1} ${scaleY || 1}) translate(${-w / 2} ${-h / 2})">${inner}</g>`;
  }
  return `<g transform="translate(${tx} ${ty}) rotate(${rotation || 0}) scale(${scaleX || 1} ${scaleY || 1}) translate(-19 -19)">${inner}</g>`;
}

/* Builds a small standalone SVG for a single stitch TYPE (not a placed
   item), centered and sized to comfortably fit that type's own natural
   footprint — used for the PDF legend, where each stitch used in the
   pattern gets a thumbnail of its symbol next to its abbreviation and
   full name. Reuses symbolToSvgMarkup so the legend's symbol is pixel-
   identical in shape to what's drawn on the canvas, just rasterized at
   a small fixed size rather than hand-translated into PDF path
   operators (which would risk drifting from the real traced shapes for
   symbols like puff/popcorn/fan that use curves, not just lines). */
export function legendSymbolSvgString(type, color) {
  const box = 40; // thumbnail box side length, in SVG px
  const dims = CANVAS_DIMS[type] ? canvasDimsFor(type) : { w: 38, h: 38 };
  const pad = 6; // margin so strokes near the symbol's own edge aren't clipped
  const avail = box - pad * 2;
  const scale = Math.min(avail / dims.w, avail / dims.h, 1);
  const cx = box / 2, cy = box / 2;
  const markup = symbolToSvgMarkup(type, color, cx, cy, 0, scale, scale, 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}"><rect width="${box}" height="${box}" fill="#ffffff"/>${markup}</svg>`;
}

/* Pulls out everything between an SVG file's opening and closing <svg>
   tags, for re-embedding as a nested <svg> inside the exported chart
   (see buildSvgString's customSvg case). A missing closing tag (a
   malformed or truncated file that still passed the sanitizer/size
   checks at import) falls back to an empty string rather than emitting
   broken markup into the export. */
function extractSvgInnerMarkup(svgMarkup) {
  const openEnd = svgMarkup.search(/<svg\b[^>]*>/i);
  if (openEnd === -1) return '';
  const afterOpenTag = svgMarkup.slice(svgMarkup.indexOf('>', openEnd) + 1);
  const closeIdx = afterOpenTag.lastIndexOf('</svg>');
  if (closeIdx === -1) return '';
  return afterOpenTag.slice(0, closeIdx);
}

/* ============================================================
   TEXT LABELS
   On the canvas a label is a box centred on its (x, y) point. Exports and
   previews have to put the same glyphs in the same place, so they share the
   canvas's font stack and these measurements: the label's width/height, and
   how far below the box's centre its text baseline sits (SVG <text> is
   positioned by baseline, not by box centre; leaving that out shifted every
   exported label up and, with the default left alignment, right as well,
   pushing labels near the right edge off the page).
   ============================================================ */
export const TEXT_FONT_STACK = "'Segoe UI', system-ui, sans-serif";

let _textMeasureCtx = null;

const _textMeasureCache = new Map();

/* Preferred measurement: lay the label out in a hidden element styled exactly
   like the canvas label (same font stack, size, 2px padding, no wrapping,
   normal line height) and read the result back. The browser's own layout
   decides the box size AND where the baseline falls inside it, including
   fallback fonts for other scripts (Malayalam, Devanagari, CJK, symbols) that
   make a line taller than the main font alone would. Canvas measureText only
   reports the main font's metrics, so it can drift from what is on screen. */
function measureLabelInDom(str, fs) {
  if (typeof document === 'undefined' || !document.body) return null;
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;white-space:nowrap;padding:2px;line-height:normal;font-size:${fs}px;font-family:${TEXT_FONT_STACK};`;
  const textEl = document.createElement('span');
  textEl.textContent = str;
  // Zero-size inline-block: its bottom edge sits exactly on the text baseline.
  const baselineMark = document.createElement('span');
  baselineMark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
  host.appendChild(textEl);
  host.appendChild(baselineMark);
  document.body.appendChild(host);
  try {
    const hr = host.getBoundingClientRect();
    const tr = textEl.getBoundingClientRect();
    const br = baselineMark.getBoundingClientRect();
    if (!(hr.height > 0) || (str.trim() && !(tr.width > 0))) return null; // no layout (hidden page / test DOM)
    return { w: tr.width, h: hr.height - 4, shift: (br.bottom - hr.top) - hr.height / 2 };
  } finally {
    document.body.removeChild(host);
  }
}

export function measureTextLabel(content, fontSize) {
  const fs = fontSize || 16;
  const str = String(content == null ? '' : content);
  const cacheKey = fs + '|' + str;
  const hit = _textMeasureCache.get(cacheKey);
  if (hit) return hit;
  let w = str.length * fs * 0.55;      // fallbacks when nothing can be measured
  let h = fs * 1.2;
  let shift = fs * 0.35;
  let measured = false;
  try {
    const dom = measureLabelInDom(str, fs);
    if (dom) { w = dom.w; h = dom.h; shift = dom.shift; measured = true; }
  } catch (e) { /* fall through to the canvas measurement */ }
  if (!measured) {
    try {
      if (!_textMeasureCtx && typeof document !== 'undefined') _textMeasureCtx = document.createElement('canvas').getContext('2d');
      if (_textMeasureCtx) {
        _textMeasureCtx.font = `${fs}px ${TEXT_FONT_STACK}`;
        const m = _textMeasureCtx.measureText(str);
        w = m.width;
        if (m.fontBoundingBoxAscent !== undefined && m.fontBoundingBoxDescent !== undefined) {
          h = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
          shift = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
          measured = true;
        }
      }
    } catch (e) { /* no canvas support: keep the estimates */ }
  }
  const result = { w, h, shift };
  if (measured) { // only cache real measurements, never the rough estimates
    if (_textMeasureCache.size > 500) _textMeasureCache.clear();
    _textMeasureCache.set(cacheKey, result);
  }
  return result;
}

/* Half-width / half-height of an item's footprint on the canvas, rotation
   included. Text uses its measured box plus the canvas label's 2px padding. */
export function itemHalfExtent(it, minFontSize) {
  let w, h;
  if (it.type === 'text') {
    // minFontSize (optional) lets a shrunken preview account for labels it
    // draws larger than true scale to stay legible.
    const m = measureTextLabel(it.content, Math.max(it.fontSize || 16, minFontSize || 0));
    w = m.w + 4; h = m.h + 4;
  } else {
    const d = canvasDimsFor(it.type, it);
    w = d.w * (it.scaleX || 1); h = d.h * (it.scaleY || 1);
  }
  const a = ((it.rotation || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
  return { hw: (w * c + h * sn) / 2, hh: (w * sn + h * c) / 2 };
}

/* The area an export covers: the whole canvas, grown only as far as needed to
   include every item's real footprint (label text measured and rotated, stitch
   size and rotation). Items near or past a canvas edge used to be cut off in
   every export (SVG, PNG, JPG, PDF) even though the screen showed them in
   full; when everything is inside the canvas this is exactly the canvas. */
export function exportBounds(items, canvasW, canvasH) {
  const MARGIN = 4;
  let x0 = 0, y0 = 0, x1 = canvasW, y1 = canvasH;
  (items || []).forEach(it => {
    const e = itemHalfExtent(it);
    if (it.x - e.hw < x0) x0 = Math.floor(it.x - e.hw - MARGIN);
    if (it.y - e.hh < y0) y0 = Math.floor(it.y - e.hh - MARGIN);
    if (it.x + e.hw > x1) x1 = Math.ceil(it.x + e.hw + MARGIN);
    if (it.y + e.hh > y1) y1 = Math.ceil(it.y + e.hh + MARGIN);
  });
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function buildSvgString(items, canvasW, canvasH, watermark) {
  const bounds = exportBounds(items, canvasW, canvasH);
  let body = '';
  items.forEach(it => {
    if (it.type === 'text') {
      // Centred on (x, y) like the canvas label: middle-anchored, baseline dropped
      // by the measured offset, rotated about the same centre point.
      const tm = measureTextLabel(it.content, it.fontSize);
      body += `<text x="${it.x}" y="${it.y + tm.shift}" text-anchor="middle" font-size="${it.fontSize || 16}" fill="${escXmlAttr(it.color || '#1c1c1c')}" font-family="${TEXT_FONT_STACK}" transform="rotate(${it.rotation || 0} ${it.x} ${it.y})">${escXmlText(it.content || '')}</text>`;
    } else if (it.type === 'customSvg') {
      const cdims = canvasDimsFor('customSvg', it);
      const cw = cdims.w * (it.scaleX || 1), ch = cdims.h * (it.scaleY || 1);
      const inner = extractSvgInnerMarkup(it.svgMarkup);
      body += `<g transform="translate(${it.x - cw / 2} ${it.y - ch / 2}) rotate(${it.rotation || 0} ${cw / 2} ${ch / 2})"><svg width="${cw}" height="${ch}" viewBox="${escXmlAttr(it.svgViewBox || `0 0 ${cdims.w} ${cdims.h}`)}">${inner}</svg></g>`;
    } else {
      body += symbolToSvgMarkup(it.type, it.color || '#1c1c1c', it.x, it.y, it.rotation, it.scaleX, it.scaleY, it.curve);
    }
  });
  let wm = '';
  if (watermark && watermark.text) {
    wm = `<text x="${canvasW / 2}" y="${canvasH / 2}" font-size="42" fill="#000000" fill-opacity="${(watermark.opacity || 15) / 100}" font-family="sans-serif" text-anchor="middle" transform="rotate(-30 ${canvasW / 2} ${canvasH / 2})">${escXmlText(watermark.text || '')}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.w}" height="${bounds.h}" viewBox="${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}"><rect x="${bounds.x}" y="${bounds.y}" width="${bounds.w}" height="${bounds.h}" fill="#ffffff"/>${body}${wm}</svg>`;
}
