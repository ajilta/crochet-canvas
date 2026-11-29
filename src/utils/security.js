import { uid } from './helpers.js';
import { isKnownStitchType } from '../stitches/definitions.js';
import { svgToDataUri } from './files.js';

/* What an import scan found. Each note is a short, person-readable category
   (see securityWarning); nothing here is stored. */
export function newSecurityReport() { return { notes: new Set() }; }

const SEC_CODE = 'program code (scripts or event handlers)';

const SEC_LINKS = 'links to outside resources';

const SEC_OBJECTS = 'embedded objects or frames';

const SEC_VALUES = 'invalid or out-of-range stitch values';

const SEC_BOMB = 'content built to overload the browser';

export function securityWarning(report) {
  return 'This file contains content that isn\u2019t safe or isn\u2019t normal for this app: ' + Array.from(report.notes).join('; ') +
    '. It may not have come from this app, so only continue if you trust where it came from. The unsafe parts will be removed.';
}

const SAFE_ID = /^[\w.-]{1,80}$/;

const SAFE_COLOR = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/;

const ITEM_NUM_LIMITS = {
  x: [-100000, 100000, 0], y: [-100000, 100000, 0], rotation: [-3600, 3600, 0],
  scaleX: [0.05, 20, 1], scaleY: [0.05, 20, 1], curve: [-15, 15, 0], fontSize: [4, 300, 16],
};

/* Rebuilds one saved/imported item from checked values only. Numbers are
   forced to finite values inside sensible ranges, colours must be a hex or
   plain colour name, ids/labels must be simple strings, and unknown fields
   are kept only if they are small primitives. This matters because these
   values are written straight into exported SVG/PDF text: a crafted file
   could otherwise inject markup (e.g. an onload attribute) into an export. */
function cleanStitchItem(it, report) {
  const flag = (m) => { if (report) report.notes.add(m); };
  const out = {};
  const rawId = it.id;
  out.id = (typeof rawId === 'string' || typeof rawId === 'number') && SAFE_ID.test(String(rawId)) ? String(rawId) : (flag(SEC_VALUES), uid());
  out.type = it.type;
  Object.keys(ITEM_NUM_LIMITS).forEach(k => {
    if (it[k] === undefined) return;
    const [lo, hi, dflt] = ITEM_NUM_LIMITS[k];
    const v = it[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) { flag(SEC_VALUES); out[k] = dflt; return; }
    if (v < lo || v > hi) flag(SEC_VALUES);
    out[k] = Math.min(hi, Math.max(lo, v));
  });
  if (it.color !== undefined) {
    if (typeof it.color === 'string' && SAFE_COLOR.test(it.color)) out.color = it.color; else flag(SEC_VALUES);
  }
  if (it.content !== undefined) { if (typeof it.content === 'string') out.content = it.content.slice(0, 500); else flag(SEC_VALUES); }
  if (it.name !== undefined) { if (typeof it.name === 'string') out.name = it.name.slice(0, 80); else flag(SEC_VALUES); }
  ['ringId', 'lineId'].forEach(k => {
    if (it[k] === undefined || it[k] === null) return;
    if ((typeof it[k] === 'string' || typeof it[k] === 'number') && SAFE_ID.test(String(it[k]))) out[k] = String(it[k]); else flag(SEC_VALUES);
  });
  const HANDLED = new Set(['id', 'type', 'color', 'content', 'name', 'ringId', 'lineId', 'svgMarkup', 'svgDataUri', 'svgW', 'svgH', 'svgViewBox', ...Object.keys(ITEM_NUM_LIMITS)]);
  Object.keys(it).forEach(k => {
    if (HANDLED.has(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') return;
    const v = it[k];
    if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(1e6, Math.max(-1e6, v));
    else if (typeof v === 'string' && /^[\w .:#,-]{0,120}$/.test(v)) out[k] = v;
    else if (v === null) out[k] = null;
    else flag(SEC_VALUES);
  });
  return out;
}

/* Keeps only items this app can draw, each rebuilt from checked values
   (cleanStitchItem). customSvg items carry their own markup, so that is
   re-sanitized too and the data URI rebuilt from it, rather than trusting
   what a saved/imported file says. Pass a report (newSecurityReport) to
   learn whether anything unsafe was found and removed. */
export function sanitizeLoadedItems(items, report) {
  const out = [];
  const list = Array.isArray(items) ? items : [];
  if (list.length > 20000) { if (report) report.notes.add(SEC_BOMB); list.length = 20000; }
  list.forEach(it => {
    if (!it || typeof it !== 'object' || !it.id || !it.type || !isKnownStitchType(it.type)) return;
    const clean = cleanStitchItem(it, report);
    if (it.type !== 'customSvg') { out.push(clean); return; }
    const markup = sanitizeImportedSvgMarkup(it.svgMarkup, report);
    if (!markup) return; // markup unusable or unsafe: drop the item
    const num = (v, d) => (Number.isFinite(+v) && +v > 0 && +v <= 5000 ? +v : d);
    const vb = typeof it.svgViewBox === 'string' && /^[-\d.eE\s,]+$/.test(it.svgViewBox) ? it.svgViewBox.trim() : '';
    const svgW = num(it.svgW, 60), svgH = num(it.svgH, 60);
    out.push({
      ...clean,
      svgMarkup: markup,
      svgDataUri: svgToDataUri(markup),
      svgW, svgH,
      svgViewBox: vb || `0 0 ${svgW} ${svgH}`,
    });
  });
  return out;
}

/* A library entry from an imported file, rebuilt the same way. */
export function cleanLibraryEntry(l, report) {
  if (!l || typeof l !== 'object' || typeof l.id !== 'string' && typeof l.id !== 'number') return null;
  const id = SAFE_ID.test(String(l.id)) ? String(l.id) : uid();
  return {
    id,
    name: typeof l.name === 'string' ? l.name.slice(0, 80) : 'Imported pattern',
    items: sanitizeLoadedItems(l.items, report),
    startStId: typeof l.startStId === 'string' && SAFE_ID.test(l.startStId) ? l.startStId : null,
    instructionsText: typeof l.instructionsText === 'string' ? l.instructionsText.slice(0, 20000) : null,
    date: typeof l.date === 'string' && l.date.length <= 40 ? l.date : new Date().toISOString(),
  };
}

/* Allowlist SVG sanitizer for imported files (and for customSvg items read
   back from saved/imported pattern files). The file is PARSED with
   DOMParser (so entity tricks such as "java&#115;cript:" are decoded before
   they are checked), then rebuilt from an allowlist of drawing elements:
     - Elements not on the list are removed with their contents (script,
       foreignObject, iframe, object, embed, animate/set, audio, video,
       metadata, ...); <a> and <switch> are unwrapped, their children kept.
     - Attributes: on* handlers removed; href / xlink:href kept only when
       they point inside the document (#id), or, on <image>, to an embedded
       png/jpeg/gif/webp data URI; any url(...) in an attribute or in CSS
       must be #id or an embedded image, otherwise it becomes `none`;
       "javascript:" / "vbscript:" values are removed.
     - <style> text and style="" attributes lose @import, expression(),
       behavior and non-local url(...) references.
     - DOCTYPE with entity declarations is refused (entity expansion).
   Returns the cleaned markup, or '' when the file is not usable/safe SVG.
   The canvas draws imported SVGs through <img>, which never runs script;
   this exists so exported SVG/PDF files and saved patterns are clean too. */
const SVG_ALLOWED_TAGS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'rect', 'circle', 'ellipse', 'line',
  'polyline', 'polygon', 'text', 'tspan', 'textpath', 'title', 'desc', 'style', 'image',
  'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'pattern', 'marker',
  'filter', 'fegaussianblur', 'feoffset', 'feblend', 'fecolormatrix', 'fecomposite',
  'feflood', 'femerge', 'femergenode', 'fedropshadow', 'fecomponenttransfer',
  'fefunca', 'fefuncr', 'fefuncg', 'fefuncb', 'femorphology', 'feturbulence',
]);

const SVG_UNWRAP_TAGS = new Set(['a', 'switch']);

const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]*$/i;

function cleanSvgCss(css, report) {
  const flag = (m) => { if (report) report.notes.add(m); };
  return String(css)
    .replace(/@import[^;]*;?/gi, () => { flag(SEC_LINKS); return ''; })
    .replace(/expression\s*\(/gi, () => { flag(SEC_CODE); return 'none('; })
    .replace(/behavio?r\s*:[^;}]*/gi, () => { flag(SEC_CODE); return ''; })
    .replace(/(java|vb)script\s*:/gi, () => { flag(SEC_CODE); return ''; })
    .replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (m, q, u) => {
      const v = u.trim();
      if (v.startsWith('#') || SAFE_DATA_IMAGE.test(v)) return m;
      flag(SEC_LINKS);
      return 'none';
    });
}

// Elements whose presence is a red flag (not just unneeded editor data).
const SVG_SUSPICIOUS_TAGS = new Set(['script', 'handler', 'listener']);

const SVG_OBJECT_TAGS = new Set(['foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'link', 'animate', 'animatemotion', 'animatetransform', 'set', 'form', 'input', 'meta']);

export function sanitizeImportedSvgMarkup(raw, report) {
  const flag = (m) => { if (report) report.notes.add(m); };
  let text = String(raw == null ? '' : raw);
  if (text.length > 5 * 1024 * 1024) { flag(SEC_BOMB); return ''; }
  if (/<!ENTITY/i.test(text)) { flag(SEC_BOMB); return ''; }
  text = text.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, '');
  // XML parsing needs the SVG namespace; many hand-made files omit it.
  text = text.replace(/<svg\b(?![^>]*\sxmlns\s*=)/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  let doc;
  try { doc = new DOMParser().parseFromString(text, 'image/svg+xml'); } catch (e) { return ''; }
  const root = doc && doc.documentElement;
  if (!root || doc.getElementsByTagName('parsererror').length || String(root.localName).toLowerCase() !== 'svg') return '';

  const cleanNode = (node) => {
    Array.from(node.childNodes).forEach(child => {
      if (child.nodeType === 3 || child.nodeType === 4) return; // text / CDATA
      if (child.nodeType !== 1) { node.removeChild(child); return; } // comments, PIs
      const tag = String(child.localName).toLowerCase();
      if (SVG_UNWRAP_TAGS.has(tag)) {
        cleanNode(child);
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        node.removeChild(child);
        return;
      }
      if (!SVG_ALLOWED_TAGS.has(tag)) {
        if (SVG_SUSPICIOUS_TAGS.has(tag)) flag(SEC_CODE);
        else if (SVG_OBJECT_TAGS.has(tag)) flag(SEC_OBJECTS);
        node.removeChild(child);
        return;
      }
      Array.from(child.attributes).forEach(attr => {
        const name = attr.name.toLowerCase();
        const val = String(attr.value);
        if (name.startsWith('on')) { flag(SEC_CODE); child.removeAttributeNode(attr); return; }
        if (name === 'href' || name.endsWith(':href')) {
          const v = val.trim();
          const ok = v.startsWith('#') || (tag === 'image' && SAFE_DATA_IMAGE.test(v));
          if (!ok) { flag(/^\s*(java|vb)script\s*:/i.test(v) ? SEC_CODE : SEC_LINKS); child.removeAttributeNode(attr); }
          return;
        }
        if (/^\s*(java|vb)script\s*:/i.test(val)) { flag(SEC_CODE); child.removeAttributeNode(attr); return; }
        if (name === 'style') { attr.value = cleanSvgCss(val, report); return; }
        if (/url\s*\(/i.test(val)) attr.value = cleanSvgCss(val, report);
      });
      if (tag === 'style') child.textContent = cleanSvgCss(child.textContent || '', report);
      cleanNode(child);
    });
  };
  cleanNode(root);
  // Attributes on the root itself get the same treatment.
  Array.from(root.attributes).forEach(attr => {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on')) { flag(SEC_CODE); root.removeAttributeNode(attr); }
    else if (name === 'href' || name.endsWith(':href')) { flag(SEC_LINKS); root.removeAttributeNode(attr); }
    else if (/^\s*(java|vb)script\s*:/i.test(String(attr.value))) { flag(SEC_CODE); root.removeAttributeNode(attr); }
    else if (name === 'style' || /url\s*\(/i.test(String(attr.value))) attr.value = cleanSvgCss(attr.value, report);
  });
  return new XMLSerializer().serializeToString(root);
}

/* Parses an SVG file's own natural width/height for sizing the resulting
   customSvg item on the canvas — checked in the order a browser itself
   would resolve intrinsic size: explicit width/height attributes first
   (stripping a trailing unit like "px" or "mm", which this app has no
   use for since everything on canvas is unitless), falling back to the
   viewBox's width/height when the file has one but no explicit size
   attributes (common for hand-authored or optimized SVGs). Returns null
   if neither is present/parseable, so the caller can fall back to a
   sensible default rather than produce a zero-size item. */
export function parseSvgNaturalSize(svgMarkup) {
  const widthMatch = svgMarkup.match(/<svg\b[^>]*\bwidth\s*=\s*["']([\d.]+)/i);
  const heightMatch = svgMarkup.match(/<svg\b[^>]*\bheight\s*=\s*["']([\d.]+)/i);
  if (widthMatch && heightMatch) {
    const w = parseFloat(widthMatch[1]), h = parseFloat(heightMatch[1]);
    if (w > 0 && h > 0) return { w, h };
  }
  const viewBoxMatch = svgMarkup.match(/<svg\b[^>]*\bviewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)/i);
  if (viewBoxMatch) {
    const w = parseFloat(viewBoxMatch[1]), h = parseFloat(viewBoxMatch[2]);
    if (w > 0 && h > 0) return { w, h };
  }
  return null;
}
