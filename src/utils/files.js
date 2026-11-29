/* Save-as file names. The extension is fixed by what is being saved and is
   never editable: the dialog shows it as plain text after the name box, the
   box holds only the base name, and the real file name is always
   base + extension. (JPG shows ".jpg"; a typed ".jpeg"/".jpg" at the end of
   the base name is dropped so it can't double up.) Characters that can't be
   in a file name are removed. */
export const FILE_EXT_BY_KIND = { SVG: '.svg', PNG: '.png', JPG: '.jpg', PDF: '.pdf', 'pattern file': '.crochet' };

export function stripTypedExtension(base, kind) {
  const ext = FILE_EXT_BY_KIND[kind];
  if (!ext) return String(base || '');
  const alt = kind === 'JPG' ? /\.(jpe?g)$/i : new RegExp(ext.replace('.', '\\.') + '$', 'i');
  return String(base || '').replace(alt, '');
}

export function ensureFileExtension(base, kind) {
  const ext = FILE_EXT_BY_KIND[kind] || '';
  let name = stripTypedExtension(String(base || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ''), kind).trim().replace(/[. ]+$/, '');
  if (!name) name = 'crochet-pattern';
  return name + ext;
}

/* Data URI an imported SVG is drawn from (<img> / <image> on the canvas). */
export function svgToDataUri(markup) {
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(markup)));
}
