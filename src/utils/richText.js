/* ============================================================
   RICH-TEXT SANITIZER
   Content pasted from a web page carries far more than the editor's
   own toolbar can produce: unclosed tags like <br>, &nbsp; entities,
   inline styles, remote <img src="https://..."> images, scripts, tables,
   Google-Docs-style <span style="font-weight:700"> bold, and so on. The
   PDF export wraps this HTML inside an SVG <foreignObject>, and SVG is
   parsed as strict XML — a single <br> or &nbsp; makes the whole SVG
   invalid, so loading it fails and the PDF can't be generated. A remote
   image would also taint the canvas (SecurityError on export).
   sanitizeRichHtml() rebuilds the content from scratch using only the
   tags the editor itself supports (p, h1-h3, ul/ol/li, b, i, u, br,
   font size, div, and data: images), converts bold/italic spans to
   b/i, drops everything else (scripts, styles, remote images), and —
   for export — serializes it as well-formed XHTML.
   ============================================================ */
const RICH_DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'TITLE', 'FORM', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'MATH']);

const RICH_KEEP = {
  P: 'p', H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3',
  UL: 'ul', OL: 'ol', LI: 'li', B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', DIV: 'div', FONT: 'font',
  BLOCKQUOTE: 'div', PRE: 'div', TABLE: 'div', THEAD: 'div', TBODY: 'div', TFOOT: 'div', TR: 'div', TD: 'div', TH: 'div', CAPTION: 'div',
  SECTION: 'div', ARTICLE: 'div', HEADER: 'div', FOOTER: 'div', MAIN: 'div', ASIDE: 'div', FIGURE: 'div', FIGCAPTION: 'div',
  DL: 'div', DT: 'div', DD: 'div', ADDRESS: 'div',
};

const XML_BAD_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

function convertRichNode(src, out, doc) {
  if (src.nodeType === 3) { out.appendChild(doc.createTextNode(src.nodeValue.replace(XML_BAD_CHARS, ''))); return; }
  if (src.nodeType !== 1) return;
  const tag = src.nodeName.toUpperCase();
  if (RICH_DROP.has(tag)) return;
  if (tag === 'IMG') {
    const srcAttr = src.getAttribute('src') || '';
    // Only embedded (data:) images survive. A remote https:// image can't
    // be loaded into the export canvas without tainting it.
    if (/^data:image\//i.test(srcAttr)) {
      const im = doc.createElement('img');
      im.setAttribute('src', srcAttr);
      out.appendChild(im);
    }
    return;
  }
  if (tag === 'BR') { out.appendChild(doc.createElement('br')); return; }
  let target = out;
  if (RICH_KEEP[tag]) {
    const el = doc.createElement(RICH_KEEP[tag]);
    if (tag === 'FONT') {
      const sz = src.getAttribute('size');
      if (sz && /^[1-7]$/.test(sz)) el.setAttribute('size', sz);
    }
    out.appendChild(el);
    target = el;
  } else if (tag === 'SPAN') {
    const st = src.style || {};
    const fw = String(st.fontWeight || '');
    const bold = fw === 'bold' || fw === 'bolder' || (/^\d+$/.test(fw) && parseInt(fw, 10) >= 600);
    const italic = st.fontStyle === 'italic';
    if (bold) { const b = doc.createElement('b'); target.appendChild(b); target = b; }
    if (italic) { const i = doc.createElement('i'); target.appendChild(i); target = i; }
  }
  // Anything else (a, code, label, etc.) is unwrapped: its text and
  // supported children are kept, the wrapper itself is dropped.
  Array.from(src.childNodes).forEach(n => convertRichNode(n, target, doc));
}

export function sanitizeRichHtml(html, asXhtml) {
  const src = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  Array.from(src.body.childNodes).forEach(n => convertRichNode(n, root, doc));
  if (!asXhtml) return root.innerHTML;
  const ser = new XMLSerializer();
  return Array.from(root.childNodes).map(n => ser.serializeToString(n)).join('');
}
