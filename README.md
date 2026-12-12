# Crochet Pattern Designer

A browser-based stitch chart designer for crochet patterns. Drag, draw or ring-place stitches on a canvas,
generate written instructions, and export to SVG / PNG / JPG / PDF or a protected `.crochet` pattern file.
Runs entirely in the browser — no backend, no accounts. Patterns auto-save to the browser's `localStorage`.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run lint       # catches undefined identifiers across modules
```

## Build

```bash
npm run build      # outputs a static site to dist/
npm run preview    # serve dist/ locally to check the production build
```

`dist/` is plain static files with relative asset paths, so it can be uploaded to any web host,
in the site root or a sub-folder (e.g. `yourblog.com/tools/crochet/`).

## Self-deploy options

**1. Any static host** — upload the contents of `dist/` (shared hosting, Netlify, Cloudflare Pages, S3, …).

**2. Docker (nginx)**

```bash
docker compose up -d --build     # http://localhost:8080
# or
docker build -t crochet-designer . && docker run -d -p 8080:80 crochet-designer
```

**3. GitHub Pages** — push to GitHub, then Settings → Pages → Source: *GitHub Actions*.
`.github/workflows/deploy-pages.yml` builds and publishes on every push to `main`.

**Embedding in the blog** — host it with one of the above, then add:

```html
<iframe src="https://your-host/crochet-designer/" style="width:100%;height:90vh;border:0" title="Crochet Pattern Designer"></iframe>
```

> Saved patterns live in each visitor's own browser storage, per site address. Moving the app to a new
> domain starts with an empty library; use *Save As → Pattern file* to carry patterns across.

## Project layout

```
src/
  main.jsx                     React entry
  CrochetPatternDesigner.jsx   top-level component (error boundary + App)
  index.css                    page reset
  assets/logo.png              logo (inlined as a data URI at build time)
  constants/
    palettes.js                the 5 colour themes
    about.js                   logo + About dialog text
  stitches/
    definitions.js             stitch list, categories, US/UK names
    dimensions.js              canvas-mode stitch geometry (chain-width multiples)
    postStitches.jsx           post-stitch / raised-foot construction
    externalSymbols.jsx        traced inc/dec & special symbols
    symbols.jsx                icon + canvas symbol renderers, <StitchSymbol>
  instructions/
    buildInstructions.js       canvas stitches -> written pattern text
  export/
    svgExport.js               SVG markup, text-label measuring, bounds
    rasterExport.js            SVG -> PNG/JPG
    pdf.js                     hand-written PDF writer
    pdfPreview.js              page preview renderer for the PDF dialog
    rasterizeHtml.js           rich text -> canvas (Pattern Details)
    patternFile.js             protected .crochet container (CRC-32, compression)
  utils/
    storage.js                 localStorage wrapper (+ in-memory fallback)
    security.js                import sanitizers (items, library, SVG)
    richText.js                rich-text HTML sanitizer
    rings.js, helpers.js, files.js, clipboard.js
  components/
    App.jsx                    main app: state, canvas, tools, export wiring
    SidebarStitchLibrary.jsx, MobileStitchBar.jsx
    PropertiesPanel.jsx, MobilePropertiesPanel.jsx
    RichTextEditor.jsx, ChartPreview.jsx
    LibraryPage.jsx, HelpPage.jsx, AppErrorBoundary.jsx
```

## Copyright

Copyright © 2026 Ajilta. All rights reserved.

No licence is granted to copy, modify or redistribute this code without written permission.
