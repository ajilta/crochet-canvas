import { itemHalfExtent } from '../export/svgExport';
import { remapRingIds } from './rings';
import { uid } from './helpers';

/* Repeat Pattern: takes the stitches the person selected (the "portion to repeat") and repeats
   that group to fill a shape.

   - Rectangle: flat rows. The group is repeated `perRow` times across each row and the
     `rows` rows are stacked upward. Repeats are spaced at least 18 px apart.
   - Circle: rounds. The group is repeated `perRow` times around each round, and every round
     has the same number of repeats (a ring, no growth) with the rounds stepping outward.
     Round 1 is as small as possible: the group is split into side-by-side columns and every
     column fans out from its own foot on the smallest ring where no stitches overlap, with a
     small gap kept between neighbours so each stitch is easy to identify.
   The selected stitches become the first repeat (for a circle they are fanned out with it). If the finished
   shape would run off the canvas it is nudged back inside; if it cannot fit at all, nothing is
   built and an explanation is returned. */

export const REPEAT_SHAPES = ['rectangle', 'circle'];
export const MAX_REPEAT_NEW_STITCHES = 2500;
export const MAX_REPEATS = 100;
const PAD = 2;          // gap between repeats, in canvas px
const EDGE_MARGIN = 10; // keep the shape this far inside the canvas edge
const STEM_HALF = 1.5;  // half the width of the thin stem at the foot of a tall stitch (dc, tr...)
const MIN_RING_RADIUS = 8;
// In a rectangle, repeats are at least this far apart (centre to centre of the group's box, in canvas
// px), so narrow stitches are not packed shoulder to shoulder; wider groups keep their own width + PAD.
const MIN_RECT_SPACING = 18;
const RING_GAP = 3;     // the small gap kept between neighbouring stitches in a circle, so each one stays easy to pick out
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || lo)));

// Bounding box of the selected group, plus the point it is anchored by: the middle of its
// bottom edge (the "base" of the group, which sits on the row or ring).
export function motifBox(sel) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  sel.forEach(it => {
    const e = itemHalfExtent(it);
    x0 = Math.min(x0, it.x - e.hw); x1 = Math.max(x1, it.x + e.hw);
    y0 = Math.min(y0, it.y - e.hh); y1 = Math.max(y1, it.y + e.hh);
  });
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, ax: (x0 + x1) / 2, ay: y1 };
}

// Splits the group into side-by-side columns. Stitches that overlap sideways (a stack of chains,
// a stitch with a chain on top of it) share a column; stitches next to each other get their own.
// In a circle every column fans out from its own foot, so a big group still gets a small, tight
// first round instead of being turned as one wide block.
function motifColumns(sel, box) {
  const members = sel.map(it => {
    const e = itemHalfExtent(it);
    const upright = Math.abs((((it.rotation || 0) % 360) + 360) % 360) < 1;
    const tall = upright && e.hh * 2 >= 30;      // a tall stitch stands on a thin stem
    return {
      it, left: it.x - e.hw, right: it.x + e.hw,
      foot: 2 * (tall ? Math.min(e.hw, STEM_HALF) : e.hw), // width where it meets the ring
      top: 2 * e.hw,                                        // width at its top
      lift: box.ay - (it.y + e.hh),                         // how far its bottom sits above the group's bottom
      height: 2 * e.hh,
    };
  }).sort((a, b) => a.left - b.left);
  const cols = [];
  members.forEach(m => {
    const last = cols[cols.length - 1];
    if (last && m.left < last.right - 2) { last.members.push(m); last.right = Math.max(last.right, m.right); }
    else cols.push({ members: [m], left: m.left, right: m.right });
  });
  cols.forEach(c => { c.cx = (c.left + c.right) / 2; });
  return cols;
}

// Smallest angle (radians) a column needs around a ring whose base radius is r: at the foot and at
// the top, the stitch plus a small gap must fit in the arc it is given, so neighbours never touch.
function columnAngle(col, r) {
  let a = 1 / (r * 4);
  col.members.forEach(m => {
    a = Math.max(a, (m.foot + RING_GAP) / (r + m.lift), (m.top + RING_GAP) / (r + m.lift + m.height));
  });
  return a;
}

// The smallest base radius at which `perRow` copies of every column fit around one round.
function smallestRingRadius(cols, perRow) {
  const need = r => perRow * cols.reduce((sum, c) => sum + columnAngle(c, r), 0);
  if (need(MIN_RING_RADIUS) <= 2 * Math.PI) return MIN_RING_RADIUS;
  let lo = MIN_RING_RADIUS, hi = 20000;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (need(mid) > 2 * Math.PI) lo = mid; else hi = mid; }
  return hi;
}

/* Builds the repeated pattern.
   sel     the selected stitches (the portion to repeat)
   o       { shape, perRow, rows }
   returns { error } or { items, updates, info }
     items    the new stitches to add (everything except the selected group itself)
     updates  [{ id, patch }] changes to the selected stitches (nudged into the canvas, and
              tagged as round 1 for circles)
     info     { total, rows, width, height, shifted } for the dialog */
export function buildRepeatPattern(sel, o, canvasW, canvasH) {
  if (!sel || sel.length === 0) return { error: 'Select the stitches you want to repeat first.' };
  const shape = REPEAT_SHAPES.includes(o.shape) ? o.shape : 'rectangle';
  const perRow = clampInt(o.perRow, 1, MAX_REPEATS);
  const box = motifBox(sel);
  const cw = box.w + PAD, chh = box.h + PAD;
  const isRing = shape === 'circle';
  const rows = clampInt(o.rows, 1, MAX_REPEATS);

  const newCount = (perRow * rows - 1) * sel.length;
  if (newCount > MAX_REPEAT_NEW_STITCHES) {
    return { error: `That would add ${newCount} stitches, more than the limit of ${MAX_REPEAT_NEW_STITCHES}. Use fewer repeats or rows.` };
  }

  const items = [];
  const updates = [];
  const place = (copyOf, fn) => copyOf.map(it => fn({ ...it, id: uid() }));

  if (!isRing) {
    const stepX = Math.max(cw, MIN_RECT_SPACING), stepY = Math.max(chh, MIN_RECT_SPACING);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < perRow; i++) {
        if (i === 0 && j === 0) continue;
        const dx = i * stepX, dy = -j * stepY;
        items.push(...remapRingIds(place(sel, it => ({ ...it, x: it.x + dx, y: it.y + dy }))));
      }
    }
  } else {
    // Compact first round: every column of the group fans out from its own foot on the smallest
    // ring on which no two stitches touch (a small gap is kept between them).
    const cols = motifColumns(sel, box);
    const r1 = smallestRingRadius(cols, perRow);
    const need = cols.map(c => columnAngle(c, r1));
    const grow = (2 * Math.PI) / (perRow * need.reduce((x, y) => x + y, 0)); // share out any spare angle
    const slot = need.map(v => v * grow);
    // Centre angle of every column of every copy, going clockwise from the first column at the top.
    const angles = [];
    let prevHalf = 0, at = 0;
    for (let k = 0; k < perRow; k++) {
      slot.forEach((w, ci) => {
        at += (k === 0 && ci === 0) ? 0 : prevHalf + w / 2;
        angles.push({ k, ci, a: at });
        prevHalf = w / 2;
      });
    }
    const cx = cols[0].cx, cy = box.ay + r1;  // the first column stays where it is, at the top
    for (let r = 0; r < rows; r++) {
      const ringId = uid();
      const R = r1 + r * chh;
      angles.forEach(({ k, ci, a }) => {
        const phi = (a * 180) / Math.PI;
        const c = Math.cos(a), sn = Math.sin(a);
        const bx = cx + R * Math.sin(a), by = cy - R * Math.cos(a);
        cols[ci].members.forEach(({ it }) => {
          const dx = it.x - cols[ci].cx, dy = it.y - box.ay;
          const x = bx + dx * c - dy * sn, y = by + dx * sn + dy * c;
          const rotation = (it.rotation || 0) + phi;
          if (r === 0 && k === 0) updates.push({ id: it.id, patch: { x, y, rotation, ringId, lineId: undefined } });
          else items.push({ ...it, id: uid(), x, y, rotation, ringId, lineId: undefined });
        });
      });
    }
  }

  // Footprint of the finished shape (the selected group plus every copy).
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const patchOf = new Map(updates.map(u => [u.id, u.patch]));
  const selNow = sel.map(it => ({ ...it, ...(patchOf.get(it.id) || {}) }));
  [...selNow, ...items].forEach(it => {
    const e = itemHalfExtent(it);
    x0 = Math.min(x0, it.x - e.hw); x1 = Math.max(x1, it.x + e.hw);
    y0 = Math.min(y0, it.y - e.hh); y1 = Math.max(y1, it.y + e.hh);
  });
  const width = Math.round(x1 - x0), height = Math.round(y1 - y0);
  if (width + 2 * EDGE_MARGIN > canvasW || height + 2 * EDGE_MARGIN > canvasH) {
    return { error: `The finished shape would be about ${width} \u00d7 ${height} px, too big for your canvas (${canvasW} \u00d7 ${canvasH} px). Use fewer repeats or rows, or make the canvas bigger first.` };
  }
  let sx = 0, sy = 0;
  if (x0 < EDGE_MARGIN) sx = EDGE_MARGIN - x0; else if (x1 > canvasW - EDGE_MARGIN) sx = canvasW - EDGE_MARGIN - x1;
  if (y0 < EDGE_MARGIN) sy = EDGE_MARGIN - y0; else if (y1 > canvasH - EDGE_MARGIN) sy = canvasH - EDGE_MARGIN - y1;
  const shifted = sx !== 0 || sy !== 0;
  if (shifted) {
    items.forEach(it => { it.x += sx; it.y += sy; });
    const byId = new Map(updates.map(u => [u.id, u]));
    selNow.forEach(it => {
      const u = byId.get(it.id) || { id: it.id, patch: {} };
      u.patch = { ...u.patch, x: it.x + sx, y: it.y + sy };
      byId.set(it.id, u);
    });
    updates.length = 0; updates.push(...byId.values());
  }
  return { items, updates, info: { total: sel.length * perRow * rows, rows, width, height, shifted } };
}
