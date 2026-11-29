/* ============================================================
   CROCHET PATTERN DESIGNER
   Single-file React app for designing and exporting crochet
   stitch charts (SVG / PNG / JPG / PDF / JSON), for blog use.

   No external libraries beyond React hooks — SVG rasterization,
   PDF generation, and pattern-instruction text are all written
   from scratch so this stays a fully self-contained artifact.

   File map (in order):
     PALETTES               — the 5 colour themes
     STITCH DEFINITIONS     — stitch list, US/UK names, default widths
     STITCH SVG SYMBOLS     — hand-drawn symbol renderers (ch, sc, post, etc.)
     INCREASE/DECREASE SYMBOLS — traced Wikimedia-style reference symbols
     HELPERS                — id/colour utils, undo-history reducer
     INSTRUCTION GENERATION — turns canvas stitches into written pattern text
     EXPORT: SVG STRING     — React-element -> SVG markup serializer
     RASTER EXPORT          — SVG -> PNG/JPG via offscreen canvas
     MINIMAL PDF WRITER     — hand-built PDF byte writer
     CHART PREVIEW          — small chart thumbnail (used in Library)
     MAIN APP               — top-level state, canvas tools, export wiring
     LEFT SIDEBAR / RIGHT PROPERTIES PANEL / LIBRARY PAGE / HELP PAGE
   ============================================================ */

/* ============================================================
   PALETTES
   ============================================================ */
export const PALETTES = {
  classic: { name:'Classic', bg:'#f2f1ee', cv:'#ffffff', tb:'#1c1c1c', tbt:'#f2f1ee', pn:'#fafaf9', bd:'#d8d5d1', ac:'#1c1c1c', act:'#ffffff', st:'#292524', sel:'#e7e5e4', tx:'#1c1c1c', sub:'#78716c', btn:'#e7e5e4', btnt:'#1c1c1c', hi:'#efeeec' },
  garden:  { name:'Garden', bg:'#edf3e8', cv:'#fbfdf9', tb:'#2f4a30', tbt:'#eef3ea', pn:'#f3f7ef', bd:'#c3d3bb', ac:'#4c7a41', act:'#ffffff', st:'#2f4a30', sel:'#dbe9d3', tx:'#28361f', sub:'#6a8560', btn:'#dbe9d3', btnt:'#2f4a30', hi:'#e4eedd' },
  ocean:   { name:'Ocean', bg:'#e8f1f5', cv:'#fbfeff', tb:'#123a52', tbt:'#eaf2f6', pn:'#f0f7fa', bd:'#bcd7e3', ac:'#1f78a3', act:'#ffffff', st:'#123a52', sel:'#d3e9f2', tx:'#0d2a3c', sub:'#4f7f92', btn:'#d3e9f2', btnt:'#123a52', hi:'#e0eef4' },
  autumn:  { name:'Autumn', bg:'#f6efe3', cv:'#fffaf3', tb:'#5c3018', tbt:'#f7efe4', pn:'#faf2e7', bd:'#e0c19d', ac:'#b5622c', act:'#fff8ef', st:'#5c3018', sel:'#f0dcc0', tx:'#43230f', sub:'#93684a', btn:'#f0dcc0', btnt:'#5c3018', hi:'#f5e6d0' },
  midnight:{ name:'Midnight', bg:'#f1eef8', cv:'#fdfcff', tb:'#432c63', tbt:'#e8e2f4', pn:'#f6f3fb', bd:'#d8d0ea', ac:'#8b6ee0', act:'#150f1f', st:'#2f2545', sel:'#e3daf5', tx:'#241d34', sub:'#7a6f95', btn:'#e3daf5', btnt:'#241d34', hi:'#ece6f7' },
};

export const PALETTE_ORDER = ['classic','garden','ocean','autumn','midnight'];
