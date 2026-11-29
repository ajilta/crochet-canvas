import React from 'react';
import { CANVAS_DIMS, POST_LENGTH_FACTOR, canvasDimsFor, postEndY, postLengthFor } from './dimensions.js';
import { post, raisedLoopFoot } from './postStitches.jsx';
import { EXTERNAL_SYM_DEFS, ICON_MULTI_BAR_SPACING, iconFit, renderExternalSymbol } from './externalSymbols.jsx';

/* Real-size geometry for canvas placement — same visual shapes as the
   compact sidebar icons, but drawn centered within each stitch's own
   CANVAS_DIMS box rather than squeezed into the shared 38x38 icon
   space. Stroke widths match the compact versions exactly so line
   thickness stays consistent between sidebar and canvas. */
function renderCanvasSymbol(type, color, opts) {
  const { w, h } = canvasDimsFor(type);
  const cx = w / 2, cy = h / 2;
  const strokeScale = opts.strokeScale !== undefined ? opts.strokeScale : 1;
  switch (type) {
    case 'ch':
      return [<ellipse key="e" cx={cx} cy={cy} rx={w / 2} ry={h / 2} stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" />];
    case 'sl':
      return [<circle key="c" cx={cx} cy={cy} r="4" fill={color} />];
    case 'sc':
      return [
        <line key="a" x1={cx - w / 2} y1={cy - h / 2} x2={cx + w / 2} y2={cy + h / 2} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
        <line key="b" x1={cx + w / 2} y1={cy - h / 2} x2={cx - w / 2} y2={cy + h / 2} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
      ];
    case 'scPlus':
      return [
        <line key="a" x1={cx - w / 2} y1={cy} x2={cx + w / 2} y2={cy} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
        <line key="b" x1={cx} y1={cy - h / 2} x2={cx} y2={cy + h / 2} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
      ];
    case 'hdc':
      return post(color, { x: cx, topY: 1, botY: h - 1, barW: w / 2, ticks: 0, curve: opts.curve, strokeScale });
    case 'dc':
      return post(color, { x: cx, topY: 1, botY: h - 1, barW: w / 2, ticks: 1, curve: opts.curve, strokeScale });
    case 'tr':
      return post(color, { x: cx, topY: 1, botY: h - 1, barW: w / 2, ticks: 2, curve: opts.curve, strokeScale });
    case 'dtr':
      return post(color, { x: cx, topY: 1, botY: h - 1, barW: w / 2, ticks: 3, curve: opts.curve, strokeScale });
    case 'mr':
      return renderExternalSymbol('mr', color, { cx, cy, fitSize: { w, h }, strokeScale });
    case 'sc2Inc': case 'sc2Dec': case 'sc3Inc': case 'sc3Dec':
    case 'hdc2Inc': case 'hdc2Dec': case 'hdc3Inc': case 'hdc3Dec':
    case 'dc2Inc': case 'dc2Dec': case 'dc3Inc': case 'dc3Dec':
    case 'dc4Inc': case 'dc4Dec': case 'dc5Inc': case 'dc5Dec':
    case 'puff': case 'popcorn': case 'fan':
      // Non-uniform fit: width and height each come independently from
      // this stitch's own CANVAS_DIMS entry, rather than one uniform
      // scale that preserves the traced symbol's own aspect ratio (which
      // is why editing any of these stitches' width alone previously had
      // no visible effect on canvas — only the invisible hit box changed).
      return renderExternalSymbol(type, color, {
        cx, cy, fitBox: { w, h }, strokeScale, flipX: type === 'dc4Inc' || type === 'dc5Inc',
        // tog decreases and dc3/dc4 increases: each top bar is the same length as the plain hdc / dc bar
        barLen: (type === 'hdc2Dec' || type === 'hdc3Dec' || type === 'hdc3Inc') ? canvasDimsFor('hdc').w
          : (type === 'dc2Dec' || type === 'dc3Dec' || type === 'dc4Dec' || type === 'dc5Dec' || type === 'dc3Inc' || type === 'dc4Inc') ? canvasDimsFor('dc').w : undefined,
      });
    case 'bobble': {
      // Puff shape sized to this box's height, plus a bar positioned just
      // above it — same proportions as the icon-mode version (bar sits a
      // small margin above the puff shape's own top edge, spanning most
      // of its width), scaled to this box instead of the fixed icon size.
      const puffEls = renderExternalSymbol('puff', color, { cx, cy, fitHeight: h, strokeScale });
      const barY = (cy - h / 2) + h * (0.5 / 22);
      const barHalfW = w * (9 / 38);
      return [
        ...puffEls,
        <line key="bar" x1={cx - barHalfW} y1={barY} x2={cx + barHalfW} y2={barY} stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
      ];
    }
    // fphdc/bphdc and fpdc/bpdc: the straight post-and-bar portion is now
    // built with the SAME post() call used by hdc/dc respectively (not the
    // old traced illustration), so the "T" reads as identical geometry to
    // the plain stitch. A raised-loop foot (see raisedLoopFoot()) is
    // appended below the post, curling right for front-post and left for
    // back-post, filling whatever height remains between the bottom of the
    // post and this stitch's own CANVAS_DIMS target height — so the whole
    // unit's total height always lands exactly on that target regardless
    // of the post's own length. Returned as one combined array (single
    // unit), same as every other stitch symbol.
    case 'fphdc': case 'bphdc': {
      // Post length matches hdc's own post length (h-2, since hdc uses
      // topY=1/botY=h-1) at 0.999x — "keep the hdc portion .1% smaller",
      // using hdc's CURRENT canvas height (CANVAS_DIMS.hdc.h), not this
      // stitch's own (taller) height.
      const hdcH = canvasDimsFor('hdc').h;
      const topY = 1;
      const postBotY = topY + postLengthFor(hdcH);
      const postEls = post(color, { x: cx, topY, botY: postBotY, barW: canvasDimsFor('hdc').w / 2, ticks: 0, strokeScale });
      const footEls = raisedLoopFoot(color, { x: cx, postBotY, totalH: h, front: type === 'fphdc', strokeScale });
      return [...postEls, ...footEls];
    }
    case 'fptr': case 'bptr': case 'fpdtr': case 'bpdtr': {
      // Same construction as fpdc/bpdc below, on the tr / dtr post.
      const isDtr = type === 'fpdtr' || type === 'bpdtr';
      const baseDims = canvasDimsFor(isDtr ? 'dtr' : 'tr');
      const topY = 1;
      const postBotY = topY + postLengthFor(baseDims.h);
      const postEls = post(color, { x: cx, topY, botY: postBotY, barW: baseDims.w / 2, ticks: isDtr ? 3 : 2, strokeScale });
      const footEls = raisedLoopFoot(color, { x: cx, postBotY, totalH: h, front: type === 'fptr' || type === 'fpdtr', strokeScale });
      return [...postEls, ...footEls];
    }
    case 'fpdc': case 'bpdc': {
      // Post length matches dc's own post length (h-2) at 0.999x, plus
      // dc's single tick — same construction as above, one level taller.
      const dcH = canvasDimsFor('dc').h;
      const topY = 1;
      const postBotY = topY + postLengthFor(dcH);
      const postEls = post(color, { x: cx, topY, botY: postBotY, barW: canvasDimsFor('dc').w / 2, ticks: 1, strokeScale });
      const footEls = raisedLoopFoot(color, { x: cx, postBotY, totalH: h, front: type === 'fpdc', strokeScale });
      return [...postEls, ...footEls];
    }
    default:
      return [];
  }
}

export function renderSymbol(type, color, opts) {
  opts = opts || {};
  if (opts.canvas && CANVAS_DIMS[type]) {
    return renderCanvasSymbol(type, color, opts);
  }
  const strokeScale = opts.strokeScale !== undefined ? opts.strokeScale : 1;
  switch (type) {
    case 'ch':
      return [<ellipse key="e" cx="19" cy="19" rx="11" ry="6.5" stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" />];
    case 'sl':
      return [<circle key="c" cx="19" cy="19" r="4" fill={color} />];
    case 'sc':
      return [
        <line key="a" x1="11" y1="11" x2="27" y2="27" stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
        <line key="b" x1="27" y1="11" x2="11" y2="27" stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
      ];
    case 'scPlus':
      return [
        <line key="a" x1="9" y1="19" x2="29" y2="19" stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
        <line key="b" x1="19" y1="9" x2="19" y2="29" stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
      ];
    case 'hdc':
      return post(color, { ticks: 0, topY: 10, botY: 32, barW: 8 * 0.5, curve: opts.curve, strokeScale });
    case 'dc':
      return post(color, { ticks: 1, topY: 7.5, botY: 32, barW: 8 * 0.5, curve: opts.curve, strokeScale });
    case 'tr':
      return post(color, { ticks: 2, topY: 5, botY: 32, curve: opts.curve, strokeScale });
    case 'dtr':
      return post(color, { ticks: 3, topY: 3, botY: 32, curve: opts.curve, strokeScale });
    case 'mr':
      return renderExternalSymbol('mr', color, { strokeScale });
    case 'sc2Inc': case 'sc2Dec': case 'sc3Inc': case 'sc3Dec':
    case 'hdc2Inc': case 'hdc2Dec': case 'hdc3Inc': case 'hdc3Dec':
    case 'dc2Inc': case 'dc2Dec': case 'dc3Inc': case 'dc3Dec':
    case 'dc4Inc': case 'dc4Dec': case 'dc5Inc': case 'dc5Dec':
    case 'popcorn': case 'fan':
      return renderExternalSymbol(type, color, {
        strokeScale, flipX: type === 'dc4Inc' || type === 'dc5Inc',
        // Icon uses the SAME proportions as the canvas symbol (CANVAS_DIMS
        // width:height), just scaled to icon size, so the icon shows the
        // canvas's bars, slant lengths and tick sizes rather than the
        // symbol's raw traced proportions. Height = the family's icon
        // height (22 hdc / 24.5 dc; sc-family: longest side 30); capped to
        // 36 wide so very wide stitches (dc4/dc5 inc/dec) stay inside the
        // 38-unit icon box.
        fitBox: iconFit(type),
        // 8 = the plain hdc / dc icon's bar length (barW 4 each side).
        // hdc3Inc / dc3Inc / dc4Inc have several per-leg bars side by side;
        // at icon size they'd run together (round caps close the gap), so
        // each bar is shortened to leave a small gap like dc5Inc's:
        // bar = (spacing between neighbouring legs, in icon units) - 3,
        // never longer than the plain 8.
        barLen: ICON_MULTI_BAR_SPACING[type] !== undefined
          ? Math.min(8, ICON_MULTI_BAR_SPACING[type] * iconFit(type).w / EXTERNAL_SYM_DEFS[type].w - 3)
          : (type === 'hdc2Dec' || type === 'hdc3Dec' || type === 'dc2Dec' || type === 'dc3Dec' || type === 'dc4Dec' || type === 'dc5Dec') ? 8 : undefined,
      });
    case 'puff':
      return renderExternalSymbol('puff', color, { strokeScale });
    case 'bobble':
      return [
        ...renderExternalSymbol('puff', color, { strokeScale }),
        <line key="bar" x1="10" y1="8.5" x2="28" y2="8.5" stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />,
      ];
    // fphdc/bphdc/fpdc/bpdc icon-mode: same post()+raisedLoopFoot()
    // construction as canvas-mode (post matching hdc/dc's own icon post
    // at 0.999x, foot below it in the same foot-to-post ratio canvas-mode
    // uses), built at natural size and then scaled down as ONE unit to
    // fit neatly inside the shared 38x38 icon box — not stretched/
    // distorted per-axis, and not left to overflow the box the way a
    // literal 1:1 copy of the canvas geometry would (hdc/dc's icon post
    // already nearly fills the box on its own, so the added foot has to
    // be scaled down along with the rest to keep the icon's usual
    // margins). See renderIconRaisedPost() below.
    case 'fphdc': case 'bphdc': case 'fpdc': case 'bpdc':
    case 'fptr': case 'bptr': case 'fpdtr': case 'bpdtr':
      return renderIconRaisedPost(type, color, strokeScale);
    case 'picot':
      /* Traced from a user-provided reference chart: one upright chain-oval
         on top, two chain-ovals rotated 90° flanking below it, converging
         on a filled closing dot — matches how a placed picot (ch3, sl st)
         actually looks worked in a real chart, per the person's own
         uploaded export. Coordinates are the reference's exact relative
         geometry (same centers/rotation), scaled uniformly to fit the
         38x38 icon space with the usual small margin. */
      return [
        <ellipse key="top" cx="19" cy="8.68" rx="9.26" ry="5.47" stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" />,
        <ellipse key="left" cx="8.47" cy="21.32" rx="9.26" ry="5.47" stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" transform="rotate(90 8.47 21.32)" />,
        <ellipse key="right" cx="29.53" cy="21.32" rx="9.26" ry="5.47" stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" transform="rotate(90 29.53 21.32)" />,
        <circle key="close" cx="19" cy="31.42" r="3.37" fill={color} />,
      ];
    case 'frontOnly':
      return [<path key="a" d="M12,21 Q19,10 26,21" stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" strokeLinecap="round" />];
    case 'backOnly':
      return [<path key="a" d="M12,15 Q19,26 26,15" stroke={color} strokeWidth={2.1 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" strokeLinecap="round" />];
    default:
      return [<circle key="d" cx="19" cy="19" r="3" fill={color} />];
  }
}

/* Icon-mode (38x38 box) construction for fphdc/bphdc/fpdc/bpdc — shares
   the same post()+raisedLoopFoot() approach as canvas-mode:
     - post length = hdc/dc's own ICON post length (not canvas length)
       at 0.999x, using hdc/dc's own icon topY/barW/ticks so the "T"
       matches hdc/dc's icon exactly, same as the canvas-mode pairing.
     - foot span below the post uses the SAME foot-to-post ratio as the
       canvas-mode version of this stitch (derived once, at module load,
       from the canvas CANVAS_DIMS targets), so the icon reads as a
       scaled-down match of the canvas symbol rather than an independently
       proportioned shape.
   The resulting unit (post+bar+foot) is built at its natural size, which
   comes out taller than the 38-unit box on its own (hdc/dc's icon post
   already reaches to y=32 before any foot is added), so the whole group
   is wrapped in one scale() transform, centered in the icon box, sized
   to fit within the same ~30-unit usable height/margin every other
   traced icon symbol uses — not per-axis stretched, just scaled down as
   a single unit so its proportions stay identical to the canvas version. */
const ICON_RAISED_POST_GEOM = {
  hdc: { topY: 10, botY: 32, barW: 8, ticks: 0 },
  dc: { topY: 7.5, botY: 32, barW: 8, ticks: 1 },
  // tr/dtr icons use the default full bar width (16 here, halved when drawn)
  tr: { topY: 5, botY: 32, barW: 16, ticks: 2 },
  dtr: { topY: 3, botY: 32, barW: 16, ticks: 3 },
};

const ICON_RAISED_TYPE = { hdc: 'fphdc', dc: 'fpdc', tr: 'fptr', dtr: 'fpdtr' };

function footToPostRatio(baseType) {
  const baseCanvasH = canvasDimsFor(baseType).h;
  const basePostLen = postLengthFor(baseCanvasH);
  const raisedH = canvasDimsFor(ICON_RAISED_TYPE[baseType]).h;
  const footSpan = raisedH - postEndY(baseCanvasH);
  return footSpan / basePostLen;
}

const ICON_RAISED_FOOT_RATIO = { hdc: footToPostRatio('hdc'), dc: footToPostRatio('dc'), tr: footToPostRatio('tr'), dtr: footToPostRatio('dtr') };

const ICON_RAISED_FIT_TARGET = 30;

// same usable-height target other traced icon symbols fit to
// Narrows only the foot curl's horizontal bulge at icon size (see
// raisedLoopFoot's widthScale) so it reads as a slim continuation of the
// post rather than a wide loop next to the icon's thin post/bar — canvas-
// mode's own foot (which doesn't pass this) is untouched.
const ICON_RAISED_FOOT_WIDTH_SCALE = 0.55;

function renderIconRaisedPost(type, color, strokeScale) {
  const front = type === 'fphdc' || type === 'fpdc' || type === 'fptr' || type === 'fpdtr';
  const baseType = (type === 'fphdc' || type === 'bphdc') ? 'hdc'
    : (type === 'fpdc' || type === 'bpdc') ? 'dc'
    : (type === 'fptr' || type === 'bptr') ? 'tr' : 'dtr';
  const geom = ICON_RAISED_POST_GEOM[baseType];
  const postLen = (geom.botY - geom.topY) * POST_LENGTH_FACTOR;
  const postBotY = geom.topY + postLen;
  const footSpan = postLen * ICON_RAISED_FOOT_RATIO[baseType];
  const unitTop = geom.topY;
  const unitBot = postBotY + footSpan;
  const unitH = unitBot - unitTop;
  // Fit the whole unit's natural bounding box into the shared icon
  // target, then center it in the 38x38 box — same fitting idea as
  // renderExternalSymbol's heightTarget path, applied to this
  // post-based construction instead of a traced path.
  const scale = ICON_RAISED_FIT_TARGET / unitH;
  const unitCenterY = unitTop + unitH / 2;
  // Scale the unit about its own center (x=19, y=unitCenterY), then move
  // that center to the icon box's center (19,19) — standard "scale about
  // a point" composition: translate to box center, scale, translate back
  // by the unit's own center so the scaling doesn't also shift it off-axis.
  const outer = `translate(19 19) scale(${scale}) translate(-19 ${-unitCenterY})`;
  const postEls = post(color, { x: 19, topY: geom.topY, botY: postBotY, barW: geom.barW * 0.5, ticks: geom.ticks, strokeScale });
  const footEls = raisedLoopFoot(color, { x: 19, postBotY, totalH: unitBot, front, strokeScale, widthScale: ICON_RAISED_FOOT_WIDTH_SCALE });
  return [<g key="raised" transform={outer}>{[...postEls, ...footEls]}</g>];
}

// Sidebar/icon-mode stitches are never stretched (StitchSymbol's non-canvas
// path never receives scaleX/scaleY), so they don't need vector-effect's
// distortion protection — but they still get it, since it lives on the
// shared render functions. That means their strokes no longer benefit from
// the natural thinning that used to happen for free via the small icon's
// SVG viewBox-to-viewport scale. This restores a visually thin line at
// icon size.
const ICON_STROKE_SCALE = 0.65;

/* Memoised: every prop is a primitive, so a stitch only re-renders when its
   own type/colour/scale/curve/rotation changes, not on every unrelated state
   change (drags, zoom, panel edits) elsewhere in App. */
export const StitchSymbol = React.memo(function StitchSymbol({ type, color, size, scaleX, scaleY, rotation, curve, canvas }) {
  const sx = scaleX || 1, sy = scaleY || 1, rot = rotation || 0;
  if (canvas) {
    const { w, h } = canvasDimsFor(type);
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: 'visible' }}>
        <g transform={`translate(${w / 2} ${h / 2}) rotate(${rot}) scale(${sx} ${sy}) translate(${-w / 2} ${-h / 2})`}>
          {renderSymbol(type, color, { curve, canvas: true })}
        </g>
      </svg>
    );
  }
  size = size || 28;
  return (
    <svg width={size} height={size} viewBox="0 0 38 38" style={{ overflow: 'visible' }}>
      <g transform={`translate(19 19) rotate(${rot}) scale(${sx} ${sy}) translate(-19 -19)`}>
        {renderSymbol(type, color, { curve, strokeScale: ICON_STROKE_SCALE })}
      </g>
    </svg>
  );
});
