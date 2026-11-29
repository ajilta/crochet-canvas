import { sanitizeRichHtml } from '../utils/richText.js';

/* Rasterizes the rich-text editor's live DOM node to a canvas by cloning
   its rendered HTML into an SVG <foreignObject> and loading that SVG as an
   <img> — the same data-URI-SVG-to-canvas technique rasterizeSvgToCanvas
   already uses for the stitch chart itself, just wrapping arbitrary HTML
   instead of hand-built SVG markup. This is what lets the PDF reproduce
   the editor's actual formatting (headings, bold/italic, lists, inline
   images) exactly as typed, without this file's hand-rolled PDF writer
   needing to understand rich text at all — it only ever places one more
   JPEG image block, same as the chart and the legend thumbnails.
   Returns null if there's no real content to rasterize (empty or
   whitespace-only editor), so callers can skip the block entirely rather
   than embedding a blank image. */
/* Canvas tainting (SecurityError on toBlob/toDataURL) is the actual cause
   PDF export started failing after this rich-text block was added. An SVG
   referenced via a plain data: URI is NOT supposed to taint the canvas in
   any current browser — but that guarantee stops applying once the SVG's
   foreignObject contains its own nested <img> (an uploaded photo), which
   several browsers/versions (Chromium on some Android builds among them)
   still taint defensively, even when that nested image is itself a data:
   URI. Rather than depend on that inconsistent cross-browser behavior at
   all, uploaded images are stripped out of the HTML before it goes into
   the foreignObject (replaced with an equal-sized placeholder <div> so
   the text layout and measured height are unaffected), rasterized to the
   canvas as a separate, ordinary drawImage() call instead — a canvas
   never taints from drawing a plain data:-URI <img> directly, only from
   one reached through particular foreignObject/cross-origin paths. Every
   image's on-page position is captured from the SAME probe element used
   for height measurement, so this two-pass approach still composites
   each photo back at the exact spot it appeared while typing. */
export function rasterizeHtmlToCanvas(html, cssWidth, scale) {
  // Rebuilt as well-formed XHTML with only supported tags and embedded
  // images — see sanitizeRichHtml. Also cleans content typed/pasted before this fix.
  html = sanitizeRichHtml(html, true);
  const plain = String(html || '').replace(/<[^>]+>/g, '').trim();
  const hasImg = /<img\b/i.test(html || '');
  if (!plain && !hasImg) return Promise.resolve(null);

  // Explicit list-style-type/display rather than relying on the browser's
  // UA-default styling for ul/ol/li, same reasoning as the live editor's
  // own .rte-editable rules below — this block currently renders correctly
  // because it runs in an isolated SVG foreignObject with no competing
  // page-level CSS reset to fight against, but that isolation isn't
  // guaranteed to stay true, so it shouldn't depend on an implicit default.
  const sharedStyle = `
    h1{font-size:1.5em;font-weight:700;margin:0.4em 0;}
    h2{font-size:1.25em;font-weight:700;margin:0.4em 0;}
    h3{font-size:1.1em;font-weight:700;margin:0.4em 0;}
    p{margin:0.4em 0;}
    ul{margin:0.4em 0;padding-left:1.4em;list-style-type:disc;list-style-position:outside;}
    ol{margin:0.4em 0;padding-left:1.4em;list-style-type:decimal;list-style-position:outside;}
    li{display:list-item;}
    img{max-width:100%;height:auto;display:block;margin:0.4em 0;}
  `;

  // Height AND each image's on-page rect are measured from one temporary
  // offscreen element at the same width the PDF block will render at.
  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.left = '-99999px';
  probe.style.top = '0';
  probe.style.width = cssWidth + 'px';
  probe.style.fontSize = '13px';
  probe.style.lineHeight = '1.5';
  probe.style.fontFamily = 'sans-serif';
  probe.style.color = '#1c1c1c';
  probe.innerHTML = `<style>${sharedStyle}</style>` + html;
  document.body.appendChild(probe);
  const cssHeight = Math.max(20, probe.scrollHeight);
  const probeRect = probe.getBoundingClientRect();
  const probeImgs = Array.from(probe.querySelectorAll('img'));
  const imagePlacements = probeImgs.map(imgEl => {
    const r = imgEl.getBoundingClientRect();
    return {
      src: imgEl.getAttribute('src') || '',
      x: r.left - probeRect.left, y: r.top - probeRect.top,
      w: r.width, h: r.height,
    };
  });
  document.body.removeChild(probe);

  // Text-only HTML for the foreignObject: each <img> becomes a placeholder
  // <div> matching that SAME image's own measured height (not a bare 1px
  // div) — everything below an image in the document flow needs to land
  // at the same vertical position in this text-only pass as it did in the
  // original probe measurement, or imagePlacements' saved y-coordinates
  // (and the content that follows them) would drift out of sync. Width is
  // intentionally left to the placeholder's own 100% block width rather
  // than copied from the image, since only height affects where
  // subsequent flow content lands.
  let imgIdx = 0;
  const textOnlyHtml = html.replace(/<img\b[^>]*>/gi, () => {
    const h = imagePlacements[imgIdx] ? imagePlacements[imgIdx].h : 0;
    imgIdx++;
    return `<div style="display:block;margin:0.4em 0;height:${Math.max(1, h)}px;"></div>`;
  });

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${cssWidth}" height="${cssHeight}">
    <foreignObject x="0" y="0" width="${cssWidth}" height="${cssHeight}">
      <div xmlns="http://www.w3.org/1999/xhtml" style="width:${cssWidth}px;font-size:13px;line-height:1.5;font-family:sans-serif;color:#1c1c1c;background:#ffffff;">
        <style>${sharedStyle}</style>
        ${textOnlyHtml}
      </div>
    </foreignObject>
  </svg>`;

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) { resolve(null); return; }
      const im = new Image();
      im.onload = () => resolve(im);
      // A broken/undecodable image is skipped (resolved as null) rather
      // than failing the whole export over one bad embedded photo.
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  return new Promise((resolve, reject) => {
    const textImg = new Image();
    const svgDataUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
    textImg.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(cssWidth * scale);
        canvas.height = Math.round(cssHeight * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(textImg, 0, 0, canvas.width, canvas.height);

        const loaded = await Promise.all(imagePlacements.map(p => loadImage(p.src)));
        loaded.forEach((im, i) => {
          if (!im) return;
          const p = imagePlacements[i];
          ctx.drawImage(im, p.x * scale, p.y * scale, p.w * scale, p.h * scale);
        });

        resolve(canvas);
      } catch (e) {
        reject(e);
      }
    };
    textImg.onerror = () => reject(new Error('Pattern details could not be rendered'));
    textImg.src = svgDataUri;
  });
}
