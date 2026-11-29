/* ============================================================
   CANVAS-ONLY STITCH DIMENSIONS
   The sidebar library keeps every stitch in a fixed, compact
   38x38 icon box (see renderSymbol below). On the actual canvas,
   ch/sc/scPlus render at 0.8x their old icon size, and hdc/dc/tr/dtr
   keep 0.8x their old icon WIDTH but grow their HEIGHT to 1.5x/2x/
   2.5x/3x of ch's original icon width (22) — tall enough that they
   no longer fit the shared 38-unit icon box, which is why canvas
   placement needs its own per-stitch coordinate space rather than
   reusing the sidebar's fixed viewBox.
   ============================================================ */
/* CH_W is the canvas chain WIDTH (CANVAS_DIMS.ch.w) used as the sizing
   reference for hdc/dc/fphdc/bphdc/fpdc/bpdc below (all specified as a
   multiple of chain width, per explicit request) — tr/dtr are left on
   their original CH_UNIT-based sizing and are NOT part of this ladder. */
const CH_W = 17.6;

// hdc/dc height base, increased 1.1x from the previous 2x/3x-chain-width
// values (35.2->38.72, 52.8->58.08) — every symbol below that was sized
// off CH_W*2 / CH_W*3 (hdc2Inc, dc-family inc/dec, puff/bobble/popcorn,
// fphdc/bphdc, fpdc/bpdc) now follows this new value automatically.
const HDC_H = CH_W * 2.2;

// 38.72
const DC_H = CH_W * 3.3;

// 58.08
// Post length: a post is drawn POST_LENGTH_FACTOR of the span between its
// top bar and bottom (height minus 1 unit of margin at each end), i.e. 0.1%
// shorter, so the raised foot and the bar never quite meet. This is the one
// place that factor lives; canvas symbols, raised-post totals and the icon
// foot ratio all use these helpers.
export const POST_LENGTH_FACTOR = 0.999;

export const postLengthFor = (h) => (h - 2) * POST_LENGTH_FACTOR;

export const postEndY = (baseH) => 1 + postLengthFor(baseH);

// Raised-post (fp/bp) stitches (fphdc/bphdc and fpdc/bpdc have their own scales below): the curved foot below the post is scaled by
// RAISED_FOOT_SCALE (4 = four times the original, as tall; its width follows, since the foot is
// a half-circle whose horizontal radius is tied to its height). Total height
// = end of the post (postEndY, same as raisedLoopFoot's callers)
// + the foot's previous span * RAISED_FOOT_SCALE. The sidebar icons derive
// their foot from these canvas heights (footToPostRatio), so they follow.
const RAISED_FOOT_SCALE = 4;

const raisedTotalH = (baseH, oldTotalH, scale = RAISED_FOOT_SCALE) => {
  const postEnd = postEndY(baseH);
  return postEnd + (oldTotalH - postEnd) * scale;
};

// fphdc/bphdc use their own foot scale (2 = twice their original foot).
const RAISED_HDC_FOOT_SCALE = 2;

// fpdc/bpdc use their own foot scale (3 = three times their original foot).
const RAISED_DC_FOOT_SCALE = 3;

export const CANVAS_DIMS = {
  // Every width/height below is the final computed value (earlier tweaks
  // are already folded in). Heights written as CH_W / HDC_H / DC_H
  // multiples stay tied to those base sizes on purpose.
  ch:     { w: 17.6, h: 11.44 },
  sc:     { w: 12.8, h: 15.36 },
  scPlus: { w: 16, h: 19.2 },
  hdc:    { w: 12.8, h: HDC_H },
  dc:     { w: 12.8, h: DC_H },
  tr:     { w: 12.8, h: CH_W * 4.4 },
  dtr:    { w: 12.8, h: CH_W * 5.5 },
  mr:     { w: 24, h: 24 },
  sl:     { w: 12, h: 12 }, // tight fit around the actual dot (r=4)
  // Inc/dec variants: height matches the base stitch's real canvas height
  // (hdc-family = HDC_H, dc-family = DC_H); width is set per symbol.
  sc2Inc:  { w: 27.36, h: 18.24 },
  sc2Dec:  { w: 27.36, h: 18.24 },
  sc3Inc:  { w: 41.496, h: 19 },
  sc3Dec:  { w: 41.496, h: 19 },
  hdc2Inc: { w: 33.5999, h: HDC_H },
  hdc2Dec: { w: 25.0258, h: HDC_H },
  hdc3Inc: { w: 55.9748, h: HDC_H },
  hdc3Dec: { w: 42.9014, h: HDC_H },
  dc2Inc:  { w: 31.8373, h: DC_H },
  dc2Dec:  { w: 21.4965, h: DC_H },
  dc3Inc:  { w: 58.5377, h: DC_H },
  dc3Dec:  { w: 45.528, h: DC_H },
  dc4Inc:  { w: 81.4092, h: DC_H },
  dc4Dec:  { w: 88.1933, h: DC_H },
  dc5Inc:  { w: CH_W * 5.5, h: DC_H }, // 96.8
  dc5Dec:  { w: CH_W * 5, h: DC_H },   // 88
  // puff, bobble: hdc height
  puff:    { w: 25.0615, h: HDC_H },
  bobble:  { w: 25.0615, h: HDC_H },
  // popcorn, fan: own heights (no longer tied to DC_H directly)
  popcorn: { w: 48.4631, h: DC_H * 1.1 },
  fan:     { w: 66.5252, h: CH_W * 2.97 },
  // Raised post stitches: total height = plain stitch's post-and-bar plus
  // the raised-loop foot (foot scales: RAISED_*_FOOT_SCALE above). The
  // pre-foot heights are 2.5x (hdc), 3.5x (dc), 4.6x (tr), 5.7x (dtr)
  // chain width.
  fphdc:   { w: 12.1815, h: raisedTotalH(HDC_H, CH_W * 2.5, RAISED_HDC_FOOT_SCALE) },
  bphdc:   { w: 12.1815, h: raisedTotalH(HDC_H, CH_W * 2.5, RAISED_HDC_FOOT_SCALE) },
  fpdc:    { w: 24.363, h: raisedTotalH(DC_H, CH_W * 3.5, RAISED_DC_FOOT_SCALE) },
  bpdc:    { w: 24.363, h: raisedTotalH(DC_H, CH_W * 3.5, RAISED_DC_FOOT_SCALE) },
  fptr:    { w: 24.363, h: raisedTotalH(CH_W * 4.4, CH_W * 4.6) },
  bptr:    { w: 24.363, h: raisedTotalH(CH_W * 4.4, CH_W * 4.6) },
  fpdtr:   { w: 24.363, h: raisedTotalH(CH_W * 5.5, CH_W * 5.7) },
  bpdtr:   { w: 24.363, h: raisedTotalH(CH_W * 5.5, CH_W * 5.7) },
};

/* Every other stitch (sc inc/dec, special, notation) isn't covered by this
   request and keeps rendering at the shared 38x38 icon size on canvas,
   same as the sidebar. customSvg has no fixed per-TYPE size at all (every
   imported file is a different shape) — its dimensions live on the item
   itself (item.svgW/svgH, set at import time from parseSvgNaturalSize),
   so callers that have the actual item pass it as the second argument;
   callers that only have a type string (nothing customSvg-specific ever
   reaches those) fall through to the 38x38 default same as before. */
export function canvasDimsFor(type, item) {
  if (type === 'customSvg' && item && item.svgW && item.svgH) return { w: item.svgW, h: item.svgH };
  return CANVAS_DIMS[type] || { w: 38, h: 38 };
}
