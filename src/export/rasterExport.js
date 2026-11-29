/* ============================================================
   RASTER EXPORT (PNG / JPG)
   ============================================================ */
/* The live canvas renders each stitch's <svg> at its native size (1 SVG
   user unit = 1 CSS px), so on a HiDPI/Retina display the browser itself
   supersamples that content to the screen's real pixel density — e.g. at
   devicePixelRatio 2, a 2.2-unit stroke is actually drawn with about twice
   the physical sharpness/weight of the same stroke on a standard display.
   Exports were rasterized at a FIXED 2x scale regardless of the viewing
   device, so on any display denser than 2x (increasingly common — 3x
   phone screens, some Retina Macs report 2x but a screenshot capturing
   a scaled desktop can end up higher), the downloaded file's strokes
   read thinner relative to stitch spacing than what the person sees live
   on screen, even though PNG and JPG match each other exactly. Scaling
   exports by the actual devicePixelRatio (floored at 2, the previous
   fixed value, so exports never get worse than before on a standard
   1x display) makes "what downloads" consistently match "what's on
   screen" regardless of display density. */
export const EXPORT_RASTER_SCALE = Math.max(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

export function rasterizeSvgToCanvas(svgString, cssWidth, cssHeight, scale, bg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const svgDataUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(cssWidth * scale);
      canvas.height = Math.round(cssHeight * scale);
      const ctx = canvas.getContext('2d');
      if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    img.onerror = (e) => reject(e);
    img.src = svgDataUri;
  });
}

/* Splits one tall canvas into a list of {bytes, w, h} JPEG chunks, each at
   most maxChunkHeightPx tall (in the canvas's own pixel space, i.e.
   already scaled) — used so a long rasterized block (the rich-text
   Pattern Details section, potentially many pages of typed content) can
   flow across as many PDF pages as it needs, the same way plain PDF text
   already does via the page cursor, instead of being placed as one
   single oversized image XObject. A PDF image XObject is always drawn
   with one atomic `cm ... Do` operator — there is no "continue this
   image on the next page" primitive — so a block taller than one page
   that's rasterized as a single image either gets pushed whole onto a
   fresh page (leaving the previous page's remaining space empty) or, if
   it's STILL taller than a full page after that, has everything past the
   page's bottom edge silently never rendered at all, since PDF pages
   don't clip-and-wrap overflowing content the way a web page scrolls.
   Slicing into page-sized chunks up front and placing each as its own
   image (each gated through the normal ensureSpace/newPage cursor, same
   as every other section) avoids both failure modes entirely. */
export function sliceCanvasIntoJpegChunks(canvas, maxChunkHeightPx, quality, firstChunkHeightPx) {
  // The FIRST chunk, when this block starts partway down an already-
  // partially-used page (here, right after the title), needs to be
  // sized to whatever space is actually left on that page — not a full
  // page's height. Every slice after the first always starts at the top
  // of a fresh page (ensureSpace in buildPatternPdf only forces a new
  // page when a chunk doesn't fit; a first chunk correctly sized to the
  // remaining space always fits, so the second chunk onward genuinely
  // does start a new page), so those use the full maxChunkHeightPx.
  // Without this distinction, a first chunk pre-sized to a FULL page's
  // height can never fit in the leftover space after the title, so
  // ensureSpace pushes it to a fresh page anyway — leaving the original
  // page nearly empty, which was exactly the reported bug even after
  // the across-pages slicing itself was already working correctly.
  let offsetY = 0;
  let isFirst = true;
  const promises = [];
  while (offsetY < canvas.height) {
    const budget = isFirst && firstChunkHeightPx !== undefined ? firstChunkHeightPx : maxChunkHeightPx;
    const chunkH = Math.min(budget, canvas.height - offsetY);
    const chunkCanvas = document.createElement('canvas');
    chunkCanvas.width = canvas.width;
    chunkCanvas.height = chunkH;
    const ctx = chunkCanvas.getContext('2d');
    ctx.drawImage(canvas, 0, offsetY, canvas.width, chunkH, 0, 0, canvas.width, chunkH);
    const w = canvas.width, h = chunkH;
    promises.push(new Promise(resolve => {
      chunkCanvas.toBlob(blob => resolve({ blob, w, h }), 'image/jpeg', quality);
    }));
    offsetY += chunkH;
    isFirst = false;
  }
  return Promise.all(promises).then(results => Promise.all(
    results.map(async ({ blob, w, h }) => ({ bytes: new Uint8Array(await blob.arrayBuffer()), w, h }))
  ));
}
