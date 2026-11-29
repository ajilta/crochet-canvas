import React from 'react';

/* ============================================================
   STITCH SVG SYMBOLS
   ============================================================ */
export function post(color, opts) {
  opts = opts || {};
  const x = opts.x !== undefined ? opts.x : 19;
  const topY = opts.topY !== undefined ? opts.topY : 9;
  const botY = opts.botY !== undefined ? opts.botY : 31;
  const bar = opts.bar !== undefined ? opts.bar : true;
  const ticks = opts.ticks || 0;
  const barW = opts.barW !== undefined ? opts.barW : 8;
  const curve = opts.curve || 0;
  const key = opts.key || 'p';
  // Lets a caller request a visually thinner stroke without touching the
  // canvas-mode default — e.g. the sidebar stitch list renders icons much
  // smaller than the canvas, and vector-effect="non-scaling-stroke" (needed
  // to prevent line distortion on a user-stretched canvas stitch) also
  // means these icons no longer benefit from the natural thinning that used
  // to happen for free via the SVG viewBox-to-viewport scale.
  const strokeScale = opts.strokeScale !== undefined ? opts.strokeScale : 1;
  const els = [];
  if (curve) {
    const midX = x + curve, midY = (topY + botY) / 2;
    els.push(<path key={key + '-post'} d={`M${x},${botY} Q${midX},${midY} ${x},${topY}`} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" strokeLinecap="round" />);
  } else {
    els.push(<line key={key + '-post'} x1={x} y1={botY} x2={x} y2={topY} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />);
  }
  if (bar) els.push(<line key={key + '-bar'} x1={x - barW} y1={topY} x2={x + barW} y2={topY} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />);
  // Tick cluster geometry measured from a standard crochet symbol-key
  // reference: the cluster starts ~38% of the post's height down from
  // the bar (not centered on the post, and not crammed against the bar),
  // each tick rises ~21% of the post height, and additional ticks step
  // down ~12% from the previous one (overlapping rather than spread
  // evenly across the whole post).
  const postH = botY - topY;
  const clusterStart = topY + postH * 0.38;
  const tickRise = postH * 0.21;
  const tickStep = postH * 0.125;
  const tickYs = [];
  for (let i = 0; i < ticks; i++) {
    tickYs.push(clusterStart + i * tickStep + tickRise / 2); // center of each tick
  }
  // Tick length/rise scale with the post's own height so a much taller
  // canvas-size post (e.g. dtr) gets proportionally sized ticks rather
  // than the same small fixed mark used at the compact icon size.
  const tickScale = postH / 22; // 22 = the compact icon post height these offsets were tuned for
  const tickDx = 1.2 * tickScale, tickDy = (tickRise / 2);
  tickYs.forEach((ty, i) => {
    const t = (botY - ty) / (botY - topY);
    const tx = x + 2 * (1 - t) * t * curve;
    els.push(<line key={key + '-t' + i} x1={tx + tickDx} y1={ty + tickDy} x2={tx - tickDx} y2={ty - tickDy} stroke={color} strokeWidth={1.8 * strokeScale} vectorEffect="non-scaling-stroke" strokeLinecap="round" />);
  });
  return els;
}

/* Builds the "raised loop foot" — the curved stroke that continues below
   a front/back post stitch's straight post line, representing the post
   being worked around the stitch below rather than through its top
   loops. Used by fphdc/bphdc and fpdc/bpdc, both of which now share their
   straight post-and-bar portion with their plain counterpart (hdc/dc) via
   the same post() call above, per explicit request that these two pieces
   be generated identically rather than by two separate symbol systems.
   front=true curls the foot to the right, front=false (back post) curls
   it to the left — matching the front/back convention traced from the
   original reference symbols. The foot's vertical span is whatever
   distance remains between the bottom of the post and the stitch's
   overall target height (totalH), so the whole unit's height always
   lands exactly on totalH regardless of the post's own length. */
export function raisedLoopFoot(color, opts) {
  const x = opts.x, postBotY = opts.postBotY, totalH = opts.totalH, front = opts.front;
  const strokeScale = opts.strokeScale !== undefined ? opts.strokeScale : 1;
  // widthScale narrows only the arc's horizontal radius (rx), leaving its
  // vertical span (ry, and therefore totalH) untouched — used by icon-mode
  // below to make the curl read as a slim continuation of the post rather
  // than a wide loop, without affecting canvas-mode's default (1 = perfect
  // circle, canvas-mode's existing approved look, unchanged).
  const widthScale = opts.widthScale !== undefined ? opts.widthScale : 1;
  const footSpan = Math.max(0, totalH - postBotY);
  const ry = footSpan / 2;
  const rx = ry * widthScale;
  const sweep = front ? 1 : 0;
  const endY = postBotY + footSpan;
  return [
    <path key={opts.key || 'foot'} d={`M${x},${postBotY} A${rx},${ry} 0 0 ${sweep} ${x},${endY}`} stroke={color} strokeWidth={2.2 * strokeScale} vectorEffect="non-scaling-stroke" fill="none" strokeLinecap="round" />,
  ];
}
