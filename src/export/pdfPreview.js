import { WINANSI_HIGH_MAP } from './pdf';

/* ============================================================
   CHART PREVIEW
   ============================================================ */
/* ============================================================
   PDF PAGE PREVIEW RENDERER
   Phones (and sandboxed iframes) can't display a PDF inline, so the
   preview doesn't show the PDF file itself — it redraws the exact same
   page content buildPatternPdf just laid out (text lines + image blocks,
   same coordinates) onto canvases and returns one JPEG data URL per
   page, shown as plain <img>s. Only the handful of operators this
   file's own PDF writer emits are interpreted (BT/Tf/Tm/Tj/ET text and
   q/cm/Do image placement), so it can't drift from the real layout.
   ============================================================ */
const WINANSI_REVERSE = (() => { const m = {}; Object.keys(WINANSI_HIGH_MAP).forEach(k => { m[WINANSI_HIGH_MAP[k]] = String.fromCharCode(Number(k)); }); return m; })();

function pdfStringToDisplay(s) {
  const unescaped = s.replace(/\\([()\\])/g, '$1');
  let out = '';
  for (let i = 0; i < unescaped.length; i++) {
    const c = unescaped.charCodeAt(i);
    out += WINANSI_REVERSE[c] !== undefined ? WINANSI_REVERSE[c] : unescaped[i];
  }
  return out;
}

// scale: pixels per PDF point. 1.5 suits the on-screen preview; printing uses a higher value.
export async function renderPdfPagesToDataUrls(pageStates, scale = 1.5) {
  const PAGE_W = 612, PAGE_H = 792, SCALE = scale;
  const FONTS = { '/F1': '', '/F2': 'bold ', '/F3': 'italic ' };
  // Decodes the JPEG without creating a blob: URL for an <img> — hosts that
  // restrict img-src (sandboxed artifact frames) can refuse blob: images
  // while allowing data: ones, which silently dropped every embedded image
  // (e.g. the pattern-details block) from the preview. createImageBitmap
  // needs no URL at all; the data: URI path is the fallback.
  const loadImg = async (bytes) => {
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(blob); } catch (e) { /* fall through */ }
    }
    return new Promise(resolve => {
      const r = new FileReader();
      r.onload = () => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => resolve(null);
        im.src = r.result;
      };
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  };
  const out = [];
  for (const page of pageStates) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(PAGE_W * SCALE); canvas.height = Math.round(PAGE_H * SCALE);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000'; ctx.textBaseline = 'alphabetic';
    const imgByName = {};
    for (const im of page.images) imgByName[im.name] = await loadImg(im.bytes);
    for (const line of page.body.split('\n')) {
      let m = line.match(/^BT (\/F\d) ([\d.]+) Tf 1 0 0 1 (\S+) (\S+) Tm \((.*)\) Tj ET$/);
      if (m) {
        ctx.font = `${FONTS[m[1]] || ''}${parseFloat(m[2]) * SCALE}px Helvetica, Arial, 'Liberation Sans', 'Nimbus Sans', sans-serif`;
        ctx.fillText(pdfStringToDisplay(m[5]), parseFloat(m[3]) * SCALE, (PAGE_H - parseFloat(m[4])) * SCALE);
        continue;
      }
      m = line.match(/^q (\S+) 0 0 (\S+) (\S+) (\S+) cm (\/Im\d+) Do Q$/);
      if (m && imgByName[m[5]]) {
        const w = parseFloat(m[1]), h = parseFloat(m[2]), x = parseFloat(m[3]), y = parseFloat(m[4]);
        ctx.drawImage(imgByName[m[5]], x * SCALE, (PAGE_H - y - h) * SCALE, w * SCALE, h * SCALE);
      }
    }
    out.push(canvas.toDataURL('image/jpeg', 0.88));
  }
  return out;
}
