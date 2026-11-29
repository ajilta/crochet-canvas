import { clamp, uid } from './helpers.js';

/* ============================================================
   RINGS (stitches placed with the Circle tool)
   Every stitch laid down by one drag of the Circle tool carries the same
   `ringId`. That is what lets the app know "these N stitches are one
   round" — for pattern instructions (one round per ring) and for the
   Stitch Spacing slider (which grows/shrinks the whole ring). Only the id
   is stored on the stitches; the ring's centre and radius are always
   re-measured from where the stitches currently are, so dragging a ring,
   resizing it, or deleting a few of its stitches never leaves stale
   geometry behind.
   ============================================================ */
/* Best-fit circle through a set of points (Kåsa algebraic fit, on
   centroid-shifted coordinates). Falls back to centroid + mean distance
   when there are fewer than 3 points or they are collinear. */
export function fitCircle(pts) {
  const n = pts.length;
  let mx = 0, my = 0;
  pts.forEach(p => { mx += p.x; my += p.y; });
  mx /= n; my /= n;
  const meanDist = (cx, cy) => pts.reduce((a, p) => a + Math.hypot(p.x - cx, p.y - cy), 0) / n;
  if (n < 3) return { cx: mx, cy: my, r: meanDist(mx, my) };
  let Suu = 0, Suv = 0, Svv = 0, Suuu = 0, Svvv = 0, Suvv = 0, Svuu = 0;
  pts.forEach(p => {
    const u = p.x - mx, v = p.y - my;
    Suu += u * u; Suv += u * v; Svv += v * v;
    Suuu += u * u * u; Svvv += v * v * v; Suvv += u * v * v; Svuu += v * u * u;
  });
  const det = Suu * Svv - Suv * Suv;
  if (Math.abs(det) < 1e-9) return { cx: mx, cy: my, r: meanDist(mx, my) };
  const b1 = 0.5 * (Suuu + Suvv), b2 = 0.5 * (Svvv + Svuu);
  const uc = (b1 * Svv - b2 * Suv) / det;
  const vc = (Suu * b2 - Suv * b1) / det;
  const cx = mx + uc, cy = my + vc;
  return { cx, cy, r: meanDist(cx, cy) };
}

/* Rings whose stitches are ALL in selSet (a ring is only resized as a
   whole), with their measured centre, radius and stitch count. */
function fullySelectedRings(items, selSet) {
  const groups = {};
  items.forEach(it => { if (it.ringId) (groups[it.ringId] = groups[it.ringId] || []).push(it); });
  const out = [];
  Object.keys(groups).forEach(id => {
    const members = groups[id];
    if (members.length < 3 || !members.every(m => selSet.has(m.id))) return;
    const fit = fitCircle(members);
    if (fit.r < 1) return;
    out.push({ id, items: members, cx: fit.cx, cy: fit.cy, r: fit.r, n: members.length });
  });
  return out;
}

/* Slides the selected Circle-tool stitches around their ring's
   circumference. dir: -1 = left (counter-clockwise), +1 = right
   (clockwise). step: degrees. Each stitch keeps its distance from the ring's
   centre (re-measured from the whole ring, not just the selection) and is
   turned by the same angle so it keeps facing the same way relative to the
   ring, exactly as the Circle tool placed it. Returns {id: {x, y, rotation}}. */
export function rotateRingStitches(items, selSet, dir, step, canvasW, canvasH) {
  const groups = {};
  items.forEach(it => { if (it.ringId) (groups[it.ringId] = groups[it.ringId] || []).push(it); });
  const updates = {};
  Object.keys(groups).forEach(id => {
    const members = groups[id];
    const moving = members.filter(m => selSet.has(m.id));
    if (!moving.length || members.length < 3) return;
    const fit = fitCircle(members);
    if (fit.r < 1) return;
    const deg = dir * step;
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    moving.forEach(m => {
      const dx = m.x - fit.cx, dy = m.y - fit.cy;
      updates[m.id] = {
        x: clamp(fit.cx + dx * cos - dy * sin, 0, canvasW),
        y: clamp(fit.cy + dx * sin + dy * cos, 0, canvasH),
        rotation: ((((m.rotation || 0) + deg) % 360) + 360) % 360,
      };
    });
  });
  return updates;
}

/* Slides the selected Line-tool stitches along their own line. Each Line-tool
   drag shares one lineId and its stitches are stored in drawing order, so the
   line's direction is the unit vector from its first stitch to its last (the
   whole line, not just the selection). dir: -1 = back toward where the line
   started, +1 = forward toward where it ends. step: canvas units. The
   selected stitches of a line move together as a block, and the block stops
   at the canvas edge instead of squashing against it, so their spacing is
   never altered. Rotation is left alone. Returns {id: {x, y}}. */
export function slideLineStitches(items, selSet, dir, step, canvasW, canvasH) {
  const groups = {};
  items.forEach(it => { if (it.lineId) (groups[it.lineId] = groups[it.lineId] || []).push(it); });
  const updates = {};
  Object.keys(groups).forEach(id => {
    const members = groups[id];
    const moving = members.filter(m => selSet.has(m.id));
    if (!moving.length || members.length < 2) return;
    const a = members[0], b = members[members.length - 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) return;
    const ux = ((b.x - a.x) / len) * dir, uy = ((b.y - a.y) / len) * dir;
    let t = step;
    moving.forEach(m => {
      if (ux > 1e-9) t = Math.min(t, (canvasW - m.x) / ux); else if (ux < -1e-9) t = Math.min(t, (0 - m.x) / ux);
      if (uy > 1e-9) t = Math.min(t, (canvasH - m.y) / uy); else if (uy < -1e-9) t = Math.min(t, (0 - m.y) / uy);
    });
    if (t < 1e-6) return;
    moving.forEach(m => { updates[m.id] = { x: m.x + ux * t, y: m.y + uy * t }; });
  });
  return updates;
}

/* Turns the selected Line-tool stitches about a pivot (the "axis"): the
   centre of the selected stretch of the line, or its start, or its end
   (first / last selected stitch in drawing order). The stitches swing round
   the pivot as one rigid block and each also turns by the same angle, so
   the line keeps its shape and the stitches keep their place on it. deg > 0
   is clockwise on screen (same as the Rotation buttons). If any stitch would
   end up outside the canvas the line is left where it is, so the block never
   gets squashed against an edge. Returns {id: {x, y, rotation}}. */
export function rotateLineStitches(items, selSet, deg, pivot, canvasW, canvasH) {
  const groups = {};
  items.forEach(it => { if (it.lineId) (groups[it.lineId] = groups[it.lineId] || []).push(it); });
  const th = (deg * Math.PI) / 180, cos = Math.cos(th), sin = Math.sin(th);
  const updates = {};
  Object.keys(groups).forEach(id => {
    const moving = groups[id].filter(m => selSet.has(m.id));
    if (!moving.length) return;
    const first = moving[0], last = moving[moving.length - 1];
    const px = pivot === 'start' ? first.x : pivot === 'end' ? last.x : (first.x + last.x) / 2;
    const py = pivot === 'start' ? first.y : pivot === 'end' ? last.y : (first.y + last.y) / 2;
    const next = {};
    for (const m of moving) {
      const dx = m.x - px, dy = m.y - py;
      const x = px + dx * cos - dy * sin, y = py + dx * sin + dy * cos;
      if (x < 0 || x > canvasW || y < 0 || y > canvasH) return; // would leave the canvas: skip this line
      next[m.id] = { x, y, rotation: ((((m.rotation || 0) + deg) % 360) + 360) % 360 };
    }
    Object.assign(updates, next);
  });
  return updates;
}

/* Arc distance between neighbouring stitches on a ring — the same
   quantity the Circle tool's Gap slider sets when the ring is drawn. */
function ringArcGap(ring) { return (2 * Math.PI * ring.r) / ring.n; }

/* Everything the Stitch Spacing slider moves "along a path" rather than
   along a row: fully selected Circle-tool rings (scaled about their
   centre) and Line-tool stitches (spread along their own line, anchored at
   the first selected stitch so the others move away from it). Each group
   reports its pivot and its current neighbour-to-neighbour spacing. Each
   Line-tool drag shares one lineId; stitches are in drawing order, so the
   first/last selected stitch of a line give its direction and length, and
   a diagonal or vertical line spreads along its own direction. */
export function spacingGroups(items, selSet) {
  const groups = [];
  fullySelectedRings(items, selSet).forEach(r => groups.push({ pivot: { x: r.cx, y: r.cy }, items: r.items, gap: ringArcGap(r) }));
  const lines = {};
  items.forEach(it => { if (it.lineId && selSet.has(it.id)) (lines[it.lineId] = lines[it.lineId] || []).push(it); });
  Object.keys(lines).forEach(id => {
    const m = lines[id];
    if (m.length < 2) return;
    const a = m[0], b = m[m.length - 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) return;
    groups.push({ pivot: { x: a.x, y: a.y }, items: m, gap: len / (m.length - 1) });
  });
  return groups;
}

/* Pasted/duplicated/imported copies must not share a ringId with the
   originals, or the copy would be read as part of the original's round. */
export function remapRingIds(list) {
  // Handles both groupings: ringId (Circle tool) and lineId (Line tool).
  const m = {};
  const fresh = (old) => (m[old] || (m[old] = uid()));
  return list.map(it => {
    if (!it.ringId && !it.lineId) return it;
    const out = { ...it };
    if (it.ringId) out.ringId = fresh('r:' + it.ringId);
    if (it.lineId) out.lineId = fresh('l:' + it.lineId);
    return out;
  });
}
